package game

import (
	"sort"
	"time"
	"webscape/server/game/collision"
	"webscape/server/game/component"
	"webscape/server/game/gameevent"
	"webscape/server/game/model"
	"webscape/server/math"
	"webscape/server/message"

	"github.com/google/uuid"
)

type returnLocation struct {
	MapID    string
	Position math.Vec2
}
type instanceTransfer struct {
	source *Game
	portal *component.CPortal
}

func (g *Game) allInstances() []*Game {
	root := g.root
	result := []*Game{root}
	keys := make([]string, 0, len(root.instances))
	for key := range root.instances {
		keys = append(keys, key)
	}
	sort.Strings(keys)
	for _, key := range keys {
		result = append(result, root.instances[key])
	}
	return result
}
func (g *Game) clientInstance(clientID string) *Game {
	for _, instance := range g.allInstances() {
		if instance.clients[clientID] != nil {
			return instance
		}
	}
	return g.root
}
func (g *Game) acceptStream(clientID string, ids []string) bool {
	// Direct in-process callers need no wire token. Network handlers always supply one.
	return len(ids) == 0 || (g.clients[clientID] != nil && ids[0] == g.clients[clientID].streamID)
}
func (g *Game) ConfigureInstances(grace time.Duration) { g.reconnectGrace = grace }

