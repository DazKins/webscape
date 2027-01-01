package game

import (
	"encoding/json"
	"testing"
	"webscape/server/game/component"
	"webscape/server/game/model"
	"webscape/server/message"
	"webscape/server/util"
)

func TestDrinkHealsOnceAndConsumesSelectedPotion(t *testing.T) {
	g, playerID, inventory := newDropTestGame(t)
	health := g.componentManager.GetEntityComponent(component.ComponentIdHealth, playerID).(*component.CHealth)
	health.SetCurrentHealth(40)
	starter := inventory.FindByDefinition("healthPotion")
	potion := model.NewItem("healthPotion")
	if starter == nil || !inventory.AddItem(potion) {
		t.Fatal("expected two potions")
	}
	stream := g.clients["player"].streamID
	g.HandleDrink("player", potion.Id, stream)
	g.HandleDrink("player", potion.Id, stream)
	if health.GetCurrentHealth() != 65 || inventory.HasItem(potion.Id) || !inventory.HasItem(starter.Id) {
		t.Fatal("drinking twice with the same ID should heal once and leave the other bottle")
	}

	health.SetMaxHealth(70)
	g.HandleDrink("player", starter.Id, stream)
	if health.GetCurrentHealth() != 70 || inventory.HasItem(starter.Id) {
		t.Fatal("expected the remaining potion to heal only the missing HP")
	}
}

func TestDrinkRejectsInvalidRequestsWithoutSpendingItems(t *testing.T) {
	g, playerID, inventory := newDropTestGame(t)
	health := g.componentManager.GetEntityComponent(component.ComponentIdHealth, playerID).(*component.CHealth)
	otherID := model.NewEntityId()
	g.HandleRegister("other", otherID, "Other")
	other := g.componentManager.GetEntityComponent(component.ComponentIdInventory, otherID).(*component.CInventory)
	foreign := other.FindByDefinition("healthPotion")
	potion := inventory.FindByDefinition("healthPotion")
	before := inventory.Serialize()
	for _, hp := range []int{health.GetMaxHealth(), 0, -1} {
		health.SetCurrentHealth(hp)
		g.HandleDrink("player", potion.Id)
		if health.GetCurrentHealth() != hp || !util.JsonEqual(before, inventory.Serialize()) {
			t.Fatalf("drinking at %d HP changed state", hp)
		}
	}
	health.SetCurrentHealth(20)
	g.HandleDrink("unknown", potion.Id)
	g.HandleDrink("player", potion.Id, "stale-stream")
	g.HandleDrink("player", foreign.Id)
	g.HandleDrink("player", inventory.FindByDefinition("bread").Id)
	g.HandleDrink("player", inventory.FindByDefinition("ironSword").Id)
	if health.GetCurrentHealth() != 20 || !util.JsonEqual(before, inventory.Serialize()) || !other.HasItem(foreign.Id) {
		t.Fatal("invalid drink changed health or inventory")
	}
}

func TestInventoryMoveUsesConnectionOwnership(t *testing.T) {
	g, _, inventory := newDropTestGame(t)
	g.HandleRegister("other", model.NewEntityId(), "Other")
	item := inventory.GetAllItems()[0]
	before := inventory.Serialize()
	g.HandleInventoryMove("other", item.Id, 19, 1)
	g.HandleInventoryMove("unregistered", item.Id, 19, 1)
	g.HandleInventoryMove("player", item.Id, component.InventoryCapacity, 1)
	if !util.JsonEqual(before, inventory.Serialize()) {
		t.Fatal("unauthorized move changed inventory")
	}
	g.HandleInventoryMove("player", item.Id, 19, 2)
	wire := inventory.Serialize().(util.JObject)
	if wire["items"].(util.JArray)[0].(util.JObject)["slot"] != util.JNumber(19) {
		t.Fatal("position not replicated")
	}
}

func TestInventoryMoveAcknowledgementsFollowStateAndAreConnectionScoped(t *testing.T) {
	g, _, inventory := newDropTestGame(t)
	g.HandleRegister("other", model.NewEntityId(), "Other")
	item := inventory.GetAllItems()[0]
	g.HandleInventoryMove("player", item.Id, 19, 1)
	// A rejected request still completes, even when no components change.
	g.HandleInventoryMove("player", model.NewItemId(), 0, 2)
	g.HandleInventoryMove("player", item.Id, 18, 1) // stale duplicate
	if inventory.Serialize().(util.JObject)["items"].(util.JArray)[0].(util.JObject)["slot"] != util.JNumber(19) {
		t.Fatal("stale request moved item")
	}
	var updates = map[string]map[string]any{}
	g.RegisterSender(func(client string, msg message.Message) {
		if msg.Metadata.Type != message.MessageTypeGameUpdate {
			return
		}
		raw, _ := json.Marshal(msg.Data)
		var data map[string]any
		if err := json.Unmarshal(raw, &data); err != nil {
			t.Fatal(err)
		}
		updates[client] = data
	})
	g.syncClient("player")
	g.syncClient("other")
	if updates["player"]["inventoryMoveSequence"] != float64(2) || updates["other"]["inventoryMoveSequence"] != float64(0) {
		t.Fatal("acknowledgement leaked or was omitted")
	}
	g.syncClient("player")
	if len(updates["player"]["entities"].([]any)) != 0 || updates["player"]["inventoryMoveSequence"] != float64(2) {
		t.Fatal("unchanged tick lost acknowledgement")
	}
	g.HandleLeave("player")
	g.HandleRegister("player", model.NewEntityId(), "New session")
	if g.clients["player"].inventoryMoveSequence != 0 {
		t.Fatal("new connection inherited acknowledgement")
	}
}

func TestInventoryMovesAcrossPortal(t *testing.T) {
	g := instanceFixture(t)
	id := admitInstancePlayer(g, "player")
	inventory := g.componentManager.GetEntityComponent(component.ComponentIdInventory, id).(*component.CInventory)
	item := inventory.GetAllItems()[0]
	source := g.clients["player"].streamID
	g.HandleInventoryMove("player", item.Id, 19, 1, source)

	cave := enterInstance(t, g, "player", id, "enter")
	state := cave.clients["player"]
	check := func(sequence uint64, slot util.JNumber) {
		t.Helper()
		items := inventory.Serialize().(util.JObject)["items"].(util.JArray)
		if got := items[0].(util.JObject)["slot"]; got != slot || state.inventoryMoveSequence != sequence {
			t.Fatalf("got slot %v and sequence %d, want %v and %d", got, state.inventoryMoveSequence, slot, sequence)
		}
	}
	check(1, 19)
	g.HandleInventoryMove("player", item.Id, 18, 2, source)         // in flight during transfer
	g.HandleInventoryMove("player", item.Id, 16, 1, state.streamID) // duplicate on new stream
	check(1, 19)
	g.HandleInventoryMove("player", item.Id, 17, 3, state.streamID)
	check(3, 17)
}
