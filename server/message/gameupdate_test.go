package message

import (
	"encoding/json"
	"testing"
	"webscape/server/game/component"
	"webscape/server/game/model"
	"webscape/server/util"
)

func TestGameUpdateInteractionListsOnChangesAndRemovals(t *testing.T) {
	id := model.NewEntityId()
	updated := map[component.ComponentId]map[model.EntityId]util.Json{
		component.ComponentIdMetadata: {id: util.JObject{}},
	}
	removed := map[component.ComponentId][]model.EntityId{component.ComponentIdRenderable: {id}}

	for _, test := range []struct {
		name    string
		options []component.InteractionOption
		want    string
	}{
		{"empty", nil, ""},
		{"ordered", []component.InteractionOption{component.InteractionOptionTrade, component.InteractionOptionTalk}, `["trade","talk"]`},
	} {
		t.Run(test.name, func(t *testing.T) {
			msg := NewGameUpdateMessage(42, updated, removed, map[model.EntityId][]component.InteractionOption{id: test.options}, 7)
			var payload struct {
				Data struct {
					Entities []struct {
						ComponentID  string          `json:"componentId"`
						Data         json.RawMessage `json:"data"`
						Interactions json.RawMessage `json:"availableInteractions"`
					} `json:"entities"`
				} `json:"data"`
			}
			if err := json.Unmarshal([]byte(msg.Marshal()), &payload); err != nil {
				t.Fatal(err)
			}
			wantData := map[string]string{"metadata": "{}", "renderable": "null"}
			for _, row := range payload.Data.Entities {
				if want, ok := wantData[row.ComponentID]; !ok || string(row.Data) != want {
					t.Fatalf("unexpected %s update: %s", row.ComponentID, row.Data)
				}
				delete(wantData, row.ComponentID)
				if string(row.Interactions) != test.want {
					t.Fatalf("%s interactions = %q, want %q", row.ComponentID, row.Interactions, test.want)
				}
			}
			if len(wantData) != 0 {
				t.Fatalf("missing updates: %v", wantData)
			}
		})
	}
}