func (g *Game) getInstance(mapID string, fresh bool) *Game {
	root := g.root
	if !fresh {
		if mapID == "overworld" || (mapID == "" && root.world.MapID == "") {
			return root
		}
		if instance := root.instances["shared:"+mapID]; instance != nil {
			return instance
		}
	}
	w := root.world.Maps[mapID]
	if w == nil {
		return nil
	}
	instance := NewGameWithWorldAndChunkRadius(w, root.chunkRadius)
	instance.root, instance.stateMutex = root, root.stateMutex
	instance.instanceID = "shared:" + mapID
	if fresh {
		instance.instanceID = uuid.NewString()
	}
	instance.temporary = fresh
	instance.currentTick, instance.tickInterval = root.currentTick, root.tickInterval
	instance.adminCommands, instance.devMode = root.adminCommands, root.devMode
	instance.RetainOfflinePlayers()
	instance.RegisterSender(root.transport)
	root.instances[instance.instanceID] = instance
	return instance
}
func (g *Game) interactionUnlocked(id model.EntityId) bool {
	gate := g.componentManager.GetEntityComponent(component.ComponentIdRequiresDefeated, id)
	return gate == nil || gate.(*component.CRequiresDefeated).Satisfied
}
func (g *Game) TravelFor(player, target model.EntityId) {
	if !g.interactionUnlocked(target) {
		return
	}
	if h := g.componentManager.GetEntityComponent(component.ComponentIdHealth, player); h == nil || h.(*component.CHealth).GetCurrentHealth() <= 0 {
		return
	}
	value := g.componentManager.GetEntityComponent(component.ComponentIdPortal, target)
	if value == nil {
		return
	}
	if _, queued := g.root.transfers[player]; !queued {
		g.root.transfers[player] = instanceTransfer{source: g, portal: value.(*component.CPortal)}
	}
}
func (g *Game) EntityDied(id model.EntityId) {
	event := gameevent.NewEntityDefeated(id)
	g.EmitGameEvent(event)
	if g.componentManager.GetEntityComponent(component.ComponentIdPlayer, id) != nil {
		if g.temporary {
			g.root.transfers[id] = instanceTransfer{source: g, portal: &component.CPortal{Mode: "return"}}
		}
	}
}
func (g *Game) handleEntityDefeated(event gameevent.Event) {
	if _, ok := event.Payload.(gameevent.EntityDefeatedPayload); !ok {
		return
	}
	for id, value := range g.componentManager.GetComponent(component.ComponentIdRequiresDefeated) {
		gate := value.(*component.CRequiresDefeated)
		if g.authoredIDs[gate.EntityID] == event.TargetEntityId {
			gate.Satisfied = true
			g.componentManager.SetEntityComponent(id, gate)
		}
	}
}
func (g *Game) playerComponents(id model.EntityId) []component.Component {
	var values []component.Component
	for _, entities := range g.componentManager.GetAllComponents() {
		if c := entities[id]; c != nil {
			values = append(values, c)
		}
	}
	return values
}
func (g *Game) safePosition(pos math.Vec2) math.Vec2 {
	checker := collision.Checker{World: g.world, ComponentManager: g.componentManager, SpatialIndex: g.spatialIndex}
	for radius := 0; radius <= 8; radius++ {
		for y := -radius; y <= radius; y++ {
			for x := -radius; x <= radius; x++ {
				// Earlier radii already checked the interior of this square.
				if y > -radius && y < radius && x > -radius && x < radius {
					continue
				}
				candidate := pos.Add(math.Vec2{X: x, Y: y})
				if !checker.IsBlocked(candidate.X, candidate.Y) {
					return candidate
				}
			}
		}
	}
	return g.world.GetPlayerSpawn()
}
func (g *Game) returnFor(id model.EntityId) returnLocation {
	if location, ok := g.returns[id]; ok {
		return location
	}
	return returnLocation{MapID: "overworld", Position: g.root.world.GetPlayerSpawn()}
}
func (g *Game) detach(id model.EntityId) []component.Component {
	g.clearPlayerTargets(id)
	g.stateTransitions.HandleDeath(id)
	values := component.IdleComponents(g.playerComponents(id), g.currentTick)
	g.componentManager.RemoveEntity(id)
	return values
}
func setLocation(values []component.Component, mapID string, pos math.Vec2) []component.Component {
	result := make([]component.Component, 0, len(values)+1)
	for _, c := range values {
		if c.GetId() == component.ComponentIdMapLocation {
			continue
		}
		if c.GetId() == component.ComponentIdPosition {
			c = component.NewCPosition(pos)
		}
		result = append(result, c)
	}
	return append(result, &component.CMapLocation{MapID: mapID})
}
func (g *Game) applyTransfers() {
	pending := g.transfers
	g.transfers = make(map[model.EntityId]instanceTransfer)
	for id, transfer := range pending {
		source := transfer.source
		clientID, ok := source.clientIdToEntityId.GetKey(id)
		if !ok {
			continue
		}
		portal := transfer.portal
		var destination *Game
		var position math.Vec2
		origin := returnLocation{MapID: source.world.MapID, Position: source.componentManager.GetEntityComponent(component.ComponentIdPosition, id).(*component.CPosition).GetPosition()}
		if origin.MapID == "" {
			origin.MapID = "overworld"
		}
		if source.temporary {
			origin = source.returnFor(id)
		}
		if portal.Mode == "return" {
			back := source.returnFor(id)
			destination = g.getInstance(back.MapID, false)
			if destination == nil {
				destination = g
			}
			position = destination.safePosition(back.Position)
		} else {
			destination = g.getInstance(portal.MapID, portal.Mode == "newInstance")
			if destination == nil {
				continue
			}
			position = destination.safePosition(destination.world.Arrivals[portal.ArrivalID])
		}
		values := source.detach(id)
		state := source.clients[clientID]
		source.clientIdToEntityId.Delete(clientID)
		delete(source.clients, clientID)
		for i := range source.pendingClientEvents {
			ids := source.pendingClientEvents[i].clientIDs
			filtered := make([]string, 0, len(ids))
			for _, recipient := range ids {
				if recipient != clientID {
					filtered = append(filtered, recipient)
				}
			}
			source.pendingClientEvents[i].clientIDs = filtered
		}
		destination.componentManager.SetEntityComponents(id, setLocation(values, destination.world.MapID, position)...)
		destination.clientIdToEntityId.Put(clientID, id)
		next := newClientStreamState()
		next.streamID = uuid.NewString()
		next.inventoryMoveSequence = state.inventoryMoveSequence
		destination.clients[clientID] = next
		destination.returns[id] = origin
		if source.guestPlayers[id] {
			if destination.guestPlayers == nil {
				destination.guestPlayers = make(map[model.EntityId]bool)
			}
			destination.guestPlayers[id] = true
		}
		if source != destination {
			delete(source.guestPlayers, id)
		}
		if source != destination {
			delete(source.returns, id)
		}
		destination.sendMessage(clientID, message.NewInstanceWorldMessage(destination.world, destination.tickInterval, destination.instanceID))
		if source.temporary {
			delete(g.instances, source.instanceID)
		}
	}
}
func (g *Game) expireInstances() {
	root := g.root
	for _, instance := range root.instances {
		if !instance.temporary || instance.abandonedAt.IsZero() || root.now().Before(instance.abandonedAt.Add(root.reconnectGrace)) {
			continue
		}
		for id, values := range instance.offlinePlayers {
			back := instance.returnFor(id)
			destination := root.getInstance(back.MapID, false)
			if destination == nil {
				destination = root
			}
			if destination.offlinePlayers == nil {
				destination.RetainOfflinePlayers()
			}
			destination.offlinePlayers[id] = setLocation(values, destination.world.MapID, destination.safePosition(back.Position))
			if instance.guestPlayers[id] {
				if destination.guestPlayers == nil {
					destination.guestPlayers = make(map[model.EntityId]bool)
				}
				destination.guestPlayers[id] = true
			}
		}
		delete(root.instances, instance.instanceID)
	}
}

func (g *Game) clearPlayerTargets(id model.EntityId) {
	g.combatSystem.HandleEntityDeath(id)
	for attacker, value := range g.componentManager.GetComponent(component.ComponentIdCombatState) {
		if value.(*component.CCombatState).GetTargetId() == id {
			g.stateTransitions.HandleDeath(attacker)
		}
	}
	for follower, value := range g.componentManager.GetComponent(component.ComponentIdPathing) {
		target := value.(*component.CPathing).GetTarget().EntityId
		if target.IsPresent() && target.Unwrap() == id {
			g.stateTransitions.HandleDeath(follower)
		}
	}
}
