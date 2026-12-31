package game

import (
	"encoding/json"
	"fmt"
	"testing"
	"webscape/server/game/component"
	"webscape/server/game/model"
	"webscape/server/game/world"
	"webscape/server/message"
)

// GOMAXPROCS=1 go test ./server/game -run '^$' -bench '^BenchmarkOpenBankSync$' -benchmem -benchtime=10x
// Measure a warm owner stream at spawn, including marshaling but no socket I/O.
func BenchmarkOpenBankSync(b *testing.B) {
	for _, size := range []int{0, 10, 10000} {
		b.Run(fmt.Sprintf("idle/%d", size), func(b *testing.B) {
			benchmarkBankSync(b, size, false)
		})
		if size > 0 {
			b.Run(fmt.Sprintf("changed/%d", size), func(b *testing.B) {
				benchmarkBankSync(b, size, true)
			})
		}
	}
}

func benchmarkBankSync(b *testing.B, size int, changed bool) {
	w, err := world.LoadFromGameFolder("../../game-project")
	if err != nil {
		b.Fatal(err)
	}
	g := NewGameWithWorld(w)
	wire := 0
	g.RegisterSender(func(_ string, msg message.Message) { wire += len(msg.Marshal()) })
	id := model.NewEntityId()
	g.HandleRegister("player", id, "Player")
	items := make([]*model.Item, size)
	for i := range items {
		items[i] = model.NewItem("ironSword")
	}
	data, err := json.Marshal(map[string]any{"items": items})
	if err != nil {
		b.Fatal(err)
	}
	bank, err := component.RestoreComponent(component.ComponentIdBank, component.SavedComponent{Version: 1, Data: data})
	if err != nil {
		b.Fatal(err)
	}
	g.componentManager.SetEntityComponent(id, bank)
	pos := w.GetPlayerSpawn()
	pos.X++
	banker := g.componentManager.CreateNewEntity(component.NewCPosition(pos), &component.CBanker{})
	if !g.StartBankingFor(id, banker) {
		b.Fatal("cannot start banking")
	}
	var last *model.Item
	if changed {
		// Change the last item through a retained pointer, forcing a full delta.
		last = bank.(*component.CBank).GetItem(items[size-1].Id)
		last.Properties = &model.ItemProperties{CustomName: "A"}
	}
	g.update()
	if g.componentManager.GetEntityComponent(component.ComponentIdBanking, id) == nil {
		b.Fatal("bank closed")
	}
	wire = 0
	b.ReportAllocs()
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		if changed {
			last.Properties.CustomName = [2]string{"B", "A"}[i%2]
		}
		g.currentTick++
		g.syncClient("player")
	}
	b.StopTimer()
	b.ReportMetric(float64(wire)/float64(b.N), "wireB/op")
}
