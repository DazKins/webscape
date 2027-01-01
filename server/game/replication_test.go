package game

import (
	"encoding/json"
	"strings"
	"testing"
	"webscape/server/game/component"
	"webscape/server/game/model"
	"webscape/server/message"
	"webscape/server/util"
)

type serializedGameUpdate struct {
	Data struct {
		ServerTick uint64 `json:"serverTick"`
		Entities   []struct {
			EntityId    string          `json:"entityId"`
			ComponentId string          `json:"componentId"`
			Data        json.RawMessage `json:"data"`
		} `json:"entities"`
	} `json:"data"`
}

func decodeGameUpdate(t *testing.T, msg message.Message) serializedGameUpdate {
	t.Helper()
	var payload serializedGameUpdate
	if err := json.Unmarshal(msg.MarshalBytes(), &payload); err != nil {
		t.Fatalf("unmarshal gameUpdate: %v", err)
	}
	return payload
}

type countedRenderable struct {
	calls int
}

func (*countedRenderable) GetId() component.ComponentId { return component.ComponentIdRenderable }
func (c *countedRenderable) Serialize() util.Json {
	c.calls++
	return util.JObject{"type": util.JString("rock")}
}

func TestReplicationSerializesOnceAcrossOverlappingViews(t *testing.T) {
	g := NewGameWithWorldAndChunkRadius(loadInterestWorld(t), 1)
	g.RegisterSender(func(string, message.Message) {})
	player := model.NewEntityId()
	g.HandleRegister("one", player, "One")
	g.HandleRegister("two", model.NewEntityId(), "Two")
	g.HandleConnect("observer")
	movePlayerForTest(g, player, 2, 0) // different center, still sees the spawn
	near := authoredRuntimeID(t, g, "near")
	value := &countedRenderable{}
	g.componentManager.SetEntityComponent(near, value)
	for i := 1; i <= 2; i++ {
		g.syncClients()
		if value.calls != i {
			t.Fatalf("after %d passes got %d serializations", i, value.calls)
		}
	}
}

func TestReplicationDetachesInPlaceChangesAndDiffsAgainstEachHistory(t *testing.T) {
	g, _, _ := newDropTestGame(t)
	g.HandleRegister("other", model.NewEntityId(), "Other")
	g.syncClients()
	near := authoredRuntimeID(t, g, "near")
	sent := map[string][]message.Message{}
	g.RegisterSender(func(id string, msg message.Message) { sent[id] = append(sent[id], msg) })

	leaf := util.JObject{"label": util.JString("original")}
	g.componentManager.SetEntityComponent(near, component.NewCMetadata(util.JObject{"details": util.JArray{leaf}}))
	g.syncClients()
	leaf["label"] = util.JString("mutated")
	for _, id := range []string{"player", "other"} {
		if !strings.Contains(sent[id][0].Marshal(), "original") {
			t.Fatalf("%s's retained message changed with the ECS", id)
		}
	}
	clear(sent)
	g.syncClient("player")
	if !strings.Contains(sent["player"][0].Marshal(), "mutated") {
		t.Fatal("same-tick nested metadata mutation was missed")
	}
	clear(sent)
	g.syncClients()
	assertEmptyTickUpdate(t, sent["player"], g.currentTick)
	if !strings.Contains(sent["other"][0].Marshal(), "mutated") {
		t.Fatal("peer reused the already-synchronized client's delta")
	}

	clear(sent)
	g.componentManager.SetEntityComponent(near, component.NewCMetadata(util.JObject{"name": util.JString("replaced")}))
	g.syncClients()
	left := g.clients["player"].baseline[component.ComponentIdMetadata][near].(util.JObject)
	right := g.clients["other"].baseline[component.ComponentIdMetadata][near].(util.JObject)
	left["name"] = util.JString("local edit")
	if right["name"] != util.JString("replaced") || !strings.Contains(sent["other"][0].Marshal(), "replaced") {
		t.Fatal("replacement missing or mutable data shared across peers")
	}
}

