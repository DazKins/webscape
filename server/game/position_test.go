package game

import (
	"testing"
	"webscape/server/game/component"
	"webscape/server/game/model"
	"webscape/server/game/world"
	"webscape/server/math"
	"webscape/server/util"
)

func caveDoor(open bool) world.WorldEntity {
	return world.WorldEntity{Id: "door", Components: map[string]any{
		"position": map[string]int{"x": 2, "y": 2},
		"metadata": map[string]any{"blocksMovement": true, "width": 2, "height": 2},
		"openable": map[string]bool{"isOpen": open},
	}}
}

func TestSafePositionUsesDestinationDoorState(t *testing.T) {
	g := instanceFixture(t, caveDoor(false))
	first, second := g.getInstance("cave", true), g.getInstance("cave", true)
	at := math.Vec2{X: 3, Y: 3}
	// The upper left tile of the first search ring is also inside the door.
	want := math.Vec2{X: 4, Y: 2}
	first.componentManager.SetEntityComponent(first.authoredIDs["door"], component.NewCOpenable(true))
	if got := first.safePosition(at); got != at {
		t.Fatalf("open door sent player to %v, want %v", got, at)
	}
	if got := second.safePosition(at); got != want {
		t.Fatalf("closed door sent player to %v, want %v", got, want)
	}
}

func TestSafePositionSearchLimit(t *testing.T) {
	g := NewGameWithWorld(world.NewWorld(20, 20))
	at := math.Vec2{X: 10, Y: 10}
	var lastBlocker model.EntityId
	for y := 2; y <= 18; y++ {
		for x := 2; x <= 18; x++ {
			lastBlocker = g.componentManager.CreateNewEntity(
				component.NewCPosition(math.Vec2{X: x, Y: y}),
				component.NewCMetadata(util.JObject{"blocksMovement": util.JBool(true)}),
			)
		}
	}
	if got := g.safePosition(at); got != g.world.GetPlayerSpawn() {
		t.Fatalf("fully blocked search returned %v, want spawn", got)
	}
	last := math.Vec2{X: 18, Y: 18}
	g.componentManager.RemoveEntity(lastBlocker)
	if got := g.safePosition(at); got != last {
		t.Fatalf("search returned %v, want last tile %v", got, last)
	}
}

func TestRestoreUsesSavedMapBlockers(t *testing.T) {
	at := math.Vec2{X: 3, Y: 3}
	source := instanceFixture(t)
	cave := admitInstancePlayer(source, "inside")
	root := admitInstancePlayer(source, "outside")
	source.componentManager.SetEntityComponents(cave, &component.CMapLocation{MapID: "cave"}, component.NewCPosition(at))
	source.componentManager.SetEntityComponent(root, component.NewCPosition(at))
	data := savedBytes(t, source)

	for _, open := range []bool{true, false} {
		restored := instanceFixture(t, caveDoor(open))
		// Only the overworld has a live blocker. The cave is loaded on first login.
		restored.componentManager.CreateNewEntity(component.NewCPosition(at), component.NewCMetadata(util.JObject{"blocksMovement": util.JBool(true)}))
		if err := restored.RestoreSnapshot(data); err != nil {
			t.Fatal(err)
		}
		restored.HandleRegister("outside", root, "outside")
		if got := restored.componentManager.GetEntityComponent(component.ComponentIdPosition, root).(*component.CPosition).GetPosition(); got != restored.world.GetPlayerSpawn() {
			t.Fatalf("overworld live blocker ignored at %v", got)
		}
		restored.HandleRegister("inside", cave, "inside")
		inside := restored.clientInstance("inside")
		want := restored.world.Maps["cave"].GetPlayerSpawn()
		if open {
			want = at
		}
		got := inside.componentManager.GetEntityComponent(component.ComponentIdPosition, cave).(*component.CPosition).GetPosition()
		if inside.world.MapID != "cave" || got != want {
			t.Fatalf("door open=%t: restored to %s %v, want cave %v", open, inside.world.MapID, got, want)
		}
	}
}
