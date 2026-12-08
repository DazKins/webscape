package system

import (
	"webscape/server/game/component"
	"webscape/server/game/model"
	"webscape/server/math"
)

type EntityDeathHandler interface{ EntityDied(model.EntityId) }

type HealthSystem struct {
	RespawnPosition math.Vec2
	DeathHandler    EntityDeathHandler
	SystemBase
	TickSource              TickSource
	CombatImpactInvalidator CombatImpactInvalidator
}

type CombatImpactInvalidator interface {
	HandleEntityDeath(entityId model.EntityId)
}

func (s *HealthSystem) Update() {
	entityIds := s.ComponentManager.GetEntitiesWithComponents(component.ComponentIdHealth)

	for _, entityId := range entityIds {
		healthComponent := s.ComponentManager.GetEntityComponent(component.ComponentIdHealth, entityId).(*component.CHealth)

		// If health is zero or below, mark entity for removal
		if healthComponent.GetCurrentHealth() <= 0 {
			if s.DeathHandler != nil {
				s.DeathHandler.EntityDied(entityId)
			}
			if s.CombatImpactInvalidator != nil {
				s.CombatImpactInvalidator.HandleEntityDeath(entityId)
			}
			if s.ComponentManager.GetEntityComponent(component.ComponentIdPlayer, entityId) != nil {
				healthComponent.SetCurrentHealth(healthComponent.GetMaxHealth())
				s.ComponentManager.SetEntityComponent(entityId, healthComponent)

				if value := s.ComponentManager.GetEntityComponent(component.ComponentIdMana, entityId); value != nil {
					mana := value.(*component.CMana)
					mana.Restore(mana.GetMaxMana())
					s.ComponentManager.SetEntityComponent(entityId, mana)
				}

				positionComponent := s.ComponentManager.GetEntityComponent(component.ComponentIdPosition, entityId)
				if positionComponent != nil {
					position := positionComponent.(*component.CPosition)
					position.SetPosition(s.RespawnPosition)
					s.ComponentManager.SetEntityComponent(entityId, position)
				}

				s.entityStateTransitions(s.TickSource).HandleDeath(entityId)

				combatLog := s.ComponentManager.GetEntityComponent(component.ComponentIdCombatLog, entityId)
				if combatLog != nil {
					combatLog.(*component.CCombatLog).Clear()
				}
			} else {
				// Remove all components from the entity (this effectively removes it)
				s.ComponentManager.RemoveEntity(entityId)
			}
		}
	}
}
