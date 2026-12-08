package component

import "testing"

func TestAggressiveValidation(t *testing.T) {
	for _, tc := range []struct {
		value any
		valid bool
	}{
		{map[string]any{"radius": 4, "leashRadius": 9}, true},
		{map[string]any{"radius": 0, "leashRadius": 9}, false},
		{map[string]any{"radius": 5, "leashRadius": 4}, false},
		{map[string]any{"radius": 5, "leashRadius": 33}, false},
		{map[string]any{"radius": 4.5, "leashRadius": 9}, false},
		{map[string]any{"radius": 4, "leashRadius": 9, "unknown": true}, false},
	} {
		_, err := ParseAggressive(tc.value)
		if (err == nil) != tc.valid {
			t.Errorf("%v: error %v, valid %v", tc.value, err, tc.valid)
		}
	}
}

func TestPortalApproachRejectsIncompleteOrFractionalCoordinates(t *testing.T) {
	for _, offset := range []any{nil, map[string]any{"x": 1}, map[string]any{"x": 1, "y": 1.5}, map[string]any{"x": 1, "y": 2, "z": 0}} {
		if _, err := ParsePortal(map[string]any{"mode": "return", "approach": offset}); err == nil {
			t.Errorf("accepted approach %v", offset)
		}
	}
}
