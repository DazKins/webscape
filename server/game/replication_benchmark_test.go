package game

import (
	"fmt"
	"testing"
	"webscape/server/game/model"
	"webscape/server/game/world"
	"webscape/server/message"
)

var replicationSink []byte

// BenchmarkReplication measures one complete sync pass, including per-client
// wire encoding. Keep systems out so NPC randomness cannot change the workload.
func BenchmarkReplication(b *testing.B) {
	for _, scenario := range []string{"idle", "moving"} {
		for _, players := range []int{1, 16, 64} {
			b.Run(fmt.Sprintf("%s/p%d", scenario, players), func(b *testing.B) {
				w, err := world.LoadFromGameFolder("../../game-project")
				if err != nil {
					b.Fatal(err)
				}
				g := NewGameWithWorld(w)
				var wire int
				g.RegisterSender(func(_ string, msg message.Message) {
					replicationSink = []byte(msg.Marshal())
					wire += len(replicationSink)
				})
				ids := make([]model.EntityId, players)
				for i := range ids {
					ids[i] = model.NewEntityId()
					g.HandleRegister(fmt.Sprint(i), ids[i], fmt.Sprintf("test%d", i))
				}
				g.systems = nil
				g.update() // All clients have now seen all players.
				spawn := w.GetPlayerSpawn()
				wire = 0
				b.ReportAllocs()
				for b.Loop() {
					if scenario == "moving" {
						for _, id := range ids {
							movePlayerForTest(g, id, spawn.X+int(g.currentTick%2), spawn.Y)
						}
					}
					g.update()
				}
				b.ReportMetric(float64(wire)/float64(b.N), "wireB/op")
			})
		}
	}
}
