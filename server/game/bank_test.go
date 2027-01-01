package game

import (
	"encoding/json"
	"strings"
	"testing"
	"webscape/server/game/component"
	"webscape/server/game/gameevent"
	"webscape/server/game/model"
	"webscape/server/game/system"
	"webscape/server/math"
	"webscape/server/message"
	"webscape/server/util"
)

func newBankTestGame(t *testing.T) (*Game, model.EntityId, model.EntityId, *component.CInventory) {
	t.Helper()
	g, player, inventory := newDropTestGame(t)
	target := g.componentManager.CreateNewEntity(component.NewCPosition(math.Vec2{X: 1, Y: 0}), &component.CBanker{})
	g.update()
	return g, player, target, inventory
}

func bankDeltas(t *testing.T, messages []message.Message) map[string]any {
	t.Helper()
	result := map[string]any{}
	for _, msg := range messages {
		if msg.Metadata.Type != message.MessageTypeGameUpdate {
			continue
		}
		var wire struct {
			Data struct {
				Entities []struct {
					ComponentId string
					Data        any
				}
			}
		}
		if err := json.Unmarshal([]byte(msg.Marshal()), &wire); err != nil {
			t.Fatal(err)
		}
		for _, delta := range wire.Data.Entities {
			if delta.ComponentId == "bank" || delta.ComponentId == "banking" {
				result[delta.ComponentId] = delta.Data
			}
		}
	}
	return result
}

func TestBankLifecyclePrivacyAndStateBeforeResults(t *testing.T) {
	g, player, target, inventory := newBankTestGame(t)
	g.HandleRegister("other", model.NewEntityId(), "Other")
	sent := map[string][]message.Message{}
	g.RegisterSender(func(client string, msg message.Message) { sent[client] = append(sent[client], msg) })
	g.update()
	if len(bankDeltas(t, sent["player"])) != 0 {
		t.Fatal("bank exposed outside session")
	}
	g.HandleInteract("player", target, component.InteractionOptionBank)
	g.update()
	if err := system.ValidateEntityState(g.componentManager, player); err != nil {
		t.Fatal(err)
	}
	for a, b := range map[model.EntityId]model.EntityId{player: target, target: player} {
		facing := g.componentManager.GetEntityComponent(component.ComponentIdFacing, a)
		if facing == nil || facing.(*component.CFacing).GetTargetEntityId() != b {
			t.Fatal("bank participants not facing")
		}
	}
	if len(bankDeltas(t, sent["player"])) != 2 || len(bankDeltas(t, sent["other"])) != 0 {
		t.Fatal("incorrect bank visibility")
	}
	collected := 0
	g.RegisterGameEventHandler(gameevent.HandlerFunc(func(event gameevent.Event) {
		if strings.HasPrefix(event.Id, "collect:") {
			collected++
		}
	}))
	item := inventory.GetAllItems()[0]
	sent = map[string][]message.Message{}
	g.HandleBankTransfer("player", target, true, item.Id, 1)
	g.update()
	types := messageTypes(sent["player"])
	state, result := indexOfMessageType(types, message.MessageTypeGameUpdate), indexOfMessageType(types, message.MessageTypeBankResult)
	if inventory.HasItem(item.Id) || state < 0 || result <= state {
		t.Fatal("deposit failed or result preceded state")
	}
	if indexOfMessageType(messageTypes(sent["other"]), message.MessageTypeBankResult) >= 0 || len(bankDeltas(t, sent["other"])) != 0 {
		t.Fatal("bank result or contents leaked")
	}
	g.HandleBankTransfer("player", target, false, item.Id, 1)
	if !inventory.HasItem(item.Id) || collected != 0 {
		t.Fatal("withdrawal lost item or counted as loot")
	}
	g.HandleBankClose("player", model.NewEntityId())
	if g.componentManager.GetEntityComponent(component.ComponentIdBanking, player) == nil {
		t.Fatal("stale close ended session")
	}
	sent = map[string][]message.Message{}
	g.HandleMove("player", 0, 1)
	g.update()
	deltas := bankDeltas(t, sent["player"])
	if len(deltas) != 2 || deltas["bank"] != nil || deltas["banking"] != nil {
		t.Fatal("leaving bank did not remove private replicated state")
	}
	if g.componentManager.GetEntityComponent(component.ComponentIdFacing, target) != nil {
		t.Fatal("banker still facing departed player")
	}
}

