// Package persistence stores versioned player records. Component payloads remain
// opaque; gameplay codecs and validation live in the game package.
package persistence

import (
	"context"
	"sync"
	"webscape/server/snapshot"
)

type Store interface {
	// Load returns nil when this world has never been saved.
	Load(context.Context) ([]byte, error)
	Save(context.Context, []byte) error
	Close(context.Context) error
}

type Source interface{ Snapshot() ([]byte, error) }

// Only use incremental captures with a store that preserves omitted players.
// Each capture transfers ownership of its component payloads to the store.
type checkpointSource interface {
	Checkpoint(*snapshot.Cursor) (snapshot.State, *snapshot.Cursor, error)
}

type checkpointStore interface {
	saveCheckpoint(context.Context, checkpointSource) error
}

// Coordinator serializes capture AND save, so concurrent tick/disconnect saves
// cannot commit an older snapshot over a newer one. No game lock covers DB I/O.
type Coordinator struct {
	mu     sync.Mutex
	source Source
	store  Store
}

func NewCoordinator(source Source, store Store) *Coordinator {
	return &Coordinator{source: source, store: store}
}

func (c *Coordinator) Save(ctx context.Context) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	if source, ok := c.source.(checkpointSource); ok {
		if store, ok := c.store.(checkpointStore); ok {
			return store.saveCheckpoint(ctx, source)
		}
	}
	data, err := c.source.Snapshot()
	if err != nil {
		return err
	}
	return c.store.Save(ctx, data)
}
