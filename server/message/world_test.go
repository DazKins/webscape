package message

import (
	"encoding/json"
	"testing"
	"time"
	"webscape/server/game/gametime"
	"webscape/server/game/world"
)

func TestChunkUpdateIncludesBlockedTerrainIndices(t *testing.T) {
	msg := NewChunkUpdateMessage([]world.Chunk{
		{Blockers: []bool{true, false, false, true}},
		{Blockers: []bool{false, false, false, false}},
	}, nil)
	var wire struct {
		Data struct {
			Load []struct {
				BlockedTiles []int `json:"blockedTiles"`
			} `json:"load"`
		} `json:"data"`
	}
	if err := json.Unmarshal([]byte(msg.Marshal()), &wire); err != nil {
		t.Fatal(err)
	}
	if got := wire.Data.Load[0].BlockedTiles; len(got) != 2 || got[0] != 0 || got[1] != 3 {
		t.Fatalf("blocked tile indices = %v", got)
	}
	if len(wire.Data.Load[1].BlockedTiles) != 0 {
		t.Fatal("blocked tiles leaked into another chunk")
	}
}

func TestWorldMessageContainsOnlyMetadataAndRegistries(t *testing.T) {
	testWorld, err := world.LoadFromGameFolder("../../game-project")
	if err != nil {
		t.Fatalf("LoadFromGameFolder: %v", err)
	}
	var payload struct {
		Data map[string]json.RawMessage `json:"data"`
	}
	message := NewWorldMessage(testWorld)
	if err := json.Unmarshal([]byte(message.Marshal()), &payload); err != nil {
		t.Fatal(err)
	}
	if _, ok := payload.Data["chunkSize"]; !ok {
		t.Fatal("world metadata omitted chunkSize")
	}
	if _, ok := payload.Data["playerSpawn"]; !ok {
		t.Fatal("world metadata omitted playerSpawn")
	}
	if _, ok := payload.Data["quests"]; !ok {
		t.Fatal("world metadata omitted quests")
	}
	for _, spatial := range []string{"terrain", "heights", "walls", "chunks"} {
		if _, ok := payload.Data[spatial]; ok {
			t.Fatalf("world metadata exposed spatial field %q", spatial)
		}
	}
}

func TestWorldMessageIncludesMapEnvironment(t *testing.T) {
	root, err := world.LoadFromGameFolder("../../game-project")
	if err != nil {
		t.Fatal(err)
	}
	for _, id := range []string{"overworld", "old-mine"} {
		w := root.Maps[id]
		for _, msg := range []Message{NewWorldMessage(w), NewInstanceWorldMessage(w, 500*time.Millisecond, "test-instance")} {
			var payload struct {
				Data struct {
					Environment string `json:"environment"`
				} `json:"data"`
			}
			if err := json.Unmarshal([]byte(msg.Marshal()), &payload); err != nil {
				t.Fatal(err)
			}
			if payload.Data.Environment != w.Environment {
				t.Fatalf("map %s omitted environment", id)
			}
		}
	}
}

func TestWorldMessageIncludesQuestRewards(t *testing.T) {
	testWorld, err := world.LoadFromGameFolder("../../game-project")
	if err != nil {
		t.Fatal(err)
	}
	var payload struct {
		Data struct {
			Quests []struct {
				Rewards struct {
					Items []struct {
						Name string `json:"name"`
					} `json:"items"`
				} `json:"rewards"`
			} `json:"quests"`
		} `json:"data"`
	}
	message := NewWorldMessage(testWorld)
	if err := json.Unmarshal([]byte(message.Marshal()), &payload); err != nil {
		t.Fatal(err)
	}
	if len(payload.Data.Quests) == 0 || len(payload.Data.Quests[0].Rewards.Items) == 0 {
		t.Fatal("quest rewards missing")
	}
}

func TestWorldMessageAdvertisesTickInterval(t *testing.T) {
	message := NewWorldMessage(world.NewWorld(4, 4), 250*time.Millisecond)
	var payload struct {
		Data struct {
			TickIntervalMs int          `json:"tickIntervalMs"`
			DayCycle       dayCycleData `json:"dayCycle"`
		} `json:"data"`
	}
	if err := json.Unmarshal([]byte(message.Marshal()), &payload); err != nil {
		t.Fatal(err)
	}
	if payload.Data.TickIntervalMs != 250 {
		t.Fatalf("interval=%d", payload.Data.TickIntervalMs)
	}
	if payload.Data.DayCycle.DayTicks != gametime.DayTicks || payload.Data.DayCycle.CycleTicks != gametime.CycleTicks {
		t.Fatalf("day cycle settings = %+v", payload.Data.DayCycle)
	}
}

func TestAtlasCoversSurfaceAndCurrentDungeon(t *testing.T) {
	root, err := world.LoadFromGameFolder("../../game-project")
	if err != nil {
		t.Fatal(err)
	}
	for id, w := range root.Maps {
		t.Run(id, func(t *testing.T) {
			var payload struct {
				Data struct {
					Atlas []atlasMap `json:"atlas"`
				} `json:"data"`
			}
			msg := NewInstanceWorldMessage(w, 500*time.Millisecond, "instance")
			if err := json.Unmarshal([]byte(msg.Marshal()), &payload); err != nil {
				t.Fatal(err)
			}
			charts := payload.Data.Atlas
			expected := 1
			if w != root {
				expected++
			}
			if len(charts) != expected || charts[0].ID != id || charts[expected-1].ID != "overworld" {
				t.Fatal("expected the current map first and the overworld last")
			}
			var starterPixels string
			for _, chart := range charts {
				area := root.Maps[chart.ID]
				chunks := area.GetChunks()
				if len(chart.Regions) != len(chunks) {
					t.Fatal("atlas omitted a region outside the streaming radius")
				}
				for i, region := range chart.Regions {
					c := chunks[i]
					if region.Name != c.DisplayName || region.ChunkCoord != c.Coordinate || len(region.Pixels) != len(c.Terrain) {
						t.Errorf("invalid map image for %s", c.Id)
					}
					if chart.ID == "overworld" && c.Id == "starter" {
						starterPixels = region.Pixels
					}
				}
				for _, point := range chart.Landmarks {
					coord, _ := area.GlobalToChunk(point.X, point.Y)
					if !area.HasChunk(coord) || point.Name == "" {
						t.Errorf("invalid landmark %+v", point)
					}
				}
			}
			// Starter row 3 crosses stone, a wall, grass, water, road, grass and a tree.
			start := 3*root.GetChunkSize().X + 8
			const want = "sbgwwwrrrgggt"
			if len(starterPixels) < start+len(want) {
				t.Fatal("missing or incomplete starter atlas region")
			}
			if got := starterPixels[start : start+len(want)]; got != want {
				t.Errorf("starter atlas pixels at (8, 3) = %q, want %q", got, want)
			}
			if w != root {
				for _, point := range charts[1].Landmarks {
					if point.Kind == "gate" && point.Destination == id {
						return
					}
				}
				t.Error("missing overworld entrance")
			}
		})
	}
}

func BenchmarkWorldAtlas(b *testing.B) {
	root, err := world.LoadFromGameFolder("../../game-project")
	if err != nil {
		b.Fatal(err)
	}
	for _, id := range []string{"overworld", "old-mine"} {
		b.Run(id, func(b *testing.B) {
			w := root.Maps[id]
			b.ReportAllocs()
			for b.Loop() {
				worldAtlas(w)
			}
		})
	}
}
