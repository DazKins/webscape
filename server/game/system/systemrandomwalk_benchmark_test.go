package system

import (
	"fmt"
	"testing"
	"webscape/server/game/component"
	"webscape/server/game/spatial"
	"webscape/server/game/world"
	"webscape/server/math"
)

func BenchmarkRandomWalkSystem(b *testing.B) {
	for _, tc := range []struct{ walkers, conversations, positions int }{
		{36, 0, 1168},
		{36, 64, 1168},
		{360, 64, 11680},
		{360, 256, 11680},
		{36, 0, 30000},
	} {
		name := fmt.Sprintf("%d-walkers/%d-conversations/%d-base-positions", tc.walkers, tc.conversations, tc.positions)
		b.Run(name, func(b *testing.B) {
			manager := component.NewComponentManager()
			for i := range tc.positions {
				id := manager.CreateNewEntity(component.NewCPosition(math.Vec2{X: i % 100, Y: i / 100}))
				if i < tc.walkers {
					manager.SetEntityComponent(id, component.NewCRandomWalk(2, 3))
				} else if i < tc.walkers+tc.conversations {
					// Add a distinct target per conversation so every walker remains eligible.
					target := manager.CreateNewEntity(component.NewCPosition(math.Vec2{}))
					manager.SetEntityComponent(id, component.NewCActiveConversation("talk", target, "n"))
				}
			}
			w := world.NewWorld(100, 300)
			s := RandomWalkSystem{
				SystemBase:   SystemBase{ComponentManager: manager},
				World:        w,
				SpatialIndex: spatial.NewIndex(w, manager),
			}
			b.ReportAllocs()
			for b.Loop() {
				s.Update()
			}
		})
	}
}
