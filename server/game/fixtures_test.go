package game

import (
	"io/fs"
	"testing"
	"webscape/server/game/component"
	"webscape/server/game/model"
	"webscape/server/game/world"
)

func loadInterestWorld(t *testing.T) *world.World {
	t.Helper()
	return loadTestWorld(t, interestWorldFS())
}

func loadTestWorld(t *testing.T, gameFS fs.FS) *world.World {
	t.Helper()
	loaded, err := world.LoadFromGameFS(gameFS)
	if err != nil {
		t.Fatalf("LoadFromGameFS: %v", err)
	}
	return loaded
}

func requireFixtureEntity(t *testing.T, game *Game, componentId component.ComponentId) model.EntityId {
	t.Helper()
	id, ok := firstEntityWithComponent(game, componentId)
	if !ok {
		t.Fatalf("no entity with component %q was loaded", componentId)
	}
	return id
}
