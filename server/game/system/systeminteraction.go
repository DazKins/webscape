package system

import (
	"webscape/server/game/component"
	"webscape/server/game/gameevent"
	"webscape/server/game/model"
	"webscape/server/util"
)

type ConversationStarter interface {
	StartConversationFor(playerEntityId model.EntityId, targetEntityId model.EntityId)
}

type BankingStarter interface {
	StartBankingFor(playerEntityId, targetEntityId model.EntityId) bool
}

type TradingStarter interface {
	StartTradingFor(playerEntityId, targetEntityId model.EntityId) bool
}

type LootHandler interface {
	LootEntityFor(playerEntityId model.EntityId, targetEntityId model.EntityId)
}

type WoodcuttingStarter interface {
	StartWoodcuttingFor(playerEntityId model.EntityId, targetEntityId model.EntityId) bool
}

type FishingStarter interface {
	StartFishingFor(playerEntityId model.EntityId, targetEntityId model.EntityId) bool
}

type PortalTraveler interface {
	TravelFor(model.EntityId, model.EntityId)
}

type InteractionSystem struct {
	PortalTraveler PortalTraveler
	SystemBase
	TickSource          TickSource
	ConversationStarter ConversationStarter
	TradingStarter      TradingStarter
	BankingStarter      BankingStarter
	EventEmitter        GameEventEmitter
	LootHandler         LootHandler
	WoodcuttingStarter  WoodcuttingStarter
	FishingStarter      FishingStarter
}

func (s *InteractionSystem) processInteraction(
	entityId model.EntityId,
	interacting *component.CInteracting,
) {
	if gate := s.ComponentManager.GetEntityComponent(component.ComponentIdRequiresDefeated, interacting.GetTargetEntityId()); gate != nil && !gate.(*component.CRequiresDefeated).Satisfied {
		return
	}
	switch interacting.GetOption() {
	case component.InteractionOptionTravel:
		if s.PortalTraveler != nil {
			s.PortalTraveler.TravelFor(entityId, interacting.GetTargetEntityId())
		}
	case component.InteractionOptionTalk, component.InteractionOptionRead:
		s.ConversationStarter.StartConversationFor(
			entityId, interacting.GetTargetEntityId())

	case component.InteractionOptionBank:
		if s.BankingStarter == nil || !s.BankingStarter.StartBankingFor(entityId, interacting.GetTargetEntityId()) {
			return
		}

	case component.InteractionOptionTrade:
		if s.TradingStarter == nil || !s.TradingStarter.StartTradingFor(entityId, interacting.GetTargetEntityId()) {
			return
		}

	case component.InteractionOptionAttack:
		// Start combat with the target entity
		combatState := component.NewCCombatState(interacting.GetTargetEntityId())
		s.entityStateTransitions(s.TickSource).BeginCombat(entityId, combatState)

	case component.InteractionOptionLoot:
		if s.LootHandler != nil {
			s.LootHandler.LootEntityFor(entityId, interacting.GetTargetEntityId())
		}

	case component.InteractionOptionOpen:
		if !s.setOpenableState(interacting.GetTargetEntityId(), true) {
			return
		}

	case component.InteractionOptionClose:
		if !s.setOpenableState(interacting.GetTargetEntityId(), false) {
			return
		}

	case component.InteractionOptionChop:
		if s.WoodcuttingStarter == nil ||
			!s.WoodcuttingStarter.StartWoodcuttingFor(entityId, interacting.GetTargetEntityId()) {
			return
		}

	case component.InteractionOptionFish:
		if s.FishingStarter == nil ||
			!s.FishingStarter.StartFishingFor(entityId, interacting.GetTargetEntityId()) {
			return
		}
	}

	s.emitInteractEvent(entityId, interacting)
}

func (s *InteractionSystem) setOpenableState(targetEntityId model.EntityId, isOpen bool) bool {
	openable := s.ComponentManager.GetEntityComponent(component.ComponentIdOpenable, targetEntityId)
	if openable == nil {
		return false
	}
	openableComponent := openable.(*component.COpenable)
	openableComponent.SetOpen(isOpen)
	s.ComponentManager.SetEntityComponent(targetEntityId, openableComponent)
	return true
}

func (s *InteractionSystem) Update() {
	// Find all entities that are trying to interact
	entityIds := s.ComponentManager.GetEntitiesWithComponents(
		component.ComponentIdInteracting,
		component.ComponentIdPosition,
	)

	for _, entityId := range entityIds {
		interacting := s.ComponentManager.GetEntityComponent(
			component.ComponentIdInteracting, entityId).(*component.CInteracting)
		position := s.ComponentManager.GetEntityComponent(
			component.ComponentIdPosition, entityId).(*component.CPosition)

		// Check if target entity still exists and get its position
		targetPositionComponent := s.ComponentManager.GetEntityComponent(
			component.ComponentIdPosition, interacting.GetTargetEntityId())

		if targetPositionComponent == nil {
			// Target no longer exists, cancel interaction
			s.entityStateTransitions(s.TickSource).FinishInteraction(entityId)
			continue
		}

		targetPosition := targetPositionComponent.(*component.CPosition)

		// Calculate Manhattan distance
		positionPos := position.GetPosition()
		targetPos := targetPosition.GetPosition()
		hasApproach := false
		if c := s.ComponentManager.GetEntityComponent(component.ComponentIdPortal, interacting.GetTargetEntityId()); c != nil {
			if offset := c.(*component.CPortal).Approach; offset != nil {
				targetPos = targetPos.Add(*offset)
				hasApproach = true
			}
		}
		dx := targetPos.X - positionPos.X
		if dx < 0 {
			dx = -dx
		}
		dy := targetPos.Y - positionPos.Y
		if dy < 0 {
			dy = -dy
		}
		distance := dx + dy

		interactionRange := 1
		if hasApproach {
			interactionRange = 0
		}
		if interacting.GetOption() == component.InteractionOptionLoot &&
			s.ComponentManager.GetEntityComponent(component.ComponentIdDroppedItem, interacting.GetTargetEntityId()) != nil {
			interactionRange = 0
		}
		if interacting.GetOption() == component.InteractionOptionAttack {
			if stats := s.ComponentManager.GetEntityComponent(component.ComponentIdCombatStats, entityId); stats != nil {
				interactionRange = max(1, stats.(*component.CCombatStats).GetAttackRange())
			}
		}

		if distance <= interactionRange {
			transitions := s.entityStateTransitions(s.TickSource)
			if !transitions.SettleForInteraction(entityId) {
				continue
			}

			// Ready to interact! Process the interaction
			s.processInteraction(entityId, interacting)

			// Remove the interacting component after processing
			transitions.FinishInteraction(entityId)
		}
		// If not in range, keep the component and let pathing system handle movement
	}
}

func (s *InteractionSystem) emitInteractEvent(entityId model.EntityId, interacting *component.CInteracting) {
	if s.EventEmitter == nil {
		return
	}
	metadata := s.ComponentManager.GetEntityComponent(component.ComponentIdMetadata, interacting.GetTargetEntityId())
	if metadata == nil {
		return
	}
	metadataObject, ok := metadata.(*component.CMetadata).GetMetadata().(util.JObject)
	if !ok {
		return
	}
	objectId, ok := metadataObject["objectId"].(util.JString)
	if !ok || objectId == "" {
		return
	}

	event := gameevent.New(
		"interact:object:"+gameevent.NormalizeToken(string(objectId))+":"+gameevent.NormalizeToken(string(interacting.GetOption())),
		entityId,
	)
	event.TargetEntityId = interacting.GetTargetEntityId()
	s.EventEmitter.EmitGameEvent(event)
}
