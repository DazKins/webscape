package game

import (
	"encoding/json"
	"testing"
	"testing/fstest"
	"time"
	"webscape/server/game/component"
	"webscape/server/game/model"
	"webscape/server/game/world"
	"webscape/server/math"
	"webscape/server/message"

	"github.com/google/uuid"
)

func instanceFixture(t *testing.T) *Game {
	t.Helper()
	files := fstest.MapFS{}
	put := func(path string, v any) {
		data, err := json.Marshal(v)
		if err != nil {
			t.Fatal(err)
		}
		files[path] = &fstest.MapFile{Data: data}
	}
	put("game.json", map[string]any{"formatVersion": 2, "id": "test", "world": map[string]any{"chunkSize": map[string]int{"x": 8, "y": 8}}, "maps": map[string]any{"overworld": map[string]any{"chunks": []string{"outside.json"}}, "cave": map[string]any{"chunks": []string{"inside.json"}}}, "files": map[string]any{}})
	entity := func(id string, x, y int, c map[string]any) world.WorldEntity {
		c["position"] = map[string]int{"x": x, "y": y}
		return world.WorldEntity{Id: id, Components: c}
	}
	for _, path := range []string{"outside.json", "inside.json"} {
		terrain := make([]string, 64)
		for i := range terrain {
			terrain[i] = "stone"
		}
		entities := []world.WorldEntity{entity("spawn", 1, 1, map[string]any{"playerSpawn": map[string]any{}}), entity("arrival", 1, 1, map[string]any{"arrival": map[string]any{}})}
		if path == "outside.json" {
			entities = append(entities, entity("enter", 2, 1, map[string]any{"portal": map[string]string{"mode": "newInstance", "mapId": "cave", "arrivalId": "arrival"}}), entity("shared", 1, 2, map[string]any{"portal": map[string]string{"mode": "shared", "mapId": "cave", "arrivalId": "arrival"}}))
		} else {
			entities = append(entities, entity("return", 2, 1, map[string]any{"portal": map[string]string{"mode": "return"}}), entity("boss", 4, 4, map[string]any{"health": map[string]int{"maxHealth": 10, "currentHealth": 10}}), entity("chest", 5, 4, map[string]any{"lootable": map[string]any{"once": true, "items": []map[string]any{{"definitionId": "gold", "count": 1}}}, "requiresDefeated": map[string]string{"entityId": "boss"}}))
		}
		put(path, map[string]any{"formatVersion": 2, "id": "chunk", "coordinate": map[string]int{"x": 0, "y": 0}, "terrain": terrain, "heights": make([]int, 64), "blockers": make([]bool, 64), "walls": []any{}, "entities": entities})
	}
	w, err := world.LoadFromGameFS(files)
	if err != nil {
		t.Fatal(err)
	}
	g := NewGameWithWorld(w)
	g.RetainOfflinePlayers()
	g.RegisterSender(func(string, message.Message) {})
	return g
}
func admitInstancePlayer(g *Game, client string) model.EntityId {
	id := model.EntityId(uuid.New())
	g.HandleRegister(client, id, client)
	return id
}
func enterInstance(t *testing.T, g *Game, client string, id model.EntityId, portal string) *Game {
	t.Helper()
	source := g.clientInstance(client)
	g.HandleInteract(client, source.authoredIDs[portal], component.InteractionOptionTravel)
	for i := 0; i < 10 && g.clientInstance(client) == source; i++ {
		g.update()
	}
	result := g.clientInstance(client)
	if result == source {
		t.Fatal("portal did not transfer player")
	}
	return result
}
func TestInstancesIsolateStateAndStream(t *testing.T) {
	g := instanceFixture(t)
	a := admitInstancePlayer(g, "a")
	b := admitInstancePlayer(g, "b")
	first := enterInstance(t, g, "a", a, "enter")
	second := enterInstance(t, g, "b", b, "enter")
	if first == second || !first.temporary || first.componentManager.HasEntity(b) || g.componentManager.HasEntity(a) {
		t.Fatal("instances are not isolated")
	}
	boss := first.authoredIDs["boss"]
	g.HandleInteract("b", boss, component.InteractionOptionAttack)
	if second.componentManager.GetEntityComponent(component.ComponentIdInteracting, b) != nil {
		t.Fatal("cross-instance interaction accepted")
	}
	g.HandleMove("a", 7, 7, "")
	if first.componentManager.GetEntityComponent(component.ComponentIdPathing, a) != nil {
		t.Fatal("stale world movement accepted")
	}
	first.componentManager.GetEntityComponent(component.ComponentIdHealth, boss).(*component.CHealth).SetCurrentHealth(0)
	g.update()
	if !first.interactionUnlocked(first.authoredIDs["chest"]) || second.interactionUnlocked(second.authoredIDs["chest"]) {
		t.Fatal("defeat condition leaked between instances")
	}
	if first.currentTick != g.currentTick || second.currentTick != g.currentTick {
		t.Fatal("instances do not share the clock")
	}
}
func TestInstanceRetreatFreshReentryAndDeath(t *testing.T) {
	g := instanceFixture(t)
	id := admitInstancePlayer(g, "a")
	first := enterInstance(t, g, "a", id, "enter")
	inventory := first.componentManager.GetEntityComponent(component.ComponentIdInventory, id)
	enterInstance(t, g, "a", id, "return")
	if len(g.instances) != 0 || g.componentManager.GetEntityComponent(component.ComponentIdInventory, id) != inventory {
		t.Fatal("retreat did not retain inventory and destroy instance")
	}
	second := enterInstance(t, g, "a", id, "enter")
	if second.instanceID == first.instanceID || second.interactionUnlocked(second.authoredIDs["chest"]) {
		t.Fatal("reentry was not fresh")
	}
	second.componentManager.GetEntityComponent(component.ComponentIdHealth, id).(*component.CHealth).SetCurrentHealth(0)
	g.update()
	if g.clientInstance("a") != g || len(g.instances) != 0 {
		t.Fatal("death did not return and destroy")
	}
	if g.componentManager.GetEntityComponent(component.ComponentIdInventory, id) != inventory {
		t.Fatal("death lost items")
	}
	pos := g.componentManager.GetEntityComponent(component.ComponentIdPosition, id).(*component.CPosition).GetPosition()
	if pos != (math.Vec2{X: 1, Y: 1}) {
		t.Fatalf("returned to %v", pos)
	}
}
func TestInstanceReconnectExpiryAndUnpausedTick(t *testing.T) {
	g := instanceFixture(t)
	now := time.Now()
	g.now = func() time.Time { return now }
	id := admitInstancePlayer(g, "a")
	instance := enterInstance(t, g, "a", id, "enter")
	g.HandleLeave("a")
	instance.componentManager.GetEntityComponent(component.ComponentIdHealth, instance.authoredIDs["boss"]).(*component.CHealth).SetCurrentHealth(0)
	g.update()
	if !instance.interactionUnlocked(instance.authoredIDs["chest"]) {
		t.Fatal("disconnected instance stopped ticking")
	}
	g.HandleConnect("b")
	g.HandleRegister("b", id, "a")
	if g.clientInstance("b") != instance || g.clients["b"] != nil {
		t.Fatal("reconnect did not restore private instance")
	}
	g.HandleLeave("b")
	now = now.Add(g.reconnectGrace)
	g.HandleConnect("c")
	g.HandleRegister("c", id, "a")
	if len(g.instances) != 0 || g.clientInstance("c") != g {
		t.Fatal("expired instance was resurrected")
	}
}

