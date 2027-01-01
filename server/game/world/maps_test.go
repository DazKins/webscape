package world

import (
	"encoding/json"
	"os"
	"reflect"
	"testing"
	"webscape/server/game/component"
	"webscape/server/math"
)

func TestMapEnvironment(t *testing.T) {
	root, err := LoadFromGameFolder("../../../game-project")
	if err != nil {
		t.Fatal(err)
	}
	if root.Environment != "outdoor" || root.Maps["old-mine"].Environment != "dungeon" {
		t.Fatal("map environments did not load or default correctly")
	}
	data, err := os.ReadFile("../../../game-project/game.json")
	if err != nil {
		t.Fatal(err)
	}
	var format gameFormat
	if err := json.Unmarshal(data, &format); err != nil {
		t.Fatal(err)
	}
	for _, value := range []string{"", "outdoor", "dungeon", "unknown"} {
		definition := format.Maps["old-mine"]
		definition.Environment = value
		format.Maps["old-mine"] = definition
		err := validateGameFormat(format)
		if (err != nil) != (value == "unknown") {
			t.Errorf("environment %q: %v", value, err)
		}
	}
}

func TestMapLinksRejectInvalidReferences(t *testing.T) {
	cases := map[string]func(*World){
		"unknown map": func(w *World) {
			w.entities = append(w.entities, WorldEntity{Id: "bad", Components: map[string]any{"portal": map[string]any{"mode": "shared", "mapId": "missing", "arrivalId": "entrance"}}})
		},
		"unknown arrival": func(w *World) {
			w.entities = append(w.entities, WorldEntity{Id: "bad", Components: map[string]any{"portal": map[string]any{"mode": "newInstance", "mapId": "old-mine", "arrivalId": "missing"}}})
		},
		"unknown mode": func(w *World) {
			w.entities = append(w.entities, WorldEntity{Id: "bad", Components: map[string]any{"portal": map[string]any{"mode": "private", "mapId": "old-mine", "arrivalId": "entrance"}}})
		},
		"return destination": func(w *World) {
			w.entities = append(w.entities, WorldEntity{Id: "bad", Components: map[string]any{"portal": map[string]any{"mode": "return", "mapId": ""}}})
		},
		"unknown condition": func(w *World) {
			w.entities = append(w.entities, WorldEntity{Id: "bad", Components: map[string]any{"requiresDefeated": map[string]any{"entityId": "missing"}}})
		},
		"malformed arrival": func(w *World) {
			w.entities = append(w.entities, WorldEntity{Id: "bad", Components: map[string]any{"arrival": nil}})
		},
	}
	for name, change := range cases {
		t.Run(name, func(t *testing.T) {
			w, err := LoadFromGameFolder("../../../game-project")
			if err != nil {
				t.Fatal(err)
			}
			change(w)
			if err := validateMapLinks(w.Maps); err == nil {
				t.Fatal("invalid map link accepted")
			}
		})
	}
}

func TestDungeonRoomsAndInteractionsReachable(t *testing.T) {
	root, err := LoadFromGameFolder("../../../game-project")
	if err != nil {
		t.Fatal(err)
	}
	for id, w := range root.Maps {
		if w.Environment == "dungeon" {
			t.Run(id, func(t *testing.T) { checkDungeon(t, w) })
		}
	}
}

func checkDungeon(t *testing.T, w *World) {
	visited := map[math.Vec2]bool{w.playerSpawn: true}
	queue := []math.Vec2{w.playerSpawn}
	dirs := []math.Vec2{{X: 1}, {X: -1}, {Y: 1}, {Y: -1}}
	for len(queue) > 0 {
		at := queue[0]
		queue = queue[1:]
		for _, dir := range dirs {
			next := at.Add(dir)
			if !visited[next] && !w.IsAuthoredBlocked(next) {
				visited[next] = true
				queue = append(queue, next)
			}
		}
	}
	for _, e := range w.entities {
		if !hasComponent(e, "portal") && !hasComponent(e, "lootable") && !hasComponent(e, "conversation") && !hasComponent(e, "health") {
			continue
		}
		pos, _ := entityPosition(e)
		if raw, ok := e.Components["portal"]; ok {
			portal, err := component.ParsePortal(raw)
			if err != nil {
				t.Fatal(err)
			}
			if portal.Approach != nil {
				if !visited[pos.Add(*portal.Approach)] {
					t.Errorf("%s mouth at %v is unreachable", e.Id, pos.Add(*portal.Approach))
				}
				continue
			}
		}
		reachable := visited[pos]
		for _, dir := range dirs {
			reachable = reachable || visited[pos.Add(dir)]
		}
		if !reachable {
			t.Errorf("%s at %v is unreachable", e.Id, pos)
		}
	}
	if len(visited) < 500 {
		t.Fatalf("only %d walkable tiles reached", len(visited))
	}
	entrance := w.Arrivals["entrance"]
	if entrance != w.playerSpawn {
		t.Fatal("arrival does not match spawn")
	}
}

