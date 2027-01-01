package server

import (
	"encoding/json"
	"testing"
	"time"
	"webscape/server/auth"
	"webscape/server/game/component"
	"webscape/server/game/model"
	"webscape/server/game/world"
	"webscape/server/message"
	"webscape/server/util"
)

func TestWebSocketSendJSON(t *testing.T) {
	c := &client{send: make(chan []byte, 2), session: &auth.Session{Expires: time.Now().Add(time.Hour)}}
	ws := &wsServer{clients: map[string]*client{"player": c}, broadcast: make(chan []byte, 2)}
	messages := []message.Message{
		message.NewGameUpdateMessage(42, nil, nil, nil, 0),
		message.NewGameUpdateMessage(43, nil, nil, nil, 0),
	}
	messages[1].StreamID = "stream<&>"
	for _, msg := range messages {
		ws.SendToClient("player", msg)
		ws.Broadcast(msg)
	}
	if len(c.send) != len(messages) || len(ws.broadcast) != len(messages) {
		t.Fatal("expected both messages in each queue")
	}
	for _, msg := range messages {
		want, err := json.Marshal(msg.ToDto())
		if err != nil {
			t.Fatal(err)
		}
		for path, got := range map[string]string{
			"Marshal":      msg.Marshal(),
			"SendToClient": string(<-c.send),
			"Broadcast":    string(<-ws.broadcast),
		} {
			if got != string(want) {
				t.Errorf("%s = %s, want %s", path, got, want)
			}
			var wire map[string]any
			if err := json.Unmarshal([]byte(got), &wire); err != nil {
				t.Fatalf("%s: %v", path, err)
			}
			if id, present := wire["streamId"]; present != (msg.StreamID != "") || (present && id != msg.StreamID) {
				t.Errorf("%s: streamId = %v (present=%t) for stream %q", path, id, present, msg.StreamID)
			}
		}
	}
}

func BenchmarkWebSocketSendToClient(b *testing.B) {
	w, err := world.LoadFromGameFolder("../game-project")
	if err != nil {
		b.Fatal(err)
	}
	spawn := w.GetPlayerSpawn()
	coord, _ := w.GlobalToChunk(spawn.X, spawn.Y)
	chunk, ok := w.GetChunk(coord)
	if !ok {
		b.Fatal("missing spawn chunk")
	}
	delta := map[component.ComponentId]map[model.EntityId]util.Json{
		component.ComponentIdPosition: {model.NewEntityId(): component.NewCPosition(spawn).Serialize()},
	}
	for _, tc := range []struct {
		name string
		msg  message.Message
	}{
		{"idle", message.NewGameUpdateMessage(12345, nil, nil, nil, 0)},
		{"position", message.NewGameUpdateMessage(12345, delta, nil, nil, 0)},
		{"chunk", message.NewChunkUpdateMessage([]world.Chunk{*chunk}, nil)},
	} {
		b.Run(tc.name, func(b *testing.B) {
			c := &client{send: make(chan []byte, 256), session: &auth.Session{Expires: time.Now().Add(time.Hour)}}
			ws := &wsServer{clients: map[string]*client{"player": c}}
			tc.msg.StreamID = model.NewEntityId().String()
			b.ReportAllocs()
			for b.Loop() {
				ws.SendToClient("player", tc.msg)
				<-c.send
			}
			b.ReportMetric(float64(len(tc.msg.Marshal())), "wire-B/op")
		})
	}
}
