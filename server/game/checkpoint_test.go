package game

import (
	"bytes"
	"reflect"
	"testing"
	"time"
	"webscape/server/game/component"
	"webscape/server/game/model"
	"webscape/server/math"
	"webscape/server/snapshot"
)

func checkCapture(t *testing.T, g *Game, previous *snapshot.Cursor, want ...model.EntityId) *snapshot.Cursor {
	t.Helper()
	state, cursor, err := g.Checkpoint(previous)
	if err != nil {
		t.Fatal(err)
	}
	full, err := snapshot.Decode(savedBytes(t, g))
	if err != nil {
		t.Fatal(err)
	}
	if cursor == nil || len(state.Players) != len(want) {
		t.Fatalf("captured %d players, want %d", len(state.Players), len(want))
	}
	for _, id := range want {
		got := state.Players[id.String()]
		if got == nil || !reflect.DeepEqual(got, full.Players[id.String()]) {
			t.Fatalf("capture disagrees with full snapshot for %s", id.String())
		}
	}
	return cursor
}

func TestCheckpointTracksOfflineChangesAcrossCaptures(t *testing.T) {
	g := instanceFixture(t)
	a, b := admitInstancePlayer(g, "a"), admitInstancePlayer(g, "b")
	g.HandleRegisterGuest("guest", model.NewEntityId(), "Guest")
	g.HandleLeave("a")
	g.HandleLeave("b")
	committed := checkCapture(t, g, nil, a, b)
	committed = checkCapture(t, g, committed)
	g.HandleRegister("a", a, "a")
	inFlight := checkCapture(t, g, committed, a)
	// A disconnect during database I/O must still appear in the next capture.
	g.componentManager.GetEntityComponent(component.ComponentIdHealth, a).(*component.CHealth).SetCurrentHealth(42)
	g.HandleLeave("a")
	g.HandleLeave("guest")
	pending := checkCapture(t, g, inFlight, a)
	// An older cursor simulates a failed commit. No dirty record can be lost.
	retry := checkCapture(t, g, inFlight, a, b)
	checkCapture(t, g, retry)
	// A different store cannot skip the offline accounts.
	checkCapture(t, g, pending, a, b)
	data := savedBytes(t, g)
	cursor := checkCapture(t, g, nil, a, b)
	if err := g.RestoreSnapshot(data); err != nil {
		t.Fatal(err)
	}
	checkCapture(t, g, cursor, a, b)
}

func TestCheckpointTracksOfflineInstanceExpiry(t *testing.T) {
	g := instanceFixture(t)
	now := time.Now()
	g.now = func() time.Time { return now }
	id := admitInstancePlayer(g, "a")
	private := enterInstance(t, g, "a", id, "enter")
	// An invalid return tile forces expiry to choose a different safe tile.
	private.returns[id] = returnLocation{MapID: "overworld", Position: math.Vec2{X: -1, Y: -1}}
	g.HandleLeave("a")
	cursor := checkCapture(t, g, nil, id)
	cursor = checkCapture(t, g, cursor)
	before := savedBytes(t, g)
	now = now.Add(g.reconnectGrace)
	g.update()
	if len(g.instances) != 0 || bytes.Equal(before, savedBytes(t, g)) {
		t.Fatal("expiry did not relocate the offline player")
	}
	cursor = checkCapture(t, g, cursor, id)
	checkCapture(t, g, cursor)
}