func TestImmediateReconnectSendsOnlyFreshInstanceStream(t *testing.T) {
	g := instanceFixture(t)
	var sent []message.Message
	g.RegisterSender(func(_ string, m message.Message) { sent = append(sent, m) })
	id := admitInstancePlayer(g, "a")
	instance := enterInstance(t, g, "a", id, "enter")
	oldStream := instance.clients["a"].streamID
	g.HandleLeave("a")
	sent = nil
	g.HandleRegister("b", id, "a")
	if g.clientInstance("b") != instance || g.clients["b"] != nil {
		t.Fatal("direct registration did not resume the original instance")
	}
	token := instance.clients["b"].streamID
	if token == "" || token == oldStream {
		t.Fatal("reconnect did not rotate the instance stream")
	}
	want := []message.MessageType{message.MessageTypeRegistered, message.MessageTypeWorld, message.MessageTypeChunkUpdate, message.MessageTypeGameUpdate}
	if len(sent) != len(want) {
		t.Fatalf("got %d messages, want %d", len(sent), len(want))
	}
	for i, m := range sent {
		if m.Metadata.Type != want[i] || m.StreamID != token {
			t.Fatalf("message %d: got %s on stream %q, want %s on %q", i, m.Metadata.Type, m.StreamID, want[i], token)
		}
	}
}

