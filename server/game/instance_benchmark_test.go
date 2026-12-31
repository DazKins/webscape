package game

import (
	"testing"
	"webscape/server/game/world"
)

// Load content once, as the server does before creating game instances.
func BenchmarkWorldInstance(b *testing.B) {
	root, err := world.LoadFromGameFolder("../../game-project")
	if err != nil {
		b.Fatal(err)
	}
	for _, w := range []*world.World{root, root.Maps["old-mine"]} {
		b.Run(w.MapID+"/CloneEntities", func(b *testing.B) {
			b.ReportAllocs()
			for b.Loop() {
				w.CloneEntities()
			}
		})
		b.Run(w.MapID+"/NewGameWithWorld", func(b *testing.B) {
			b.ReportAllocs()
			for b.Loop() {
				NewGameWithWorld(w)
			}
		})
	}
}
