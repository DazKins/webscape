package component

import (
	"bytes"
	"encoding/json"
	"fmt"
	"webscape/server/math"
)

const ComponentIdAggressive = ComponentId("aggressive")

// CAggressive is authored NPC behavior; combat state remains the replicated truth.
type CAggressive struct {
	Radius      int       `json:"radius"`
	LeashRadius int       `json:"leashRadius"`
	Origin      math.Vec2 `json:"-"`
	Returning   bool      `json:"-"`
	Engaged     bool      `json:"-"`
}

func (*CAggressive) GetId() ComponentId { return ComponentIdAggressive }
func ParseAggressive(raw any) (*CAggressive, error) {
	data, err := json.Marshal(raw)
	if err != nil {
		return nil, err
	}
	c := &CAggressive{}
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(c); err != nil {
		return nil, err
	}
	if c.Radius < 1 || c.Radius > 16 || c.LeashRadius < c.Radius || c.LeashRadius > 32 {
		return nil, fmt.Errorf("aggressive requires radius 1–16 and leashRadius between radius and 32")
	}
	return c, nil
}