func TestReplicationPrivateStateAndDropsAcrossSplitAndReentry(t *testing.T) {
	g, owner, inventory := newDropTestGame(t)
	other := model.NewEntityId()
	g.HandleRegister("other", other, "Other")
	g.HandleConnect("observer")
	g.syncClients()
	sent := map[string][]message.Message{}
	g.RegisterSender(func(id string, msg message.Message) { sent[id] = append(sent[id], msg) })

	g.HandleDrop("player", inventory.GetAllItems()[0].Id)
	drop, ok := firstEntityWithComponent(g, component.ComponentIdDroppedItem)
	if !ok {
		t.Fatal("expected drop")
	}
	g.componentManager.SetEntityComponent(owner, &component.CBanking{TargetEntityId: drop})
	g.componentManager.SetEntityComponent(other, &component.CTrading{TargetEntityId: drop})
	g.syncClients()
	for _, id := range []string{"player", "other", "observer"} {
		ids, interactions := streamedComponentIDs(t, sent[id])
		if ids["bank"] != (id == "player") || ids["banking"] != (id == "player") || ids["trading"] != (id == "other") {
			t.Fatalf("%s received wrong private components: %v", id, ids)
		}
		if id == "observer" && (interactions != 0 || ids["inventory"]) {
			t.Fatal("observer received gameplay interactions or inventory")
		}
		if !baselineKnows(g.clients[id], drop) || gameUpdateIncludesInteraction(sent[id], drop.String(), "loot") != (id != "observer") {
			t.Fatalf("incorrect drop visibility for %s", id)
		}
	}
	clear(sent)
	want := knownComponentCount(g.clients["other"], drop)
	movePlayerForTest(g, other, 4, 0)
	g.componentManager.RemoveComponent(component.ComponentIdBanking, owner)
	g.syncClients()
	if tombstoneCount(t, sent["other"], drop.String()) != want || tombstoneCount(t, sent["player"], drop.String()) != 0 {
		t.Fatal("leaving interest affected the wrong drop baseline")
	}
	if len(bankDeltas(t, sent["player"])) != 2 || len(bankDeltas(t, sent["other"])) != 0 {
		t.Fatal("private tombstones missing or disclosed to peer")
	}
	clear(sent)
	movePlayerForTest(g, other, 0, 0)
	g.syncClients()
	if len(gameUpdateEntityComponents(sent["other"])[drop.String()]) != want || len(gameUpdateEntityComponents(sent["player"])[drop.String()]) != 0 {
		t.Fatal("re-entry must restore the drop only for the returning client")
	}

	g.HandleLeave("other")
	g.HandleRegister("other", other, "Returning")
	if !baselineKnows(g.clients["other"], drop) || g.clients["other"].baseline[component.ComponentIdTrading][other] != nil {
		t.Fatal("reconnect failed to reconstruct fresh state")
	}
	clear(sent)
	g.LootEntityFor(owner, drop)
	g.syncClients()
	for id := range g.clients {
		if tombstoneCount(t, sent[id], drop.String()) != want {
			t.Fatalf("incomplete drop deletion for %s", id)
		}
	}
	clear(sent)
	g.syncClients()
	for id := range g.clients {
		assertEmptyTickUpdate(t, sent[id], g.currentTick)
	}
}

func TestReplicationSelfVisibilityOutsideLoadedChunks(t *testing.T) {
	g, player, _ := newDropTestGame(t)
	other := model.NewEntityId()
	g.HandleRegister("other", other, "Other")
	g.syncClients()

	// Both have the same empty chunk set, but different mandatory self state.
	for _, id := range []model.EntityId{player, other} {
		movePlayerForTest(g, id, 100, 100)
	}
	g.syncClients()
	for client, self := range map[string]model.EntityId{"player": player, "other": other} {
		positions := g.clients[client].baseline[component.ComponentIdPosition]
		if len(positions) != 1 || positions[self] == nil {
			t.Fatalf("%s should see only itself, got %v", client, positions)
		}
	}
	movePlayerForTest(g, player, 0, 0)
	movePlayerForTest(g, other, 0, 0)
	g.syncClients()
	if !baselineKnows(g.clients["player"], other) || !baselineKnows(g.clients["other"], player) {
		t.Fatal("distinct histories were merged before restoring peer state")
	}
}
