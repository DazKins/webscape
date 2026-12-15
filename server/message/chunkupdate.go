package message

import "webscape/server/game/world"

type chunkLoadData struct {
	Coordinate   world.ChunkCoord  `json:"coordinate"`
	Terrain      []string          `json:"terrain"`
	Heights      []int             `json:"heights"`
	BlockedTiles []int             `json:"blockedTiles,omitempty"`
	Walls        []world.WorldWall `json:"walls"`
}

type chunkUpdateData struct {
	Load   []chunkLoadData    `json:"load"`
	Unload []world.ChunkCoord `json:"unload"`
}

func NewChunkUpdateMessage(load []world.Chunk, unload []world.ChunkCoord) Message {
	loads := make([]chunkLoadData, len(load))
	for index, chunk := range load {
		data := chunkLoadData{Coordinate: chunk.Coordinate, Terrain: chunk.Terrain, Heights: chunk.Heights, Walls: chunk.Walls}
		// Only send row-major indices of blocked terrain. Walls already have coordinates.
		for tile, blocked := range chunk.Blockers {
			if blocked {
				data.BlockedTiles = append(data.BlockedTiles, tile)
			}
		}
		loads[index] = data
	}
	return newMessage(MessageTypeChunkUpdate, chunkUpdateData{Load: loads, Unload: unload})
}
