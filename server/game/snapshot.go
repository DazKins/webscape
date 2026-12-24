package game

import (
	"encoding/json"
	"fmt"
	"maps"

	"webscape/server/game/component"
	"webscape/server/game/model"
	"webscape/server/snapshot"
)

// gameSnapshot is a storage-independent, versioned save contract. It intentionally
// contains neither client replication baselines nor queued events or connections.
type gameSnapshot = snapshot.State

// RetainOfflinePlayers is configured before the game starts. Offline components
// remain outside the ECS, so systems cannot move, damage or reward absent players.
func (g *Game) RetainOfflinePlayers() {
	g.offlinePlayers = make(map[model.EntityId][]component.Component)
	g.dirtyOffline = nil
}

// Offline records are immutable until admission. All replacements, including
// instance expiry, must be included in the next checkpoint.
func (g *Game) retainPlayer(id model.EntityId, values []component.Component) {
	g.offlinePlayers[id] = values
	if g.dirtyOffline != nil {
		g.dirtyOffline[id] = true
	}
}

// Snapshot always captures every player, independently of checkpoint progress.
func (g *Game) Snapshot() ([]byte, error) {
	g.stateMutex.Lock()
	state, err := capturePlayers(g.allInstances(), false)
	g.stateMutex.Unlock()
	if err != nil {
		return nil, err
	}
	return json.Marshal(state)
}

// Checkpoint includes all online players and any new or replaced offline
// records. A new store, restore or failed commit requires a full capture.
func (g *Game) Checkpoint(previous *snapshot.Cursor) (snapshot.State, *snapshot.Cursor, error) {
	g.stateMutex.Lock()
	defer g.stateMutex.Unlock()
	instances := g.allInstances()
	state, err := capturePlayers(instances, previous != nil && previous == g.root.lastCapture)
	if err != nil {
		return snapshot.State{}, nil, err
	}
	// Rotate under the game lock so changes during I/O belong to the next
	// capture. If this write fails, the store still holds the old cursor.
	g.root.lastCapture = &snapshot.Cursor{}
	for _, instance := range instances {
		if instance.dirtyOffline == nil {
			instance.dirtyOffline = make(map[model.EntityId]bool)
		} else {
			clear(instance.dirtyOffline)
		}
	}
	return state, g.root.lastCapture, nil
}

// Caller holds the shared state mutex. Component codecs return detached data.
func capturePlayers(instances []*Game, incremental bool) (snapshot.State, error) {
	state := gameSnapshot{Version: 2, Players: map[string]map[string]component.SavedComponent{}}
	add := func(instance *Game, id model.EntityId, values []component.Component) error {
		for _, candidate := range instances {
			if candidate.guestPlayers[id] {
				return nil
			}
		}
		components := make(map[string]component.SavedComponent, len(values))
		for _, c := range instance.snapshotComponents(id, values) {
			saved, err := component.SaveComponent(c)
			if err != nil {
				return fmt.Errorf("save entity %s: %w", id.String(), err)
			}
			if saved.Version != 0 {
				components[string(c.GetId())] = saved
			}
		}
		state.Players[id.String()] = components
		return nil
	}
	for _, instance := range instances {
		for id := range instance.componentManager.GetComponent(component.ComponentIdPlayer) {
			if err := add(instance, id, instance.playerComponents(id)); err != nil {
				return snapshot.State{}, err
			}
		}
		ids := maps.Keys(instance.offlinePlayers)
		if incremental && instance.dirtyOffline != nil {
			ids = maps.Keys(instance.dirtyOffline)
		}
		for id := range ids {
			// A dirty player may have reconnected or moved to another instance.
			if values, ok := instance.offlinePlayers[id]; ok {
				if err := add(instance, id, values); err != nil {
					return snapshot.State{}, err
				}
			}
		}
	}
	return state, nil
}

// RestoreSnapshot validates every player before installing any. Authored
// world entities remain freshly authored. Only offline players are installed.
// Call only during startup, before installing clients or starting the update loop.
func (g *Game) RestoreSnapshot(data []byte) error {
	g.stateMutex.Lock()
	defer g.stateMutex.Unlock()
	if len(g.clients) != 0 {
		return fmt.Errorf("cannot restore a running game")
	}
	s, err := snapshot.Decode(data)
	if err != nil {
		return err
	}
	if s.Version != 2 {
		return fmt.Errorf("unsupported snapshot version %d", s.Version)
	}
	entities, err := g.decodeSnapshotPlayers(s)
	if err != nil {
		return err
	}
	g.offlinePlayers = entities
	g.root.lastCapture = nil
	return nil
}

func (g *Game) snapshotComponents(id model.EntityId, values []component.Component) []component.Component {
	if !g.temporary {
		return values
	}
	back := g.returnFor(id)
	return setLocation(values, back.MapID, back.Position)
}