func TestInstanceSnapshotsAndSharedMaps(t *testing.T) {
	g := instanceFixture(t)
	a := admitInstancePlayer(g, "a")
	b := admitInstancePlayer(g, "b")
	c := admitInstancePlayer(g, "c")
	private := enterInstance(t, g, "a", a, "enter")
	shared := enterInstance(t, g, "b", b, "shared")
	same := enterInstance(t, g, "c", c, "shared")
	if shared != same || shared.temporary {
		t.Fatal("shared portal created private instances")
	}
	livePosition := private.componentManager.GetEntityComponent(component.ComponentIdPosition, a).(*component.CPosition)
	livePosition.SetPosition(math.Vec2{X: 3, Y: 3})
	data, err := g.Snapshot()
	if err != nil {
		t.Fatal(err)
	}
	if livePosition.GetPosition() != (math.Vec2{X: 3, Y: 3}) {
		t.Fatal("snapshot mutated live position")
	}
	restored := instanceFixture(t)
	if err := restored.RestoreSnapshot(data); err != nil {
		t.Fatal(err)
	}
	restored.HandleRegister("a", a, "a")
	restored.HandleRegister("b", b, "b")
	if restored.clientInstance("a") != restored {
		t.Fatal("restored abandoned private run")
	}
	if restored.clientInstance("b") == restored || restored.clientInstance("b").world.MapID != "cave" {
		t.Fatal("lost shared map location")
	}
	g.HandleLeave("a")
	if _, err := g.Snapshot(); err != nil {
		t.Fatal(err)
	}
}
func TestInstanceRepeatCleanup(t *testing.T) {
	g := instanceFixture(t)
	id := admitInstancePlayer(g, "a")
	for i := 0; i < 20; i++ {
		enterInstance(t, g, "a", id, "enter")
		enterInstance(t, g, "a", id, "return")
		if len(g.instances) != 0 {
			t.Fatal("retained disposed instance")
		}
	}
}

func TestInstanceChestConditionCapacityAndOneClaim(t *testing.T) {
	g := instanceFixture(t)
	id := admitInstancePlayer(g, "a")
	instance := enterInstance(t, g, "a", id, "enter")
	chest := instance.authoredIDs["chest"]
	inventory := component.NewCInventory()
	instance.componentManager.SetEntityComponent(id, inventory)
	instance.LootEntityFor(id, chest)
	if inventory.GetItemCount() != 0 {
		t.Fatal("locked chest granted loot")
	}
	for i := 0; i < component.InventoryCapacity; i++ {
		inventory.AddItem(model.NewItem("ironSword"))
	}
	instance.componentManager.GetEntityComponent(component.ComponentIdHealth, instance.authoredIDs["boss"]).(*component.CHealth).SetCurrentHealth(0)
	g.update()
	instance.LootEntityFor(id, chest)
	loot := instance.componentManager.GetEntityComponent(component.ComponentIdLootable, chest).(*component.CLootable)
	if loot.IsLooted() {
		t.Fatal("full inventory consumed reward")
	}
	inventory.RemoveItem(inventory.GetAllItems()[0].Id)
	instance.LootEntityFor(id, chest)
	instance.LootEntityFor(id, chest)
	if !loot.IsLooted() {
		t.Fatal("reward not claimed after making space")
	}
	gold := 0
	for _, item := range inventory.GetAllItems() {
		if item.DefinitionID == "gold" {
			gold += item.Quantity
		}
	}
	if gold != 1 {
		t.Fatalf("got %d gold after repeated claims", gold)
	}
}

