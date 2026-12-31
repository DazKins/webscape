package game

import (
	"maps"
	"webscape/server/game/component"
	"webscape/server/game/model"
	"webscape/server/game/world"
	"webscape/server/util"
)

type componentSnapshot map[component.ComponentId]map[model.EntityId]util.Json

func (s componentSnapshot) put(id component.ComponentId, entity model.EntityId, value util.Json) {
	if s[id] == nil {
		s[id] = make(map[model.EntityId]util.Json)
	}
	s[id][entity] = value
}

// A pass only lives for one uninterrupted sync under stateMutex. Commands and
// admissions can change the world without advancing currentTick.
type syncPass struct {
	interactions map[model.EntityId][]component.InteractionOption
	serialized   componentSnapshot
	views        map[viewKey]*syncView
}

type viewKey struct {
	center     world.ChunkCoord
	registered bool
}

type syncView struct {
	// Pointer identity marks clients that saw exactly the same non-owner
	// state in this pass. Only this small key survives in clientStreamState.
	key     *viewKey
	visible map[model.EntityId]bool
	deltas  map[*viewKey][]componentChange
}

type componentChange struct {
	id     component.ComponentId
	entity model.EntityId
	value  util.Json // nil means removal
}

func newSyncPass() *syncPass {
	return &syncPass{
		views:        make(map[viewKey]*syncView),
		interactions: make(map[model.EntityId][]component.InteractionOption),
	}
}

func (g *Game) syncClients() {
	pass := newSyncPass()
	if len(g.clients) > 1 {
		pass.serialized = make(componentSnapshot)
	}
	for clientID := range g.clients {
		g.syncClientInPass(clientID, pass)
	}
}

func (g *Game) syncClient(clientID string) {
	g.syncClientInPass(clientID, newSyncPass())
}

var ownerOnly = map[component.ComponentId]bool{
	component.ComponentIdBank:    true,
	component.ComponentIdBanking: true,
	component.ComponentIdTrading: true,
}

func (g *Game) viewChanges(pass *syncPass, state *clientStreamState, key viewKey, player model.EntityId) []componentChange {
	view := pass.views[key]
	if view == nil {
		view = &syncView{
			key:     &key,
			visible: g.spatialIndex.EntitiesInChunks(state.loadedChunks),
			deltas:  make(map[*viewKey][]componentChange),
		}
		pass.views[key] = view
	}
	if key.registered && !view.visible[player] {
		// Preserve self-visibility outside indexed chunks without adding this
		// player to another client's view or reusing its history.
		visible := maps.Clone(view.visible)
		visible[player] = true
		state.lastView = new(viewKey)
		return g.diffView(visible, true, state.baseline, pass.serialized)
	}

	// Clients arriving in the same chunk can have different histories.
	changes, found := view.deltas[state.lastView]
	if !found {
		changes = g.diffView(view.visible, key.registered, state.baseline, pass.serialized)
		view.deltas[state.lastView] = changes
	}
	state.lastView = view.key
	return changes
}

func (g *Game) componentDelta(pass *syncPass, state *clientStreamState, key viewKey, player model.EntityId) (componentSnapshot, map[component.ComponentId][]model.EntityId) {
	changes := g.viewChanges(pass, state, key, player)
	updated := make(componentSnapshot)
	removed := make(map[component.ComponentId][]model.EntityId)
	apply := func(change componentChange) {
		id, entity := change.id, change.entity
		if key.registered {
			if _, known := pass.interactions[entity]; !known {
				pass.interactions[entity] = g.getInteractionOptionsForEntity(entity)
			}
		}
		if change.value == nil {
			removed[id] = append(removed[id], entity)
			delete(state.baseline[id], entity)
			return
		}
		// Serializers may return live, nested ECS data (notably metadata).
		// Detach only changes, once per recipient, before retaining or sending.
		value := cloneJSON(change.value)
		updated.put(id, entity, value)
		state.baseline.put(id, entity, value)
	}
	for _, change := range changes {
		apply(change)
	}
	if key.registered {
		for id := range ownerOnly {
			var value util.Json
			if id != component.ComponentIdBank || g.componentManager.GetEntityComponent(component.ComponentIdBanking, player) != nil {
				if c, ok := g.componentManager.GetEntityComponent(id, player).(component.SerializeableComponent); ok {
					value = c.Serialize()
				}
			}
			old := state.baseline[id][player]
			if (old != nil || value != nil) && !util.JsonEqual(old, value) {
				apply(componentChange{id, player, value})
			}
		}
	}
	return updated, removed
}

func (g *Game) diffView(visible map[model.EntityId]bool, registered bool, baseline, serialized componentSnapshot) []componentChange {
	var changes []componentChange
	components := g.componentManager.GetAllComponents()
	for id, entities := range components {
		if ownerOnly[id] || (!registered && !isPublicObserverComponent(id)) {
			continue
		}
		cache := serialized[id]
		previous := baseline[id]
		for entity, c := range entities {
			if !visible[entity] {
				continue
			}
			serializable, ok := c.(component.SerializeableComponent)
			if !ok {
				continue
			}
			value, cached := cache[entity]
			if !cached {
				value = serializable.Serialize()
				if serialized != nil {
					if cache == nil {
						cache = make(map[model.EntityId]util.Json)
						serialized[id] = cache
					}
					cache[entity] = value
				}
			}
			if !util.JsonEqual(previous[entity], value) {
				changes = append(changes, componentChange{id, entity, value})
			}
		}
	}
	for id, entities := range baseline {
		if ownerOnly[id] {
			continue
		}
		current := components[id]
		for entity := range entities {
			_, serializable := current[entity].(component.SerializeableComponent)
			if !serializable || !visible[entity] {
				changes = append(changes, componentChange{id, entity, nil})
			}
		}
	}
	return changes
}

func cloneJSON(value util.Json) util.Json {
	switch v := value.(type) {
	case util.JObject:
		if v == nil {
			return v
		}
		obj := make(util.JObject, len(v))
		for k, item := range v {
			obj[k] = cloneJSON(item)
		}
		return obj
	case util.JArray:
		if v == nil {
			return v
		}
		return util.JArrayFrom(v, cloneJSON)
	default:
		return value
	}
}
