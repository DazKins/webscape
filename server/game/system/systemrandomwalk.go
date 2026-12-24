package system

import (
	"math/rand"
	"webscape/server/game/collision"
	"webscape/server/game/component"
	"webscape/server/game/world"
	"webscape/server/math"
)

const WALK_TIMER = 2
const WALK_TIMER_VARIANCE = 1

var DIRECTIONS = []math.Vec2{
	{X: 0, Y: 1},
	{X: 1, Y: 0},
	{X: 0, Y: -1},
	{X: -1, Y: 0},
}

type RandomWalkSystem struct {
	SystemBase
	World        *world.World
	SpatialIndex SpatialCandidates
	TickSource   TickSource
}

func (s *RandomWalkSystem) Update() {
	walkers := s.ComponentManager.GetComponent(component.ComponentIdRandomWalk)
	if len(walkers) == 0 {
		return
	}

	participants := socialParticipantIds(s.ComponentManager)
	for entityId, value := range walkers {
		position := s.ComponentManager.GetEntityComponent(component.ComponentIdPosition, entityId)
		if position == nil {
			continue
		}
		if s.ComponentManager.GetEntityComponent(component.ComponentIdCombatState, entityId) != nil {
			continue
		}
		if participants[entityId] {
			continue
		}
		if s.ComponentManager.GetEntityComponent(component.ComponentIdInteracting, entityId) != nil {
			continue
		}
		if s.ComponentManager.GetEntityComponent(component.ComponentIdPathing, entityId) != nil {
			continue
		}

		randomwalkComponent := value.(*component.CRandomWalk)
		positionComponent := position.(*component.CPosition)
		if !randomwalkComponent.HasOrigin() {
			randomwalkComponent.SetOrigin(positionComponent.GetPosition())
		}

		newTimer := randomwalkComponent.GetWalkTimer() - 1
		randomwalkComponent.SetWalkTimer(newTimer)
		if newTimer <= 0 {
			direction := DIRECTIONS[rand.Intn(len(DIRECTIONS))]
			currentPos := positionComponent.GetPosition()
			newPosition := currentPos.Add(direction)

			if s.isWithinRandomWalkBounds(randomwalkComponent, newPosition) &&
				!s.collision().IsBlocked(newPosition.X, newPosition.Y) {
				s.entityStateTransitions(s.TickSource).BeginMoving(entityId)
				positionComponent.SetPosition(newPosition)
				s.ComponentManager.SetEntityComponent(entityId, positionComponent)
			}

			randomwalkComponent.SetWalkTimer(WALK_TIMER + rand.Intn(WALK_TIMER_VARIANCE*2) - WALK_TIMER_VARIANCE)
		}
	}
}

func (s *RandomWalkSystem) collision() collision.Checker {
	return collision.Checker{
		World:            s.World,
		ComponentManager: s.ComponentManager,
		SpatialIndex:     s.SpatialIndex,
	}
}

func (s *RandomWalkSystem) isWithinRandomWalkBounds(randomWalk *component.CRandomWalk, position math.Vec2) bool {
	origin := randomWalk.GetOrigin()
	dx := position.X - origin.X
	if dx < 0 {
		dx = -dx
	}
	dy := position.Y - origin.Y
	if dy < 0 {
		dy = -dy
	}
	return dx+dy <= randomWalk.GetMaxDistance()
}
