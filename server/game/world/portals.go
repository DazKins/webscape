package world

import (
	"fmt"
	"slices"
	"webscape/server/game/component"
	"webscape/server/math"
)

// CloneEntities prevents mutable nested spawn templates leaking between instances.
func (w *World) CloneEntities() []WorldEntity {
	entities := slices.Clone(w.entities)
	for i := range entities {
		entities[i].Components = component.CloneComponentMap(entities[i].Components)
	}
	return entities
}

func validateMapLinks(maps map[string]*World) error {
	for mapID, w := range maps {
		entities := map[string]WorldEntity{}
		for _, e := range w.entities {
			entities[e.Id] = e
		}
		for _, e := range w.entities {
			if raw, exists := e.Components["arrival"]; exists {
				if marker, ok := raw.(map[string]any); !ok || len(marker) != 0 {
					return fmt.Errorf("entity %s arrival must be an empty object", e.Id)
				}
			}
			if template, ok := entitySpawnTemplateComponents(e); ok {
				for _, key := range []string{"portal", "arrival", "requiresDefeated", "playerSpawn"} {
					if _, exists := template[key]; exists {
						return fmt.Errorf("entity %s: travel and condition components must be directly authored", e.Id)
					}
				}
			}
			if raw, ok := e.Components["portal"]; ok {
				portal, err := component.ParsePortal(raw)
				if err != nil {
					return fmt.Errorf("map %s entity %s: %w", mapID, e.Id, err)
				}
				if portal.Approach != nil {
					pos, _ := entityPosition(e)
					width, height := entitySize(e)
					offset := *portal.Approach
					adjacent := (offset.X == -1 || offset.X == width) && offset.Y >= 0 && offset.Y < height || (offset.Y == -1 || offset.Y == height) && offset.X >= 0 && offset.X < width
					if !adjacent || w.IsAuthoredBlocked(pos.Add(offset)) {
						return fmt.Errorf("portal %s approach must be an unblocked tile beside its footprint", e.Id)
					}
				}
				if portal.Mode != "return" {
					target := maps[portal.MapID]
					if target == nil {
						return fmt.Errorf("portal %s references unknown map %s", e.Id, portal.MapID)
					}
					if _, ok := target.Arrivals[portal.ArrivalID]; !ok {
						return fmt.Errorf("portal %s references unknown arrival %s", e.Id, portal.ArrivalID)
					}
				}
			}
			if raw, ok := e.Components["requiresDefeated"]; ok {
				gate, err := component.ParseRequiresDefeated(raw)
				if err != nil {
					return fmt.Errorf("entity %s: %w", e.Id, err)
				}
				target, ok := entities[gate.EntityID]
				if !ok || target.Id == e.Id || !hasComponent(target, "health") || hasComponent(target, "spawn") || hasComponent(target, "arrival") || hasComponent(target, "playerSpawn") {
					return fmt.Errorf("entity %s requiresDefeated must reference a different direct health entity", e.Id)
				}
			}
			if hasComponent(e, "arrival") || hasComponent(e, "playerSpawn") {
				pos, _ := entityPosition(e)
				if w.GetStaticWall(pos.X, pos.Y) {
					return fmt.Errorf("entity %s arrival is blocked", e.Id)
				}
				for _, blocker := range w.entities {
					meta, _ := blocker.Components["metadata"].(map[string]any)
					if meta["blocksMovement"] != true {
						continue
					}
					at, _ := entityPosition(blocker)
					width, height := entitySize(blocker)
					if pos.X >= at.X && pos.X < at.X+width && pos.Y >= at.Y && pos.Y < at.Y+height {
						return fmt.Errorf("entity %s arrival overlaps blocker %s", e.Id, blocker.Id)
					}
				}
			}
		}
	}
	return nil
}

// IsAuthoredBlocked is used when restoring locations against freshly authored maps.
func (w *World) IsAuthoredBlocked(pos math.Vec2) bool {
	if w.GetStaticWall(pos.X, pos.Y) {
		return true
	}
	for _, e := range w.entities {
		metadata, _ := e.Components["metadata"].(map[string]any)
		if metadata["blocksMovement"] != true {
			continue
		}
		if openable, ok := e.Components["openable"].(map[string]any); ok && openable["isOpen"] == true {
			continue
		}
		at, _ := entityPosition(e)
		width, height := entitySize(e)
		if pos.X >= at.X && pos.X < at.X+width && pos.Y >= at.Y && pos.Y < at.Y+height {
			return true
		}
	}
	return false
}
