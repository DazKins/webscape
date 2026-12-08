package system

import (
	"testing"
	"webscape/server/game/component"
	"webscape/server/game/model"
	"webscape/server/game/world"
	"webscape/server/math"
	"webscape/server/util"
)

func TestAggressionAcquiresLivingPlayersInSightAndLeashes(t *testing.T) {
	m := component.NewComponentManager()
	w := world.NewWorld(24, 24)
	base := SystemBase{ComponentManager: m}
	s := AggressionSystem{SystemBase: base, World: w}
	origin := math.Vec2{X: 4, Y: 4}
	a := &component.CAggressive{Radius: 5, LeashRadius: 8, Origin: origin}
	npc := m.CreateNewEntity(component.NewCPosition(origin), component.NewCHealth(30, 30), component.NewCCombatStats(1, 1, 100, 0, 0, 0, 1, 1, 2), a)
	// Other mobs and dead players must not be acquired, even when closer.
	m.CreateNewEntity(component.NewCPosition(math.Vec2{X: 5, Y: 4}), component.NewCHealth(30, 30))
	m.CreateNewEntity(component.NewCPosition(math.Vec2{X: 5, Y: 4}), component.NewCHealth(30, 0), component.NewCPlayer("dead"))
	player := m.CreateNewEntity(component.NewCPosition(math.Vec2{X: 7, Y: 4}), component.NewCHealth(30, 30), component.NewCPlayer("player"))
	wall := m.CreateNewEntity(component.NewCPosition(math.Vec2{X: 6, Y: 4}), component.NewCMetadata(util.JObject{"blocksMovement": util.JBool(true)}))
	s.Update()
	if m.GetEntityComponent(component.ComponentIdCombatState, npc) != nil {
		t.Fatal("acquired through wall")
	}
	m.RemoveEntity(wall)
	s.Update()
	combat := m.GetEntityComponent(component.ComponentIdCombatState, npc)
	if combat == nil || combat.(*component.CCombatState).GetTargetId() != player {
		t.Fatal("did not acquire living player")
	}
	m.GetEntityComponent(component.ComponentIdPosition, npc).(*component.CPosition).SetPosition(math.Vec2{X: 7, Y: 4})
	m.GetEntityComponent(component.ComponentIdPosition, player).(*component.CPosition).SetPosition(math.Vec2{X: 20, Y: 4})
	s.Update()
	if m.GetEntityComponent(component.ComponentIdCombatState, npc) != nil || !a.Returning {
		t.Fatal("chase did not end at leash")
	}
	path := PathingSystem{SystemBase: base, World: w}
	for i := 0; i < 10; i++ {
		path.Update()
		s.Update()
	}
	if at := m.GetEntityComponent(component.ComponentIdPosition, npc).(*component.CPosition).GetPosition(); at != origin || a.Returning {
		t.Fatalf("did not return home: %v", at)
	}
	// A transfer clears incoming combat before the next aggression tick.
	m.GetEntityComponent(component.ComponentIdPosition, player).(*component.CPosition).SetPosition(math.Vec2{X: 6, Y: 4})
	s.Update()
	m.GetEntityComponent(component.ComponentIdPosition, npc).(*component.CPosition).SetPosition(math.Vec2{X: 7, Y: 4})
	m.RemoveComponent(component.ComponentIdCombatState, npc)
	m.RemoveEntity(player)
	s.Update()
	if !a.Returning || m.GetEntityComponent(component.ComponentIdPathing, npc) == nil {
		t.Fatal("NPC did not return after target left")
	}

}

type recordedPortalTravel struct{ count int }

func (r *recordedPortalTravel) TravelFor(_, _ model.EntityId) { r.count++ }

func TestPortalApproachUsesMouthInsteadOfNearestCorner(t *testing.T) {
	m := component.NewComponentManager()
	w := world.NewWorld(12, 12)
	portal := m.CreateNewEntity(component.NewCPosition(math.Vec2{X: 4, Y: 4}), component.NewCMetadata(util.JObject{"blocksMovement": util.JBool(true), "width": util.JNumber(2), "height": util.JNumber(2)}), &component.CPortal{Mode: "return", Approach: &math.Vec2{X: 1, Y: 2}})
	player := m.CreateNewEntity(component.NewCPosition(math.Vec2{X: 4, Y: 3}), component.NewCPathing(component.PathingTarget{EntityId: util.OptionalSome(portal)}), component.NewCInteracting(portal, component.InteractionOptionTravel))
	tick := &mutableCombatTick{}
	base := SystemBase{ComponentManager: m}
	recorder := &recordedPortalTravel{}
	interaction := InteractionSystem{SystemBase: base, TickSource: tick, PortalTraveler: recorder}
	path := PathingSystem{SystemBase: base, World: w, TickSource: tick}
	interaction.Update()
	if recorder.count != 0 {
		t.Fatal("travel activated behind entrance")
	}
	for i := 0; i < 20 && recorder.count == 0; i++ {
		tick.tick++
		path.Update()
		interaction.Update()
	}
	at := m.GetEntityComponent(component.ComponentIdPosition, player).(*component.CPosition).GetPosition()
	if recorder.count != 1 || at != (math.Vec2{X: 5, Y: 6}) {
		t.Fatalf("travel count %d at %v", recorder.count, at)
	}
}