func TestInstanceTemplatesAreIndependent(t *testing.T) {
	root, err := LoadFromGameFolder("../../../game-project")
	if err != nil {
		t.Fatal(err)
	}
	w := root.Maps["old-mine"]
	a, b := w.CloneEntities(), w.CloneEntities()
	for i, e := range a {
		if e.Id == "rat_nest" {
			e.Components["spawn"].(map[string]any)["respawnTicks"] = float64(1)
			if b[i].Components["spawn"].(map[string]any)["respawnTicks"] == float64(1) {
				t.Fatal("shared nested template")
			}
			return
		}
	}
	t.Fatal("missing authored spawner")
}

func TestMountainCaveApproachReachableFromTown(t *testing.T) {
	w, err := LoadFromGameFolder("../../../game-project")
	if err != nil {
		t.Fatal(err)
	}
	var entrance WorldEntity
	for _, e := range w.entities {
		if e.Id == "hollow_lantern_entrance" {
			entrance = e
		}
	}
	portal, err := component.ParsePortal(entrance.Components["portal"])
	if err != nil || portal.Approach == nil {
		t.Fatalf("missing approach: %v", err)
	}
	pos, _ := entityPosition(entrance)
	goal := pos.Add(*portal.Approach)
	if pos.X < 32 || pos.Y >= 0 {
		t.Fatalf("entrance is still in town: %v", pos)
	}
	reached := map[math.Vec2]bool{w.playerSpawn: true}
	queue := []math.Vec2{w.playerSpawn}
	for len(queue) > 0 && !reached[goal] {
		at := queue[0]
		queue = queue[1:]
		for _, dir := range []math.Vec2{{X: 1}, {X: -1}, {Y: 1}, {Y: -1}} {
			next := at.Add(dir)
			if !reached[next] && !w.IsAuthoredBlocked(next) {
				reached[next] = true
				queue = append(queue, next)
			}
		}
	}
	if !reached[goal] {
		t.Fatalf("cave mouth %v unreachable from spawn", goal)
	}
}

func TestCloneEntitiesPreservesNilAndEmpty(t *testing.T) {
	cases := [][]WorldEntity{
		nil,
		{},
		{{Id: "nil"}},
		{{Id: "empty", Components: map[string]any{}}},
		{{Id: "nested", Components: map[string]any{
			"null": nil, "empty": []any{}, "nilSlice": []any(nil), "nilMap": map[string]any(nil),
		}}},
	}
	for _, entities := range cases {
		w := &World{entities: entities}
		if got := w.CloneEntities(); !reflect.DeepEqual(got, entities) {
			t.Fatalf("cloned %#v, want %#v", got, entities)
		}
	}
}

func TestCloneEntitiesIsolatesSpawnArrays(t *testing.T) {
	templates := func() []WorldEntity {
		child := map[string]any{
			"lootable": map[string]any{"items": []any{map[string]any{"id": "coin"}, nil}},
		}
		return []WorldEntity{{Id: "nest", Components: map[string]any{
			"spawn": map[string]any{"entity": map[string]any{"components": child}},
		}}}
	}
	w := &World{entities: templates()}
	a, b := w.CloneEntities(), w.CloneEntities()
	child, _ := entitySpawnTemplateComponents(a[0])
	items := child["lootable"].(map[string]any)["items"].([]any)
	items[0].(map[string]any)["id"] = "changed"
	items[1] = "changed"
	a[0].Components["extra"] = true
	a[0].Id = "changed"
	if !reflect.DeepEqual(w.entities, templates()) || !reflect.DeepEqual(b, templates()) {
		t.Fatal("mutating a clone changed the authored template or another instance")
	}
}
