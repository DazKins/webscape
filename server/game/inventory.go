package game

import (
	"webscape/server/game/component"
	"webscape/server/game/model"
)

func (g *Game) HandleDrink(clientID string, itemID model.ItemId, streamIDs ...string) {
	g.stateMutex.Lock()
	defer g.stateMutex.Unlock()
	g = g.clientInstance(clientID)
	if !g.acceptStream(clientID, streamIDs) {
		return
	}
	playerID, ok := g.clientIdToEntityId.Get(clientID)
	if !ok {
		return
	}
	inventory, _ := g.componentManager.GetEntityComponent(component.ComponentIdInventory, playerID).(*component.CInventory)
	health, _ := g.componentManager.GetEntityComponent(component.ComponentIdHealth, playerID).(*component.CHealth)
	if inventory == nil || health == nil {
		return
	}
	current := health.GetCurrentHealth()
	if current <= 0 || current >= health.GetMaxHealth() {
		return
	}
	item := inventory.GetItem(itemID)
	if item == nil {
		return
	}
	amount := min(item.Definition().HealAmount, health.GetMaxHealth()-current)
	if amount <= 0 {
		return
	}
	if item.Quantity > 1 {
		item.Quantity--
	} else if !inventory.RemoveItem(itemID) {
		return
	}
	health.SetCurrentHealth(current + amount)
	g.componentManager.SetEntityComponents(playerID, inventory, health)
}

func (g *Game) HandleInventoryMove(clientID string, itemID model.ItemId, slot int, sequence uint64, streamIDs ...string) {
	g.stateMutex.Lock()
	defer g.stateMutex.Unlock()
	g = g.clientInstance(clientID)
	if !g.acceptStream(clientID, streamIDs) {
		return
	}
	playerID, ok := g.clientIdToEntityId.Get(clientID)
	if !ok {
		return
	}
	state := g.clients[clientID]
	if state == nil || sequence == 0 || sequence > 9007199254740991 || sequence <= state.inventoryMoveSequence {
		return
	}
	// Acknowledge rejected moves too so the client can discard its prediction.
	state.inventoryMoveSequence = sequence
	value := g.componentManager.GetEntityComponent(component.ComponentIdInventory, playerID)
	if value == nil {
		return
	}
	inventory := value.(*component.CInventory)
	if inventory.MoveItem(itemID, slot) {
		g.componentManager.SetEntityComponent(playerID, inventory)
	}
}
