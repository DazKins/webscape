package component

const ComponentIdMapLocation = ComponentId("maplocation")

// CMapLocation is server-only durable location metadata. Temporary instance IDs are never saved.
type CMapLocation struct {
	MapID string `json:"mapId"`
}

func (*CMapLocation) GetId() ComponentId              { return ComponentIdMapLocation }
func (c *CMapLocation) Save() (SavedComponent, error) { return marshalSaved(c) }
func init() {
	registerComponentRestore(ComponentIdMapLocation, 1, func(saved SavedComponent) (Component, error) {
		c := &CMapLocation{}
		err := decodeSaved(saved.Data, c)
		return c, err
	})
}
