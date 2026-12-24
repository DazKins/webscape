package persistence

import (
	"bytes"
	"encoding/json"
	"fmt"
	"testing"
	"webscape/server/game/model"
	"webscape/server/snapshot"
)

func TestSameComponentIdenticalData(t *testing.T) {
	a := snapshot.Component{Version: 1, Data: json.RawMessage(`{"items":[]}`)}
	b := snapshot.Component{Version: 1, Data: bytes.Clone(a.Data)}
	if allocs := testing.AllocsPerRun(100, func() {
		if !sameComponent(a, b) {
			t.Fatal("identical data compared unequal")
		}
	}); allocs != 0 {
		t.Fatalf("identical data took %v allocations per comparison", allocs)
	}
	b.Version++
	if sameComponent(a, b) {
		t.Fatal("identical data masked a version change")
	}
}

func TestSameComponentCanonicalJSON(t *testing.T) {
	a := snapshot.Component{Version: 1, Data: json.RawMessage(`{"items":[{"id":1,"quantity":9007199254740992}]}`)}
	b := snapshot.Component{Version: 1, Data: json.RawMessage(`{"items": [{"quantity": 9007199254740992, "id": 1}]}`)}
	if !sameComponent(a, b) {
		t.Fatal("jsonb key order and whitespace changed equality")
	}
	b.Data = json.RawMessage(`{"items":[{"id":1,"quantity":9007199254740993}]}`)
	if sameComponent(a, b) {
		t.Fatal("lost a change beyond float64 integer precision")
	}
}

func BenchmarkSameComponent(b *testing.B) {
	for _, size := range []int{1, 10000} {
		items := make([]*model.Item, size)
		for i := range items {
			items[i] = model.NewItem("ironSword")
		}
		bank := func() snapshot.Component {
			data, err := json.Marshal(map[string]any{"items": items})
			if err != nil {
				b.Fatal(err)
			}
			return snapshot.Component{Version: 1, Data: data}
		}
		original := bank()
		identical := bank()
		items[size-1] = model.NewItem("ironSword")
		changed := bank()
		b.Run(fmt.Sprintf("bank-%d/identical", size), func(b *testing.B) {
			for b.Loop() {
				if !sameComponent(original, identical) {
					b.Fatal("identical bank compared unequal")
				}
			}
		})
		b.Run(fmt.Sprintf("bank-%d/changed", size), func(b *testing.B) {
			for b.Loop() {
				if sameComponent(original, changed) {
					b.Fatal("missed a change to the last item")
				}
			}
		})
	}
}
