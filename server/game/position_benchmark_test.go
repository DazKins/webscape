package game

import (
	"fmt"
	"testing"
	"webscape/server/game/component"
	"webscape/server/game/entity"
	"webscape/server/game/model"
	"webscape/server/game/world"
	"webscape/server/math"
	"webscape/server/util"
)

func BenchmarkRestoreSnapshot(b *testing.B) {
	w, err := world.LoadFromGameFolder("../../game-project")
	if err != nil {
		b.Fatal(err)
	}
	for _, n := range []int{1, 1000} {
		b.Run(fmt.Sprintf("players=%d", n), func(b *testing.B) {
			g := NewGameWithWorld(w)
			g.RetainOfflinePlayers()
			for range n {
				id := model.NewEntityId()
				g.offlinePlayers[id] = entity.CreatePlayerEntity(id, "Player", w.GetPlayerSpawn(), 0, w.GetManaSettings().MaxMana)
			}
			data, err := g.Snapshot()
			if err != nil {
				b.Fatal(err)
			}
			for b.Loop() {
				if err := g.RestoreSnapshot(data); err != nil {
					b.Fatal(err)
				}
			}
			if len(g.offlinePlayers) != n {
				b.Fatalf("restored %d players, want %d", len(g.offlinePlayers), n)
			}
		})
	}
}

func BenchmarkSafePosition(b *testing.B) {
	w, err := world.LoadFromGameFolder("../../game-project")
	if err != nil {
		b.Fatal(err)
	}
	at := w.GetPlayerSpawn()
	for _, r := range []int{-1, 0, 2, 8} {
		b.Run(fmt.Sprintf("blockedRadius=%d", r), func(b *testing.B) {
			g := NewGameWithWorld(w)
			// -1 leaves spawn clear. Fill the entire square for every other case.
			for y := -r; y <= r; y++ {
				for x := -r; x <= r; x++ {
					p := at.Add(math.Vec2{X: x, Y: y})
					g.componentManager.CreateNewEntity(component.NewCPosition(p), component.NewCMetadata(util.JObject{"blocksMovement": util.JBool(true)}))
				}
			}
			for b.Loop() {
				g.safePosition(at)
			}
		})
	}
}
