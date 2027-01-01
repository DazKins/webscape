package game

import (
	"encoding/json"
	"testing"
	"testing/fstest"
	"webscape/server/game/component"
	"webscape/server/game/model"
	"webscape/server/game/world"
	"webscape/server/message"
)

func TestConversationInteractionRoutesOptionsAndEnds(t *testing.T) {
	game, sent, targetEntityId, playerEntityId := setupConversationTestGame(t)

	game.HandleInteract("client-1", targetEntityId, component.InteractionOptionTalk)
	game.update()

	active := game.componentManager.GetEntityComponent(component.ComponentIdActiveConversation, playerEntityId)
	if active == nil {
		t.Fatal("player does not have active conversation after talk")
	}
	assertConversationMessage(t, *sent, "greeting", targetEntityId.String(), "start", false)

	sentCount := len(*sent)
	game.HandleConversationOption("client-1", "greeting", "start", "missing")
	if len(*sent) != sentCount {
		t.Fatalf("stale option sent %d new messages, want 0", len(*sent)-sentCount)
	}
	activeConversation := game.componentManager.GetEntityComponent(
		component.ComponentIdActiveConversation,
		playerEntityId,
	).(*component.CActiveConversation)
	if activeConversation.GetCurrentNodeId() != "start" {
		t.Fatalf("current node = %q, want start", activeConversation.GetCurrentNodeId())
	}

	game.HandleConversationOption("client-1", "greeting", "start", "bye")
	assertConversationMessage(t, *sent, "greeting", targetEntityId.String(), "end", true)
	if active := game.componentManager.GetEntityComponent(component.ComponentIdActiveConversation, playerEntityId); active != nil {
		t.Fatal("active conversation was not removed on end node")
	}
}

func TestMoveCancelsActiveConversation(t *testing.T) {
	game, sent, targetEntityId, playerEntityId := setupConversationTestGame(t)

	game.HandleInteract("client-1", targetEntityId, component.InteractionOptionTalk)
	game.update()

	if active := game.componentManager.GetEntityComponent(component.ComponentIdActiveConversation, playerEntityId); active == nil {
		t.Fatal("player does not have active conversation after talk")
	}

	game.HandleMove("client-1", 0, 0)
	if active := game.componentManager.GetEntityComponent(component.ComponentIdActiveConversation, playerEntityId); active != nil {
		t.Fatal("active conversation was not removed after move")
	}

	sentCount := len(*sent)
	game.HandleConversationOption("client-1", "greeting", "start", "bye")
	if len(*sent) != sentCount {
		t.Fatalf("cancelled conversation sent %d new messages, want 0", len(*sent)-sentCount)
	}
}

func TestConversationStartBranchesUseFirstMatchAndFallback(t *testing.T) {
	game, _, _, player := setupConversationTestGame(t)
	conversation := &world.Conversation{
		StartNodeId: "default",
		StartBranches: []world.ConversationStartBranch{
			{QuestId: "errand", Status: "active", StepId: "return", NodeId: "ready"},
			{QuestId: "errand", Status: "active", NodeId: "working"},
			{QuestId: "errand", Status: "completed", NodeId: "done"},
		},
	}
	assertStart := func(want string) {
		t.Helper()
		if got := game.conversationStartNode(player, conversation); got != want {
			t.Fatalf("start node = %q, want %q", got, want)
		}
	}
	assertStart("default")
	log := game.componentManager.GetEntityComponent(component.ComponentIdQuestLog, player).(*component.CQuestLog)
	log.StartQuest("errand", "collect")
	assertStart("working")
	log.SetProgress("errand", 1, "return", 0)
	assertStart("ready")
	log.CompleteQuest("errand")
	assertStart("done")
	game.componentManager.RemoveComponent(component.ComponentIdQuestLog, player)
	assertStart("default")
}

