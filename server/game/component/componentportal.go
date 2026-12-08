package component

import (
	"bytes"
	"encoding/json"
	"fmt"
	"webscape/server/math"
	"webscape/server/util"
)

const ComponentIdPortal = ComponentId("portal")
const ComponentIdRequiresDefeated = ComponentId("requiresdefeated")
const InteractionOptionTravel = InteractionOption("travel")

type CPortal struct {
	Mode      string     `json:"mode"`
	Approach  *math.Vec2 `json:"approach,omitempty"`
	MapID     string     `json:"mapId,omitempty"`
	ArrivalID string     `json:"arrivalId,omitempty"`
}

func (*CPortal) GetId() ComponentId     { return ComponentIdPortal }
func (c *CPortal) Serialize() util.Json { return util.JObject{"mode": util.JString(c.Mode)} }
func ParsePortal(raw any) (*CPortal, error) {
	data, err := json.Marshal(raw)
	if err != nil {
		return nil, err
	}
	c := &CPortal{}
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(c); err != nil {
		return nil, err
	}
	if c.Mode != "return" && c.Mode != "shared" && c.Mode != "newInstance" {
		return nil, fmt.Errorf("portal mode must be shared, newInstance, or return")
	}
	if c.Mode != "return" && (c.MapID == "" || c.ArrivalID == "") {
		return nil, fmt.Errorf("portal requires mapId and arrivalId")
	}
	fields, _ := raw.(map[string]any)
	if approach, exists := fields["approach"]; exists {
		offset, ok := approach.(map[string]any)
		if !ok || offset["x"] == nil || offset["y"] == nil {
			return nil, fmt.Errorf("portal approach requires integer x and y")
		}
	}
	_, hasMap := fields["mapId"]
	_, hasArrival := fields["arrivalId"]
	if c.Mode == "return" && (hasMap || hasArrival) {
		return nil, fmt.Errorf("return portal cannot specify a destination")
	}
	return c, nil
}

// CRequiresDefeated is a reusable interaction condition, independent of instances.
type CRequiresDefeated struct {
	EntityID  string `json:"entityId"`
	Satisfied bool   `json:"-"`
}

func (*CRequiresDefeated) GetId() ComponentId { return ComponentIdRequiresDefeated }
func (c *CRequiresDefeated) Serialize() util.Json {
	return util.JObject{"satisfied": util.JBool(c.Satisfied)}
}
func ParseRequiresDefeated(raw any) (*CRequiresDefeated, error) {
	data, err := json.Marshal(raw)
	if err != nil {
		return nil, err
	}
	c := &CRequiresDefeated{}
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(c); err != nil {
		return nil, err
	}
	if c.EntityID == "" {
		return nil, fmt.Errorf("requiresDefeated.entityId is required")
	}
	return c, nil
}
