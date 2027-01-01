package component

import (
	"slices"
	"testing"

	"webscape/server/util"
)

func TestQuestLogSerializeStableAcrossTicks(t *testing.T) {
	log := NewCQuestLog()
	log.SetProgress("river", 2, "fish", 3)
	log.StartQuest("mine", "dig")
	log.StartQuest("farm", "plant")
	log.CompleteQuest("tower")
	log.CompleteQuest("bridge")

	questIDs := func(entries util.Json) []string {
		var ids []string
		for _, entry := range entries.(util.JArray) {
			ids = append(ids, string(entry.(util.JObject)["questId"].(util.JString)))
		}
		return ids
	}
	previous := log.Serialize()
	snapshot := previous.(util.JObject)
	if got := questIDs(snapshot["active"]); !slices.Equal(got, []string{"farm", "mine", "river"}) {
		t.Fatalf("expected active quests in quest ID order, got %v", got)
	}
	if got := questIDs(snapshot["completed"]); !slices.Equal(got, []string{"tower", "bridge"}) {
		t.Fatalf("expected quests in completion order, got %v", got)
	}

	for tick := range 32 {
		current := log.Serialize()
		if !util.JsonEqual(previous, current) {
			t.Fatalf("idle tick %d changed quest log from %v to %v", tick, previous, current)
		}
		previous = current
	}
}