func TestInstanceTransferSnapshotOrderingAndOldEvents(t *testing.T) {
	g := instanceFixture(t)
	var sent []message.Message
	g.RegisterSender(func(_ string, m message.Message) { sent = append(sent, m) })
	id := admitInstancePlayer(g, "a")
	// Queue a source-world event; it must not be delivered after switching worlds.
	g.HandleChat("a", "before transfer")
	sent = nil
	enterInstance(t, g, "a", id, "enter")
	start := -1
	for i, m := range sent {
		if m.Metadata.Type == message.MessageTypeWorld {
			start = i
			break
		}
	}
	if start < 0 || len(sent) < start+3 {
		t.Fatal("missing full destination snapshot")
	}
	if sent[start+1].Metadata.Type != message.MessageTypeChunkUpdate || sent[start+2].Metadata.Type != message.MessageTypeGameUpdate {
		t.Fatal("incorrect destination message order")
	}
	token := sent[start].StreamID
	if token == "" {
		t.Fatal("transfer did not rotate stream")
	}
	for _, m := range sent[start:] {
		if m.StreamID != token || m.Metadata.Type == message.MessageTypeChatMessage {
			t.Fatal("old stream leaked after transfer")
		}
	}
}

func TestLockedObjectsStayInteractableAndUnlockAfterBossDeath(t *testing.T) {
	g := instanceFixture(t)
	player := admitInstancePlayer(g, "a")
	inside := enterInstance(t, g, "a", player, "enter")
	chest, boss := inside.authoredIDs["chest"], inside.authoredIDs["boss"]
	inside.componentManager.SetEntityComponent(chest, &component.CPortal{Mode: "return"})
	has := func(option component.InteractionOption) bool {
		for _, v := range inside.getInteractionOptionsForEntity(chest) {
			if v == option {
				return true
			}
		}
		return false
	}
	if !has(component.InteractionOptionLoot) || !has(component.InteractionOptionTravel) {
		t.Fatal("locked object lost its context menu")
	}
	g.HandleInteract("a", chest, component.InteractionOptionLoot)
	if inside.componentManager.GetEntityComponent(component.ComponentIdInteracting, player) != nil {
		t.Fatal("locked loot accepted")
	}
	if !inside.componentManager.GetEntityComponent(component.ComponentIdLootable, chest).(*component.CLootable).CanLoot() {
		t.Fatal("locked chest consumed")
	}
	inside.componentManager.GetEntityComponent(component.ComponentIdHealth, boss).(*component.CHealth).SetCurrentHealth(0)
	g.update()
	if !inside.interactionUnlocked(chest) {
		t.Fatal("boss defeat did not unlock object")
	}
	g.HandleInteract("a", chest, component.InteractionOptionLoot)
	for i := 0; i < 15; i++ {
		g.update()
	}
	if inside.componentManager.GetEntityComponent(component.ComponentIdLootable, chest).(*component.CLootable).CanLoot() {
		t.Fatal("unlocked chest could not be looted")
	}
	g.HandleInteract("a", chest, component.InteractionOptionTravel)
	for i := 0; i < 5; i++ {
		g.update()
	}
	if g.clientInstance("a") != g {
		t.Fatal("unlocked exit could not be used")
	}
}

func TestAuthoredSignsOfferReadAndStartConversation(t *testing.T) {
	w, err := world.LoadFromGameFolder("../../game-project")
	if err != nil {
		t.Fatal(err)
	}
	g := NewGameWithWorld(w)
	var sent []message.Message
	g.RegisterSender(func(_ string, m message.Message) { sent = append(sent, m) })
	player := admitInstancePlayer(g, "reader")
	sign := g.authoredIDs["mine_notice"]
	options := g.getInteractionOptionsForEntity(sign)
	if len(options) != 1 || options[0] != component.InteractionOptionRead {
		t.Fatalf("sign actions: %v", options)
	}
	pos := g.componentManager.GetEntityComponent(component.ComponentIdPosition, sign).(*component.CPosition).GetPosition()
	g.componentManager.GetEntityComponent(component.ComponentIdPosition, player).(*component.CPosition).SetPosition(pos.Add(math.Vec2{Y: 1}))
	g.update()
	g.HandleInteract("reader", sign, component.InteractionOptionTalk)
	if g.componentManager.GetEntityComponent(component.ComponentIdInteracting, player) != nil {
		t.Fatal("sign accepted talk")
	}
	g.HandleInteract("reader", sign, component.InteractionOptionRead)
	g.update()
	assertConversationMessage(t, sent, "mine_notice", sign.String(), "start", true)
}
