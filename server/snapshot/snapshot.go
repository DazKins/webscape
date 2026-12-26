// Package snapshot defines the versioned player-save envelope shared by game and storage.
package snapshot

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"

	"github.com/google/uuid"
)

type Component struct {
	Version int             `json:"version"`
	Data    json.RawMessage `json:"data"`
}
type State struct {
	Version int                             `json:"version"`
	Players map[string]map[string]Component `json:"players"`
}

// Cursor identifies a single in-memory capture by pointer identity. A store
// returns it to the source only after committing that capture. Nonzero size
// ensures that two live cursors always have distinct addresses.
type Cursor struct{ _ byte }

// Decode accepts the current player-only save contract.
func Decode(data []byte) (State, error) {
	var state State
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&state); err != nil {
		return State{}, fmt.Errorf("decode player save: %w", err)
	}
	if err := decoder.Decode(new(any)); err != io.EOF {
		return State{}, fmt.Errorf("trailing save data")
	}
	if err := state.Validate(); err != nil {
		return State{}, err
	}
	return state, nil
}

// Validate checks the save envelope for both decoded and in-memory checkpoints.
func (state State) Validate() error {
	if state.Version != 2 {
		return fmt.Errorf("unsupported player save version %d", state.Version)
	}
	if state.Players == nil {
		return fmt.Errorf("invalid player save")
	}
	for id, components := range state.Players {
		parsed, err := uuid.Parse(id)
		if err != nil || parsed == uuid.Nil || parsed.String() != id {
			return fmt.Errorf("invalid player id %q", id)
		}
		if _, ok := components["player"]; !ok {
			return fmt.Errorf("saved record has no player component")
		}
		for key, c := range components {
			if key == "" || c.Version < 1 || !json.Valid(c.Data) || bytes.Equal(bytes.TrimSpace(c.Data), []byte("null")) {
				return fmt.Errorf("invalid saved component %q", key)
			}
		}
	}
	return nil
}
