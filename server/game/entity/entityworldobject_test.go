package entity

import (
	"bytes"
	"encoding/json"
	"testing"
	"webscape/server/game/component"
	"webscape/server/game/world"
	"webscape/server/math"
	"webscape/server/util"
)

func TestCreateAuthoredEntityParsesOpenableComponent(t *testing.T) {
	components := CreateAuthoredEntity(world.WorldEntity{
		Id: "door_001",
		Components: map[string]any{
			"position": map[string]any{"x": 1, "y": 2},
			"openable": map[string]any{
				"isOpen": true,
			},
		},
	})

	openable := findOpenable(components)
	if openable == nil {
		t.Fatal("openable component was not created")
	}
	if !openable.IsOpen() {
		t.Fatal("openable isOpen = false, want true")
	}

	serialized := openable.Serialize()
	object, ok := serialized.(util.JObject)
	if !ok {
		t.Fatalf("serialized openable = %#v, want object", serialized)
	}
	if object["isOpen"] != util.JBool(true) {
		t.Fatalf("serialized isOpen = %#v, want true", object["isOpen"])
	}
}

func TestCreateAuthoredEntityPreservesRenderableOrientation(t *testing.T) {
	components := CreateAuthoredEntity(world.WorldEntity{
		Id: "door_001",
		Components: map[string]any{
			"position": map[string]any{"x": 1, "y": 2},
			"renderable": map[string]any{
				"type":        "door",
				"orientation": "east",
			},
		},
	})

	renderable := findRenderable(components)
	if renderable == nil {
		t.Fatal("renderable component was not created")
	}
	if renderable.GetOrientation() != "east" {
		t.Fatalf("orientation = %q, want east", renderable.GetOrientation())
	}

	serialized := renderable.Serialize()
	object, ok := serialized.(util.JObject)
	if !ok {
		t.Fatalf("serialized renderable = %#v, want object", serialized)
	}
	if object["orientation"] != util.JString("east") {
		t.Fatalf("serialized orientation = %#v, want east", object["orientation"])
	}
}

func TestCreateAuthoredEntityDefaultsOpenableClosed(t *testing.T) {
	components := CreateAuthoredEntity(world.WorldEntity{
		Id: "door_001",
		Components: map[string]any{
			"position": map[string]any{"x": 1, "y": 2},
			"openable": map[string]any{},
		},
	})

	openable := findOpenable(components)
	if openable == nil {
		t.Fatal("openable component was not created")
	}
	if openable.IsOpen() {
		t.Fatal("openable isOpen = true, want false")
	}
}

func TestCreateAuthoredEntityParsesRandomWalkMaxDistanceAndOrigin(t *testing.T) {
	components := CreateAuthoredEntity(world.WorldEntity{
		Id: "npc_001",
		Components: map[string]any{
			"position":   map[string]any{"x": 3, "y": 4},
			"randomwalk": map[string]any{"walkTimer": 10, "maxDistance": 6},
		},
	})

	randomWalk := findRandomWalk(components)
	if randomWalk == nil {
		t.Fatal("randomwalk component was not created")
	}
	if randomWalk.GetMaxDistance() != 6 {
		t.Fatalf("maxDistance = %d, want 6", randomWalk.GetMaxDistance())
	}
	var locomotion *component.CLocomotion
	for _, value := range components {
		if candidate, ok := value.(*component.CLocomotion); ok {
			locomotion = candidate
			break
		}
	}
	if locomotion == nil || locomotion.GetPhase() != component.LocomotionPhaseIdle {
		t.Fatalf("random-walking entity locomotion = %#v, want idle state", locomotion)
	}
	if !randomWalk.HasOrigin() {
		t.Fatal("randomwalk origin was not set")
	}
	if randomWalk.GetOrigin().X != 3 || randomWalk.GetOrigin().Y != 4 {
		t.Fatalf("origin = %#v, want {X:3 Y:4}", randomWalk.GetOrigin())
	}
}

