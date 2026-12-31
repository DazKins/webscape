package message

import "webscape/server/game/world"

type atlasMap struct {
	ID        string          `json:"id"`
	Name      string          `json:"name"`
	Regions   []atlasRegion   `json:"regions"`
	Landmarks []atlasLandmark `json:"landmarks"`
}

type atlasRegion struct {
	world.ChunkCoord
	Name   string `json:"name"`
	Pixels string `json:"pixels"`
}

type atlasLandmark struct {
	positionData
	Kind        string `json:"kind"`
	Name        string `json:"name"`
	Destination string `json:"destination,omitempty"`
}

// The atlas is a public illustration, independent of the interest set. A player
// underground can also consult the surface chart, including after reconnecting.
func worldAtlas(w *world.World) []atlasMap {
	maps := []atlasMap{illustrate(w)}
	if surface := w.Maps["overworld"]; surface != nil && surface != w {
		maps = append(maps, illustrate(surface))
	}
	return maps
}

// One palette character per tile, row-major. No live entities, loot, heights,
// collision arrays or spawn templates are part of this projection.
var mapColors = map[string]byte{
	"grass": 'g', "grassShort": 'g', "grassLong": 'G', "meadow": 'm', "road": 'r',
	"water": 'w', "dirt": 'd', "stone": 's', "snow": 'i', "clay": 'c', "sand": 'a',
	"shale": 'h', "planks": 'p',
}

func illustrate(w *world.World) atlasMap {
	chart := atlasMap{ID: w.MapID, Name: w.DisplayName, Landmarks: []atlasLandmark{}}
	width := w.GetChunkSize().X
	pixels := map[world.ChunkCoord][]byte{}
	for _, coord := range w.SortedChunkCoords() {
		chunk, _ := w.GetChunk(coord)
		image := make([]byte, len(chunk.Terrain))
		for i, t := range chunk.Terrain {
			shade := mapColors[t]
			if shade == 0 {
				shade = 'g'
			}
			if chunk.Blockers[i] && t != "water" {
				shade = 'x'
			}
			image[i] = shade
		}
		for _, wall := range chunk.Walls {
			image[wall.Y*width+wall.X] = 'b'
		}
		pixels[chunk.Coordinate] = image
		name := chunk.DisplayName
		if name == "" {
			name = chunk.Id
		}
		chart.Regions = append(chart.Regions, atlasRegion{ChunkCoord: chunk.Coordinate, Name: name})
	}
	for _, e := range w.GetEntities() {
		c := e.Components
		pos := e.Position()
		render, _ := c["renderable"].(map[string]any)
		switch render["type"] {
		case "tree", "fir", "maple", "palm":
			coord, local := w.GlobalToChunk(pos.X, pos.Y)
			pixels[coord][local.Y*width+local.X] = 't'
		}
		meta, _ := c["metadata"].(map[string]any)
		name, _ := meta["name"].(string)
		point := atlasLandmark{positionData: positionData{X: pos.X, Y: pos.Y}, Name: name}
		switch {
		case c["portal"] != nil:
			portal, _ := c["portal"].(map[string]any)
			point.Kind = "gate"
			point.Destination, _ = portal["mapId"].(string)
		case c["shop"] != nil:
			point.Kind = "shop"
		case c["banker"] != nil:
			point.Kind = "bank"
		case c["fishable"] != nil:
			point.Kind = "fish"
		case c["conversation"] != nil && render["type"] == "human":
			point.Kind = "talk"
		default:
			continue
		}
		chart.Landmarks = append(chart.Landmarks, point)
	}
	for i, region := range chart.Regions {
		chart.Regions[i].Pixels = string(pixels[region.ChunkCoord])
	}
	return chart
}