func setupConversationTestGame(t *testing.T) (*Game, *[]message.Message, model.EntityId, model.EntityId) {
	t.Helper()

	testWorld, err := world.LoadFromGameFS(fstest.MapFS{
		"game.json": {
			Data: []byte(`{
				"formatVersion": 2,
				"id": "test_game",
				"world": { "chunkSize": { "x": 2, "y": 1 } },
				"files": {
					"chunks": ["chunks/test.json"],
					"conversations": ["conversations/greeting.json"],
					"quests": []
				}
			}`),
		},
		"chunks/test.json": {
			Data: []byte(`{
				"formatVersion": 2,
				"id": "test",
				"coordinate": { "x": 0, "y": 0 },
				"terrain": ["grass", "road"],
				"heights": [0, 0],
				"blockers": [false, false],
				"entities": [
					{
						"id": "player_spawn",
						"components": {
							"position": { "x": 0, "y": 0 },
							"playerSpawn": {}
						}
					},
					{
						"id": "greeter",
						"components": {
							"position": { "x": 1, "y": 0 },
							"conversation": { "conversationId": "greeting" }
						}
					}
				]
			}`),
		},
		"conversations/greeting.json": {
			Data: []byte(`{
				"formatVersion": 1,
				"id": "greeting_doc",
				"conversations": [
					{
						"id": "greeting",
						"startNodeId": "start",
						"nodes": [
							{
								"id": "start",
								"messages": [{ "text": "Hello." }],
								"options": [{ "id": "bye", "text": "Bye.", "nextNodeId": "end" }]
							},
							{
								"id": "end",
								"messages": [{ "text": "Goodbye." }],
								"endConversation": true
							}
						]
					}
				]
			}`),
		},
	})
	if err != nil {
		t.Fatalf("LoadFromGameFS returned error: %v", err)
	}

	game := NewGameWithWorld(testWorld)
	game.RegisterBroadcaster(func(message.Message) {})
	sent := []message.Message{}
	game.RegisterSender(func(clientID string, msg message.Message) {
		if clientID == "client-1" {
			sent = append(sent, msg)
		}
	})

	targetEntityId, ok := firstEntityWithComponent(game, component.ComponentIdConversation)
	if !ok {
		t.Fatal("no NPC entity has CConversation")
	}

	playerEntityId := model.NewEntityId()
	game.HandleRegister("client-1", playerEntityId, "player")
	sent = nil

	return game, &sent, targetEntityId, playerEntityId
}

func firstEntityWithComponent(game *Game, componentId component.ComponentId) (model.EntityId, bool) {
	for entityId := range game.componentManager.GetComponent(componentId) {
		return entityId, true
	}
	return model.EntityId{}, false
}

func assertConversationMessage(
	t *testing.T,
	messages []message.Message,
	conversationId string,
	targetEntityId string,
	nodeId string,
	endConversation bool,
) {
	t.Helper()

	if len(messages) == 0 {
		t.Fatal("no messages were sent")
	}

	var payload struct {
		Metadata struct {
			Type string `json:"type"`
		} `json:"metadata"`
		Data struct {
			ConversationId  string `json:"conversationId"`
			TargetEntityId  string `json:"targetEntityId"`
			NodeId          string `json:"nodeId"`
			EndConversation bool   `json:"endConversation"`
		} `json:"data"`
	}
	found := false
	for index := len(messages) - 1; index >= 0; index-- {
		if err := json.Unmarshal([]byte(messages[index].Marshal()), &payload); err != nil {
			continue
		}
		if payload.Metadata.Type == "conversation" {
			found = true
			break
		}
	}
	if !found {
		t.Fatal("no conversation message was sent")
	}
	if payload.Data.ConversationId != conversationId ||
		payload.Data.TargetEntityId != targetEntityId ||
		payload.Data.NodeId != nodeId ||
		payload.Data.EndConversation != endConversation {
		t.Fatalf(
			"conversation message = (%q, %q, %q, %v), want (%q, %q, %q, %v)",
			payload.Data.ConversationId,
			payload.Data.TargetEntityId,
			payload.Data.NodeId,
			payload.Data.EndConversation,
			conversationId,
			targetEntityId,
			nodeId,
			endConversation,
		)
	}
}