func TestCreateAuthoredEntityParsesWoodcuttableComponent(t *testing.T) {
	components := CreateAuthoredEntity(world.WorldEntity{
		Id: "tree_001",
		Components: map[string]any{
			"position": map[string]any{"x": 1, "y": 2},
			"woodcuttable": map[string]any{
				"maxDurability": 5,
				"respawnTicks":  60,
				"yield": map[string]any{
					"definitionId": "logs", "count": 1,
				},
			},
		},
	})

	woodcuttable := findWoodcuttable(components)
	if woodcuttable == nil {
		t.Fatal("woodcuttable component was not created")
	}
	if woodcuttable.GetMaxDurability() != 5 || woodcuttable.GetCurrentDurability() != 5 {
		t.Fatalf("durability = %d/%d, want 5/5", woodcuttable.GetCurrentDurability(), woodcuttable.GetMaxDurability())
	}
	if woodcuttable.GetRespawnTicks() != 60 {
		t.Fatalf("respawnTicks = %d, want 60", woodcuttable.GetRespawnTicks())
	}
	materialYield := woodcuttable.GetYield()
	if materialYield.Name() != "Logs" || materialYield.Type() != "material" || materialYield.Count != 1 {
		t.Fatalf("yield = %#v, want one Logs material", materialYield)
	}

	serialized := woodcuttable.Serialize().(util.JObject)
	if serialized["currentDurability"] != util.JNumber(5) ||
		serialized["depleted"] != util.JBool(false) ||
		serialized["remainingRespawnTicks"] != util.JNumber(0) {
		t.Fatalf("serialized woodcuttable = %#v", serialized)
	}
}

func TestCreateAuthoredEntityParsesFishableComponent(t *testing.T) {
	components := CreateAuthoredEntity(world.WorldEntity{
		Id: "fishing_spot_001",
		Components: map[string]any{
			"position": map[string]any{"x": 1, "y": 2},
			"fishable": map[string]any{
				"catchChancePercent": 5,
				"yield": map[string]any{
					"definitionId": "rawFish", "count": 2,
				},
			},
		},
	})

	var fishable *component.CFishable
	for _, comp := range components {
		if candidate, ok := comp.(*component.CFishable); ok {
			fishable = candidate
			break
		}
	}
	if fishable == nil {
		t.Fatal("fishable component was not created")
	}
	if fishable.GetCatchChancePercent() != 5 {
		t.Fatalf("catch chance = %d, want 5", fishable.GetCatchChancePercent())
	}
	yield := fishable.GetYield()
	if yield.Name() != "Raw Fish" || yield.Type() != "fish" || yield.Count != 2 {
		t.Fatalf("yield = %#v", yield)
	}
	if _, ok := any(fishable).(component.SerializeableComponent); ok {
		t.Fatal("fishable authored configuration must not be replicated as mutable state")
	}
}

func TestCreateAuthoredHumanPreservesExplicitAppearance(t *testing.T) {
	components := CreateAuthoredEntity(world.WorldEntity{
		Id: "npc_explicit",
		Components: map[string]any{
			"renderable": map[string]any{"type": "human"},
			"appearance": map[string]any{
				"skinTone": "deep", "hairStyle": "curls", "hairColor": "black",
				"tunicColor": "rust", "trousersColor": "olive", "shoeColor": "oxblood",
			},
		},
	})
	appearance := findAppearance(components)
	if appearance == nil {
		t.Fatal("explicit human appearance was not created")
	}
	want := component.Appearance{
		SkinTone: "deep", HairStyle: "curls", HairColor: "black",
		TunicColor: "rust", TrousersColor: "olive", ShoeColor: "oxblood",
	}
	if got := appearance.GetAppearance(); got != want {
		t.Fatalf("appearance = %#v, want %#v", got, want)
	}
}

