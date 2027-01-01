package game

import (
	"testing"
	"webscape/server/game/component"
	"webscape/server/game/model"
	"webscape/server/message"
)

func TestEquippingMagicStaffRestartsCombatWithoutLosingTarget(t *testing.T) {
	assertCombatRestartOnEquip(t, "magicStaff", model.AttackMethodMagic)
}

func TestEquippingWoodenBowRestartsCombatWithRangedProfile(t *testing.T) {
	assertCombatRestartOnEquip(t, "woodenBow", model.AttackMethodRanged)
}

func starterWeaponID(t *testing.T, inventory *component.CInventory, definitionID string) model.ItemId {
	t.Helper()
	weapon := inventory.FindByDefinition(definitionID)
	if weapon == nil {
		t.Fatalf("starter inventory has no %s", definitionID)
	}
	return weapon.Id
}

func assertCombatRestartOnEquip(t *testing.T, definitionID string, wantMethod model.AttackMethod) {
	t.Helper()
	game := NewGameWithWorld(loadInterestWorld(t))
	game.RegisterSender(func(string, message.Message) {})
	playerId := model.NewEntityId()
	targetId := model.NewEntityId()
	game.HandleRegister("player", playerId, "Player")
	game.HandleRegister("target", targetId, "Target")

	combatState := component.NewCCombatState(targetId)
	combatState.BeginCasting(0, 3)
	game.componentManager.SetEntityComponent(playerId, combatState)
	inventory := game.componentManager.GetEntityComponent(component.ComponentIdInventory, playerId).(*component.CInventory)

	game.HandleEquip("player", starterWeaponID(t, inventory, definitionID))

	combatState = game.componentManager.GetEntityComponent(component.ComponentIdCombatState, playerId).(*component.CCombatState)
	if combatState.GetTargetId() != targetId || combatState.GetPhase() != component.CombatPhaseApproaching ||
		combatState.GetAttackMethod() != wantMethod || combatState.GetWindUpTicks() != 2 {
		t.Fatalf("combat state after %s equip = target %s phase %s method %s windup %d", definitionID,
			combatState.GetTargetId(), combatState.GetPhase(), combatState.GetAttackMethod(), combatState.GetWindUpTicks())
	}
}
