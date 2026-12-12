package game

import (
	"testing"
	"webscape/server/game/component"
	"webscape/server/game/model"
	"webscape/server/game/world"
	"webscape/server/math"
	"webscape/server/message"
)

func TestOuterRoadsQuests(t *testing.T) {
	w, err := world.LoadFromGameFolder("../../game-project")
	if err != nil {
		t.Fatal(err)
	}
	g := NewGameWithWorld(w)
	g.RegisterSender(func(string, message.Message) {})
	player := admitInstancePlayer(g, "traveler")
	log := g.componentManager.GetEntityComponent(component.ComponentIdQuestLog, player).(*component.CQuestLog)
	visit := func(npc, option string) {
		t.Helper()
		target := g.authoredIDs[npc]
		position := g.componentManager.GetEntityComponent(component.ComponentIdPosition, target).(*component.CPosition).GetPosition()
		g.componentManager.GetEntityComponent(component.ComponentIdPosition, player).(*component.CPosition).SetPosition(position.Add(math.Vec2{X: -1}))
		g.update()
		g.StartConversationFor(player, target)
		if option != "" {
			g.HandleConversationOption("traveler", npc, "start", option)
		}
		g.update()
	}
	for _, q := range []struct {
		id, giver string
		route     [][2]string
	}{
		{"late_post", "wren", [][2]string{{"pella", ""}}},
		{"two_lights", "lin", [][2]string{{"sol", "flash"}, {"rusk", ""}}},
	} {
		visit(q.giver, "accept")
		visit(q.giver, "")
		if !log.IsActive(q.id) {
			t.Fatalf("%s should still require a journey", q.id)
		}
		for _, stop := range q.route {
			visit(stop[0], stop[1])
		}
		visit(q.giver, "")
		if !log.IsCompleted(q.id) {
			t.Errorf("%s did not complete", q.id)
		}
	}
}

func TestOuterRoadsDungeonRoundTrips(t *testing.T) {
	w, err := world.LoadFromGameFolder("../../game-project")
	if err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct{ mapID, retreat, boss string }{
		{"bell-vaults", "vestry_exit", "edric"},
		{"glassworks", "annealing_exit", "vesra"},
		{"drowned-choir", "cistern_exit", "marro"},
	} {
		t.Run(tc.mapID, func(t *testing.T) {
			g := NewGameWithWorld(w)
			g.RegisterSender(func(string, message.Message) {})
			player := admitInstancePlayer(g, "visitor")
			entrance := tc.mapID + "_mouth"
			getPos := func(game *Game, id string) math.Vec2 {
				return game.componentManager.GetEntityComponent(component.ComponentIdPosition, game.authoredIDs[id]).(*component.CPosition).GetPosition()
			}
			start := getPos(g, entrance).Add(math.Vec2{X: 1, Y: 2})
			position := g.componentManager.GetEntityComponent(component.ComponentIdPosition, player).(*component.CPosition)
			position.SetPosition(start)
			g.update()
			inside := enterInstance(t, g, "visitor", player, entrance)
			if inside.world.MapID != tc.mapID || !inside.temporary {
				t.Fatal("wrong instance")
			}
			if tc.boss != "edric" {
				stats := inside.componentManager.GetEntityComponent(component.ComponentIdCombatStats, inside.authoredIDs[tc.boss]).(*component.CCombatStats)
				if stats.GetAttackMethod() == model.AttackMethodMelee || stats.GetProjectileType() == "" {
					t.Fatal("boss lost projectile attack profile")
				}
				position := inside.componentManager.GetEntityComponent(component.ComponentIdPosition, player).(*component.CPosition)
				spawn := position.GetPosition()
				position.SetPosition(getPos(inside, tc.boss).Add(math.Vec2{X: -2}))
				hp := inside.componentManager.GetEntityComponent(component.ComponentIdHealth, player).(*component.CHealth)
				before := hp.GetCurrentHealth()
				for range 7 {
					g.update()
				}
				if hp.GetCurrentHealth() >= before {
					t.Error("boss projectile did not land")
				}
				position.SetPosition(spawn)
				g.update()
			}
			var gates []string
			for _, e := range inside.world.GetEntities() {
				if e.Components["requiresDefeated"] != nil {
					gates = append(gates, e.Id)
					if inside.interactionUnlocked(inside.authoredIDs[e.Id]) {
						t.Errorf("%s already unlocked", e.Id)
					}
				}
			}
			if len(gates) != 2 {
				t.Fatal("missing locked reward or exit")
			}
			inside.componentManager.GetEntityComponent(component.ComponentIdHealth, inside.authoredIDs[tc.boss]).(*component.CHealth).SetCurrentHealth(0)
			g.update()
			for _, id := range gates {
				if !inside.interactionUnlocked(inside.authoredIDs[id]) {
					t.Errorf("%s still locked", id)
				}
			}
			if enterInstance(t, g, "visitor", player, tc.retreat) != g || g.componentManager.GetEntityComponent(component.ComponentIdPosition, player).(*component.CPosition).GetPosition() != start {
				t.Fatal("did not return to the overworld entrance")
			}
		})
	}
}