func TestCreateAuthoredHumanGetsDeterministicFallback(t *testing.T) {
	entity := world.WorldEntity{
		Id:         "npc_fallback",
		Components: map[string]any{"renderable": map[string]any{"type": "human"}},
	}
	first := findAppearance(CreateAuthoredEntity(entity))
	second := findAppearance(CreateAuthoredEntity(entity))
	if first == nil || second == nil {
		t.Fatal("human fallback appearance was not created")
	}
	if first.GetAppearance() != second.GetAppearance() {
		t.Fatalf("fallback changed: %#v then %#v", first.GetAppearance(), second.GetAppearance())
	}
}

func TestCreateAuthoredNonHumanDoesNotGetAppearance(t *testing.T) {
	components := CreateAuthoredEntity(world.WorldEntity{
		Id:         "rock_001",
		Components: map[string]any{"renderable": map[string]any{"type": "rock"}},
	})
	if appearance := findAppearance(components); appearance != nil {
		t.Fatalf("non-human received appearance %#v", appearance.GetAppearance())
	}
}

func findOpenable(components []component.Component) *component.COpenable {
	for _, comp := range components {
		if openable, ok := comp.(*component.COpenable); ok {
			return openable
		}
	}
	return nil
}

func findRenderable(components []component.Component) *component.CRenderable {
	for _, comp := range components {
		if renderable, ok := comp.(*component.CRenderable); ok {
			return renderable
		}
	}
	return nil
}

func findRandomWalk(components []component.Component) *component.CRandomWalk {
	for _, comp := range components {
		if randomWalk, ok := comp.(*component.CRandomWalk); ok {
			return randomWalk
		}
	}
	return nil
}

func findWoodcuttable(components []component.Component) *component.CWoodcuttable {
	for _, comp := range components {
		if woodcuttable, ok := comp.(*component.CWoodcuttable); ok {
			return woodcuttable
		}
	}
	return nil
}

func findAppearance(components []component.Component) *component.CAppearance {
	for _, comp := range components {
		if appearance, ok := comp.(*component.CAppearance); ok {
			return appearance
		}
	}
	return nil
}

func TestCreateAuthoredTutorReplicatesEquippedTool(t *testing.T) {
	values := CreateAuthoredEntity(world.WorldEntity{
		Id: "woodcutting_tutor",
		Components: map[string]any{
			"position": map[string]any{"x": 1, "y": 2},
			"equipped": map[string]any{"slots": map[string]any{"weapon": "woodcuttingAxe"}},
		},
	})
	for _, value := range values {
		if equipped, ok := value.(*component.CEquipped); ok {
			slots := equipped.Serialize().(util.JObject)["slots"].(util.JObject)
			weapon := slots["weapon"].(util.JObject)
			if weapon["renderModel"] != util.JString("woodcuttingAxe") {
				t.Fatalf("tool visual missing: %#v", weapon)
			}
			return
		}
	}
	t.Fatal("authored tutor equipment missing")
}

func TestClonedWorldEntitiesMatchJSONRoundTrip(t *testing.T) {
	root, err := world.LoadFromGameFolder("../../../game-project")
	if err != nil {
		t.Fatal(err)
	}
	position := func(e world.WorldEntity) math.Vec2 {
		t.Helper()
		for _, c := range CreateAuthoredEntity(e) {
			if p, ok := c.(*component.CPosition); ok {
				return p.GetPosition()
			}
		}
		t.Fatalf("%s: missing position", e.Id)
		return math.Vec2{}
	}
	for id, w := range root.Maps {
		data, err := json.Marshal(w.GetEntities())
		if err != nil {
			t.Fatal(err)
		}
		var previous []world.WorldEntity
		if err := json.Unmarshal(data, &previous); err != nil {
			t.Fatal(err)
		}
		clones := w.CloneEntities()
		got, err := json.Marshal(clones)
		if err != nil {
			t.Fatal(err)
		}
		if !bytes.Equal(got, data) {
			t.Fatalf("%s: cloned entity data or order changed", id)
		}
		// Global coordinates are ints in the loader and float64 after decoding JSON.
		for i, e := range clones {
			if got, want := position(e), position(previous[i]); got != want {
				t.Fatalf("%s/%s: position %v, want %v", id, e.Id, got, want)
			}
		}
	}
}