func TestBankRejectsInvalidAccess(t *testing.T) {
	for _, reason := range []string{"closed", "distance", "visibility", "removed", "combat", "death", "other banker", "equipped", "unknown player"} {
		t.Run(reason, func(t *testing.T) {
			g, player, target, inventory := newBankTestGame(t)
			if !g.StartBankingFor(player, target) {
				t.Fatal("cannot bank")
			}
			item := inventory.GetAllItems()[0]
			client := "player"
			switch reason {
			case "closed":
				g.HandleBankClose(client, target)
			case "distance":
				movePlayerForTest(g, player, 0, 3)
			case "visibility":
				g.clients[client].loadedChunks = nil
			case "removed":
				g.componentManager.RemoveEntity(target)
			case "combat":
				g.componentManager.SetEntityComponent(target, component.NewCCombatState(player))
			case "death":
				g.componentManager.SetEntityComponent(player, component.NewCHealth(100, 0))
			case "other banker":
				target = g.componentManager.CreateNewEntity(component.NewCPosition(math.Vec2{X: 0, Y: 1}), &component.CBanker{})
			case "equipped":
				g.HandleEquip(client, item.Id)
			case "unknown player":
				client = "stranger"
			}
			bank := g.componentManager.GetEntityComponent(component.ComponentIdBank, player).(*component.CBank)
			beforeInventory, beforeBank := inventory.Serialize(), bank.Serialize()
			g.HandleBankTransfer(client, target, true, item.Id, 1)
			if !util.JsonEqual(beforeInventory, inventory.Serialize()) || !util.JsonEqual(beforeBank, bank.Serialize()) {
				t.Fatal("unauthorized transfer changed items")
			}
			switch reason {
			case "distance", "visibility", "removed", "combat", "death":
				validator := system.BankingSystem{SystemBase: system.SystemBase{ComponentManager: g.componentManager}, Validator: g}
				validator.Update()
				if g.componentManager.GetEntityComponent(component.ComponentIdBanking, player) != nil {
					t.Fatal("invalid session survived")
				}
			}
		})
	}
}

func TestBankSharedAcrossBankersAndIsolatedBetweenPlayers(t *testing.T) {
	g, player, first, inventory := newBankTestGame(t)
	second := g.componentManager.CreateNewEntity(component.NewCPosition(math.Vec2{X: 0, Y: 1}), &component.CBanker{})
	other := model.NewEntityId()
	g.HandleRegister("other", other, "Other")
	g.update()
	if !g.StartBankingFor(player, first) {
		t.Fatal("first banker unavailable")
	}
	bank := g.componentManager.GetEntityComponent(component.ComponentIdBank, player).(*component.CBank)
	item := inventory.GetAllItems()[0]
	g.HandleBankTransfer("player", first, true, item.Id, 1)
	if inventory.HasItem(item.Id) || bank.GetItem(item.Id) == nil {
		t.Fatal("deposit did not move the item into the player's bank")
	}
	g.HandleBankClose("player", first)
	g.HandleInteract("other", first, component.InteractionOptionBank)
	g.update()
	if g.componentManager.GetEntityComponent(component.ComponentIdBanking, other) == nil {
		t.Fatal("other player could not open the bank")
	}
	otherInventory := g.componentManager.GetEntityComponent(component.ComponentIdInventory, other).(*component.CInventory)
	g.HandleBankTransfer("other", first, false, item.Id, 1)
	if otherInventory.HasItem(item.Id) || bank.GetItem(item.Id) == nil {
		t.Fatal("another player withdrew the deposited item")
	}
	if !g.StartBankingFor(player, second) {
		t.Fatal("second banker unavailable")
	}
	g.HandleBankTransfer("player", second, false, item.Id, 1)
	if !inventory.HasItem(item.Id) || bank.GetItem(item.Id) != nil {
		t.Fatal("withdrawal at second banker did not move the item back to inventory")
	}
	before := inventory.Serialize()
	g.HandleBankTransfer("player", second, false, item.Id, 1)
	if !util.JsonEqual(before, inventory.Serialize()) {
		t.Fatal("repeat withdrawal duplicated item")
	}
}

