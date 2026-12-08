package system

import (
	"webscape/server/game/collision"
	"webscape/server/game/component"
	"webscape/server/game/model"
	"webscape/server/game/world"
	"webscape/server/math"
	"webscape/server/util"
)

// AggressionSystem acquires nearby visible players and returns NPCs to their home
// when a chase leaves the authored territory. Each instance runs its own system.
type AggressionSystem struct {
	SystemBase
	World        *world.World
	SpatialIndex SpatialCandidates
	TickSource   TickSource
}

func (s *AggressionSystem) Update() {
	checker := collision.Checker{World: s.World, ComponentManager: s.ComponentManager, SpatialIndex: s.SpatialIndex}
	players := s.ComponentManager.GetEntitiesWithComponents(component.ComponentIdPlayer, component.ComponentIdPosition, component.ComponentIdHealth)
	for _, id := range s.ComponentManager.GetEntitiesWithComponents(component.ComponentIdAggressive, component.ComponentIdPosition, component.ComponentIdHealth, component.ComponentIdCombatStats) {
		if s.ComponentManager.GetEntityComponent(component.ComponentIdPlayer, id) != nil {
			continue
		}
		c := s.ComponentManager.GetEntityComponent(component.ComponentIdAggressive, id).(*component.CAggressive)
		at := s.ComponentManager.GetEntityComponent(component.ComponentIdPosition, id).(*component.CPosition).GetPosition()
		if s.ComponentManager.GetEntityComponent(component.ComponentIdHealth, id).(*component.CHealth).GetCurrentHealth() <= 0 {
			continue
		}
		transitions := s.entityStateTransitions(s.TickSource)
		if combat := s.ComponentManager.GetEntityComponent(component.ComponentIdCombatState, id); combat != nil {
			c.Engaged = true
			target := combat.(*component.CCombatState).GetTargetId()
			pos := s.ComponentManager.GetEntityComponent(component.ComponentIdPosition, target)
			hp := s.ComponentManager.GetEntityComponent(component.ComponentIdHealth, target)
			if pos != nil && hp != nil && hp.(*component.CHealth).GetCurrentHealth() > 0 && manhattanDistance(at, c.Origin) <= c.LeashRadius && manhattanDistance(pos.(*component.CPosition).GetPosition(), c.Origin) <= c.LeashRadius {
				continue
			}
			transitions.EndCombat(id)
			c.Returning = true
			c.Engaged = false
		} else if c.Engaged {
			// Transfers and death can clear combat before this system runs.
			c.Engaged = false
			c.Returning = true
		}
		if c.Returning {
			if at == c.Origin {
				c.Returning = false
				continue
			}
			transitions.BeginPathing(id, component.NewCPathing(component.PathingTarget{Position: util.OptionalSome(c.Origin)}))
			continue
		}
		nearest := model.EntityId{}
		best := c.Radius + 1
		for _, player := range players {
			hp := s.ComponentManager.GetEntityComponent(component.ComponentIdHealth, player).(*component.CHealth)
			pos := s.ComponentManager.GetEntityComponent(component.ComponentIdPosition, player).(*component.CPosition).GetPosition()
			distance := manhattanDistance(at, pos)
			if hp.GetCurrentHealth() <= 0 || distance >= best || manhattanDistance(pos, c.Origin) > c.LeashRadius || !aggressionSight(checker, at, pos) {
				continue
			}
			nearest, best = player, distance
		}
		if best <= c.Radius {
			c.Engaged = true
			transitions.BeginCombat(id, component.NewCCombatState(nearest))
		}
	}
}

func aggressionSight(checker collision.Checker, from, to math.Vec2) bool {
	// Trace tile centers; CanStep prevents looking diagonally through wall corners.
	dx, dy := absInt(to.X-from.X), absInt(to.Y-from.Y)
	sx, sy := 1, 1
	if from.X > to.X {
		sx = -1
	}
	if from.Y > to.Y {
		sy = -1
	}
	err := dx - dy
	for from != to {
		next := from
		twice := 2 * err
		if twice > -dy {
			err -= dy
			next.X += sx
		}
		if twice < dx {
			err += dx
			next.Y += sy
		}
		if !checker.CanStep(from, next) {
			return false
		}
		from = next
	}
	return true
}
