package persistence

import (
	"encoding/json"
	"testing"
	"webscape/server/game"
	"webscape/server/game/model"
	"webscape/server/game/world"
	"webscape/server/message"
	"webscape/server/snapshot"
)

func checkpointGame(t testing.TB) *game.Game {
	t.Helper()
	w, err := world.LoadFromGameFolder("../../game-project")
	if err != nil {
		t.Fatal(err)
	}
	g := game.NewGameWithWorldAndChunkRadius(w, 0)
	g.RetainOfflinePlayers()
	g.RegisterSender(func(string, message.Message) {})
	return g
}

// Inject a JSONB-incompatible value into a detached capture, after admission.
type invalidNameCheckpoint struct {
	*game.Game
	id model.EntityId
}

func (s invalidNameCheckpoint) Checkpoint(previous *snapshot.Cursor) (snapshot.State, *snapshot.Cursor, error) {
	state, next, err := s.Game.Checkpoint(previous)
	if err == nil {
		state.Players[s.id.String()]["player"] = snapshot.Component{Version: 1, Data: json.RawMessage(`{"name":"bad\u0000name"}`)}
	}
	return state, next, err
}

func TestPostgresIncrementalCheckpoint(t *testing.T) {
	ctx, p, admin, _ := postgresFixture(t)
	g := checkpointGame(t)
	id := model.NewEntityId()
	g.HandleRegister("account", id, "Original")
	g.HandleLeave("account")
	data, err := g.Snapshot()
	if err != nil {
		t.Fatal(err)
	}
	old, err := snapshot.Decode(data)
	if err != nil {
		t.Fatal(err)
	}
	delete(old.Players[id.String()], "bank")
	delete(old.Players[id.String()], "mana")
	if err := p.Save(ctx, encodeState(t, old)); err != nil {
		t.Fatal(err)
	}
	if err := g.RestoreSnapshot(encodeState(t, old)); err != nil {
		t.Fatal(err)
	}
	co := NewCoordinator(g, p)
	save := func() {
		t.Helper()
		if err := co.Save(ctx); err != nil {
			t.Fatal(err)
		}
	}
	envelopeVersion := func() string {
		t.Helper()
		var version string
		if err := admin.QueryRow(ctx, "SELECT xmin::text FROM webscape_player_saves WHERE world_key=$1", p.worldKey).Scan(&version); err != nil {
			t.Fatal(err)
		}
		return version
	}
	row := func() (string, string) {
		t.Helper()
		var name, version string
		err := admin.QueryRow(ctx, `SELECT components->'player'->'data'->>'name', xmin::text
 FROM webscape_players WHERE world_key=$1 AND player_id=$2::uuid AND components ? 'mana' AND components ? 'bank'`, p.worldKey, id.String()).Scan(&name, &version)
		if err != nil {
			t.Fatal(err)
		}
		return name, version
	}
	save() // First save must persist migrations for players who never log in.
	_, original := row()
	beforeIdle := envelopeVersion()
	save()
	if envelopeVersion() == beforeIdle {
		t.Fatal("idle checkpoint skipped the save heartbeat")
	}
	g.HandleRegister("account", id, "Original")
	save()
	if _, version := row(); version != original {
		t.Fatal("omitted offline player lost its comparison baseline")
	}

	g.HandleLeave("account")
	g.HandleRegisterWithUsername("account", id, "Updated")
	g.HandleLeave("account")
	// PostgreSQL JSONB rejects NUL. Retry the same game state with a clean
	// capture to check the disconnected account is retried as well.
	other := model.NewEntityId()
	g.HandleRegister("other", other, "Valid")
	beforeFailure, cursor := envelopeVersion(), p.cursor
	failing := NewCoordinator(invalidNameCheckpoint{g, other}, p)
	if err := failing.Save(ctx); err == nil || err.Error() != "PostgreSQL write players failed (SQLSTATE 22P05)" {
		t.Fatalf("expected sanitized JSONB error, got %v", err)
	}
	// The envelope is always queued first, regardless of player map order.
	if envelopeVersion() != beforeFailure || p.cursor != cursor {
		t.Fatal("failed checkpoint advanced the save heartbeat or capture cursor")
	}
	if name, version := row(); name != "Original" || version != original {
		t.Fatal("failed batch changed offline account")
	}
	save()
	if envelopeVersion() == beforeFailure || p.cursor == cursor {
		t.Fatal("retry did not advance the save heartbeat and capture cursor")
	}
	if name, _ := row(); name != "Updated" {
		t.Fatal("retry lost the disconnected player's update")
	}
	g.HandleLeave("other")
	save()
	save()
	if _, err := admin.Exec(ctx, "SELECT pg_terminate_backend($1)", p.conn.PgConn().PID()); err != nil {
		t.Fatal(err)
	}
	if err := co.Save(ctx); err == nil {
		t.Fatal("idle checkpoint ignored loss of ownership")
	}
}

// BenchmarkPostgresCheckpoint measures the complete warm save, including
// capture, validation, comparison, and a transaction on the locked connection.
func BenchmarkPostgresCheckpoint(b *testing.B) {
	for _, tc := range []struct {
		name            string
		accounts, items int
	}{
		{"1000-accounts", 1000, 0},
		{"10000-bank-items", 1, 10000},
	} {
		b.Run(tc.name, func(b *testing.B) {
			ctx, p, _, _ := postgresFixture(b)
			g := checkpointGame(b)
			var id model.EntityId
			for range tc.accounts {
				id = model.NewEntityId()
				g.HandleRegister("client", id, "Player")
				if !g.HandleLeave("client") {
					b.Fatal("registration failed")
				}
			}
			if tc.items != 0 {
				data, err := g.Snapshot()
				if err != nil {
					b.Fatal(err)
				}
				state, err := snapshot.Decode(data)
				if err != nil {
					b.Fatal(err)
				}
				items := make([]*model.Item, tc.items)
				for i := range items {
					items[i] = model.NewItem("ironSword")
				}
				raw, err := json.Marshal(map[string]any{"items": items})
				if err != nil {
					b.Fatal(err)
				}
				state.Players[id.String()]["bank"] = snapshot.Component{Version: 1, Data: raw}
				if err := g.RestoreSnapshot(encodeState(b, state)); err != nil {
					b.Fatal(err)
				}
			}
			co := NewCoordinator(g, p)
			measure := func(b *testing.B) {
				if err := co.Save(ctx); err != nil {
					b.Fatal(err)
				}
				b.ReportAllocs()
				for b.Loop() {
					if err := co.Save(ctx); err != nil {
						b.Fatal(err)
					}
				}
			}
			b.Run("offline", measure)
			g.HandleRegister("client", id, "Player")
			b.Run("one-online", measure)
		})
	}
}
