package component

import (
	"testing"
	"webscape/server/math"
	"webscape/server/util"
)

func TestSnapshotMatchersAgreeWithSerialization(t *testing.T) {
	position := NewCPosition(math.Vec2{X: -1, Y: 4})
	renderable := NewCRenderable("tree")
	previous := []util.Json{nil, util.JNull{}, util.JObject{}}
	check := func(c interface {
		SerializeableComponent
		SnapshotMatcher
	}) {
		t.Helper()
		current := c.Serialize()
		previous = append(previous, current)
		for _, snapshot := range previous {
			if c.MatchesSnapshot(snapshot) != util.JsonEqual(snapshot, current) {
				t.Fatalf("%T snapshot comparison disagrees for %#v and %#v", c, snapshot, current)
			}
		}
	}
	check(position)
	position.SetPosition(math.Vec2{X: -1, Y: 5})
	check(position)
	position.SetPosition(math.Vec2{X: 0, Y: 5})
	check(position)
	check(renderable)
	renderable.SetType("door")
	check(renderable)
	renderable.SetOrientation("north")
	check(renderable)
	renderable.SetOrientation("east")
	check(renderable)
	renderable.SetOrientation("")
	check(renderable)
	tree := NewCWoodcuttable(5, 20, LootItem{})
	check(tree)
	tree.SetCurrentDurability(0)
	check(tree)
	tree.SetDepleted(true)
	check(tree)
	tree.SetRemainingRespawnTicks(20)
	check(tree)
	tree.SetRemainingRespawnTicks(19)
	check(tree)
}