func TestBankPersistsWithoutSessionAndMigratesOldPlayers(t *testing.T) {
	g := snapshotGame(t)
	player := model.NewEntityId()
	g.HandleRegister("player", player, "Player")
	inventory := g.componentManager.GetEntityComponent(component.ComponentIdInventory, player).(*component.CInventory)
	bank := g.componentManager.GetEntityComponent(component.ComponentIdBank, player).(*component.CBank)
	item := inventory.GetAllItems()[0]
	item.Properties = &model.ItemProperties{CustomName: "Saved heirloom"}
	bank.Transfer(inventory, true, item.Id, 1)
	g.componentManager.SetEntityComponent(player, &component.CBanking{TargetEntityId: model.NewEntityId()})
	g.HandleLeave("player")
	saved := savedBytes(t, g)
	restored := snapshotGame(t)
	if err := restored.RestoreSnapshot(saved); err != nil {
		t.Fatal(err)
	}
	restored.HandleRegister("returning", player, "Player")
	got := restored.componentManager.GetEntityComponent(component.ComponentIdBank, player).(*component.CBank)
	if len(got.GetAllItems()) != 1 || !util.JsonEqual(component.SerializeItem(item), component.SerializeItem(got.GetAllItems()[0])) {
		t.Fatal("saved bank changed")
	}
	if restored.componentManager.GetEntityComponent(component.ComponentIdBanking, player) != nil {
		t.Fatal("bank session restored")
	}

	// Duplicate the banked item in an otherwise valid inventory grid.
	backpack := restored.componentManager.GetEntityComponent(component.ComponentIdInventory, player).(*component.CInventory)
	if !backpack.AddItem(item.Clone()) {
		t.Fatal("could not add duplicate item to inventory")
	}
	duplicated := savedBytes(t, restored)
	if err := snapshotGame(t).RestoreSnapshot(duplicated); err == nil || !strings.Contains(err.Error(), "saved item has multiple owners") {
		t.Fatalf("restore error = %v, want multiple owners", err)
	}

	var snapshot gameSnapshot
	if err := json.Unmarshal(saved, &snapshot); err != nil {
		t.Fatal(err)
	}
	delete(snapshot.Players[player.String()], "bank")
	legacy, _ := json.Marshal(snapshot)
	restored = snapshotGame(t)
	if err := restored.RestoreSnapshot(legacy); err != nil {
		t.Fatal(err)
	}
	restored.HandleRegister("legacy", player, "Player")
	if got := restored.componentManager.GetEntityComponent(component.ComponentIdBank, player); got == nil || len(got.(*component.CBank).GetAllItems()) != 0 {
		t.Fatal("old player did not get empty bank")
	}
}

