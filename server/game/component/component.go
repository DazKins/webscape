package component

import "webscape/server/util"

type ComponentId string

func (c ComponentId) String() string {
	return string(c)
}

type Component interface {
	GetId() ComponentId
}

type SerializeableComponent interface {
	Serialize() util.Json
}

// SnapshotMatcher lets frequently replicated components compare their fields
// with an immutable client baseline before allocating another JSON object.
// MatchesSnapshot must agree with util.JsonEqual(previous, c.Serialize()).
type SnapshotMatcher interface {
	MatchesSnapshot(previous util.Json) bool
}
