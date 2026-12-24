package system

import (
	"testing"
	"webscape/server/game/component"
	"webscape/server/game/model"
	"webscape/server/math"
)

func TestSocialParticipantsShareFacingAndPauseWandering(t *testing.T) {
	target := model.NewEntityId()
	for _, active := range []component.Component{
		component.NewCActiveConversation("greeting", target, "start"),
		&component.CTrading{TargetEntityId: target},
		&component.CBanking{TargetEntityId: target},
	} {
		t.Run(string(active.GetId()), func(t *testing.T) {
			manager := component.NewComponentManager()
			actorWalk := component.NewCRandomWalk(3, 5)
			targetWalk := component.NewCRandomWalk(3, 5)
			otherWalk := component.NewCRandomWalk(3, 5)
			actor := manager.CreateNewEntity(component.NewCPosition(math.Vec2{}), actorWalk, active)
			manager.SetEntityComponents(target, component.NewCPosition(math.Vec2{X: 1}), targetWalk)
			manager.CreateNewEntity(component.NewCPosition(math.Vec2{X: 2}), otherWalk)
			base := SystemBase{ComponentManager: manager}
			facing := FacingSystem{SystemBase: base}
			walker := RandomWalkSystem{SystemBase: base}

			facing.Update()
			assertFacingTarget(t, manager, actor, target)
			assertFacingTarget(t, manager, target, actor)
			walker.Update()
			if actorWalk.GetWalkTimer() != 3 || targetWalk.GetWalkTimer() != 3 || otherWalk.GetWalkTimer() != 2 {
				t.Fatal("only the actor and target should pause wandering")
			}

			manager.RemoveComponent(active.GetId(), actor)
			facing.Update()
			assertNoFacing(t, manager, actor)
			assertNoFacing(t, manager, target)
			walker.Update()
			if actorWalk.GetWalkTimer() != 2 || targetWalk.GetWalkTimer() != 2 || otherWalk.GetWalkTimer() != 1 {
				t.Fatal("all walkers should advance after the interaction ends")
			}
		})
	}
}

func TestTradingTransitionsCancelIncompatibleState(t *testing.T) {
	for _, action := range []string{"move", "interact", "combat", "death", "fish", "chop", "talk"} {
		t.Run(action, func(t *testing.T) {
			manager := component.NewComponentManager()
			player, target := model.NewEntityId(), model.NewEntityId()
			manager.SetEntityComponents(player, component.NewCLocomotion(component.LocomotionPhaseIdle, 0), component.NewCInteracting(target, component.InteractionOptionTrade), component.NewCPathing(component.PathingTarget{}))
			transitions := NewEntityStateTransitions(manager, nil)
			transitions.BeginSocialInteraction(player, &component.CTrading{TargetEntityId: target})
			if err := ValidateEntityState(manager, player); err != nil {
				t.Fatal(err)
			}
			switch action {
			case "move":
				transitions.BeginPathing(player, component.NewCPathing(component.PathingTarget{}))
			case "interact":
				transitions.BeginInteraction(player, component.NewCPathing(component.PathingTarget{}), component.NewCInteracting(target, component.InteractionOptionTalk))
			case "combat":
				transitions.BeginCombat(player, component.NewCCombatState(target))
			case "death":
				transitions.HandleDeath(player)
			case "fish":
				transitions.BeginFishing(player, component.NewCFishing(target, 0, math.Vec2{}))
			case "chop":
				transitions.BeginWoodcutting(player, component.NewCWoodcutting(target, 0, math.Vec2{}))
			case "talk":
				transitions.BeginSocialInteraction(player, component.NewCActiveConversation("greeting", target, "start"))
			}
			if manager.GetEntityComponent(component.ComponentIdTrading, player) != nil {
				t.Fatal("transition left trading active")
			}
		})
	}
}