func TestWillowbrookBankCanBeReachedFromSpawn(t *testing.T) {
	g := snapshotGame(t)
	bankers := g.componentManager.GetComponent(component.ComponentIdBanker)
	if len(bankers) != 1 {
		t.Fatalf("expected one banker, got %d", len(bankers))
	}
	var banker model.EntityId
	for id := range bankers {
		banker = id
	}
	spawn := g.world.GetPlayerSpawn()
	spawnChunk, _ := g.world.GlobalToChunk(spawn.X, spawn.Y)
	position := g.componentManager.GetEntityComponent(component.ComponentIdPosition, banker).(*component.CPosition).GetPosition()
	bankChunk, _ := g.world.GlobalToChunk(position.X, position.Y)
	if bankChunk.X != spawnChunk.X || bankChunk.Y != spawnChunk.Y-1 {
		t.Fatalf("banker is in chunk %v, expected directly north of spawn chunk %v", bankChunk, spawnChunk)
	}
	player := model.NewEntityId()
	g.HandleRegister("bank-visitor", player, "Bank Visitor")
	g.HandleInteract("bank-visitor", banker, component.InteractionOptionBank)
	// Exercise actual pathing, doors, scenery collision, and chunk streaming.
	for range 100 {
		g.update()
		if active := g.componentManager.GetEntityComponent(component.ComponentIdBanking, player); active != nil {
			if active.(*component.CBanking).TargetEntityId != banker {
				t.Fatal("opened the wrong bank")
			}
			return
		}
	}
	t.Fatal("player could not walk from spawn through the bank entrance and reach the banker")
}

func TestOpenBankSyncTracksTransfersAndFreshStreams(t *testing.T) {
	g, player, target, inventory := newBankTestGame(t)
	g.RetainOfflinePlayers()
	g.HandleConnect("observer")
	g.HandleRegister("other", model.NewEntityId(), "Other")
	bank := g.componentManager.GetEntityComponent(component.ComponentIdBank, player).(*component.CBank)
	gold := inventory.FindByDefinition("gold")
	if !bank.Transfer(inventory, true, gold.Id, 5) {
		t.Fatal("initial deposit failed")
	}
	sent := map[string][]message.Message{}
	g.RegisterSender(func(client string, msg message.Message) { sent[client] = append(sent[client], msg) })
	syncBank := func(client string) map[string]any {
		t.Helper()
		sent = map[string][]message.Message{}
		g.update()
		for _, other := range []string{"other", "observer"} {
			if len(bankDeltas(t, sent[other])) != 0 {
				t.Fatalf("private state leaked to %s", other)
			}
		}
		return bankDeltas(t, sent[client])
	}
	checkGold := func(deltas map[string]any, quantity int) {
		t.Helper()
		data, ok := deltas["bank"].(map[string]any)
		if !ok {
			t.Fatalf("missing bank snapshot: %v", deltas)
		}
		items := data["items"].([]any)
		if len(items) != 1 || items[0].(map[string]any)["quantity"] != float64(quantity) {
			t.Fatalf("unexpected bank contents: %v", items)
		}
	}
	if !g.StartBankingFor(player, target) {
		t.Fatal("cannot open bank")
	}
	checkGold(syncBank("player"), 5)
	// Re-encode the queued message after the next transfer to check isolation.
	queued := sent["player"]
	if len(syncBank("player")) != 0 {
		t.Fatal("idle tick repeated bank")
	}
	stored := bank.GetAllItems()[0]
	if bank.Transfer(inventory, false, stored.Id, 6) || len(syncBank("player")) != 0 {
		t.Fatal("failed withdrawal changed bank")
	}
	if !bank.Transfer(inventory, false, stored.Id, 1) {
		t.Fatal("withdrawal failed")
	}
	checkGold(syncBank("player"), 4)
	checkGold(bankDeltas(t, queued), 5)
	g.HandleBankClose("player", target)
	if data, ok := syncBank("player")["bank"]; !ok || data != nil {
		t.Fatal("close omitted bank tombstone")
	}
	if !g.StartBankingFor(player, target) {
		t.Fatal("cannot reopen bank")
	}
	checkGold(syncBank("player"), 4)
	if !g.HandleLeave("player") {
		t.Fatal("disconnect failed")
	}
	g.HandleConnect("returning")
	g.HandleRegister("returning", player, "Player")
	if len(bankDeltas(t, sent["returning"])) != 0 {
		t.Fatal("fresh stream received bank outside session")
	}
	if !g.StartBankingFor(player, target) {
		t.Fatal("cannot open bank after reconnect")
	}
	checkGold(syncBank("returning"), 4)
}
