package message

import (
	"time"
	"webscape/server/game/gametime"
	"webscape/server/game/world"
)

type worldData struct {
	Atlas          []atlasMap       `json:"atlas"`
	MapID          string           `json:"mapId"`
	DisplayName    string           `json:"displayName"`
	Environment    string           `json:"environment"`
	InstanceID     string           `json:"instanceId"`
	TickIntervalMs int64            `json:"tickIntervalMs"`
	DayCycle       dayCycleData     `json:"dayCycle"`
	ChunkSize      world.ChunkCoord `json:"chunkSize"`
	PlayerSpawn    positionData     `json:"playerSpawn"`
	Quests         []questData      `json:"quests"`
}

type dayCycleData struct {
	DayTicks   uint64 `json:"dayTicks"`
	CycleTicks uint64 `json:"cycleTicks"`
}

type positionData struct {
	X int `json:"x"`
	Y int `json:"y"`
}

type questData struct {
	Id           string           `json:"id"`
	DisplayName  string           `json:"displayName,omitempty"`
	Description  string           `json:"description,omitempty"`
	StartEventId string           `json:"startEventId,omitempty"`
	Steps        []questStepData  `json:"steps"`
	Rewards      questRewardsData `json:"rewards"`
}

type questStepData struct {
	Id          string               `json:"id"`
	Description string               `json:"description"`
	Requirement questRequirementData `json:"requirement"`
}

type questRequirementData struct {
	EventId string `json:"eventId"`
	Count   int    `json:"count"`
}

type questRewardsData struct {
	Items []questRewardItemData `json:"items"`
}

type questRewardItemData struct {
	DefinitionID string `json:"definitionId"`
	Name         string `json:"name"`
	Type         string `json:"type"`
	Count        int    `json:"count"`
}

func NewWorldMessage(world *world.World, intervals ...time.Duration) Message {
	interval := 500 * time.Millisecond
	if len(intervals) > 0 {
		interval = intervals[0]
	}
	playerSpawn := world.GetPlayerSpawn()
	return newMessage(
		MessageTypeWorld,
		worldData{
			Atlas:          worldAtlas(world),
			Environment:    world.Environment,
			TickIntervalMs: interval.Milliseconds(),
			DayCycle:       dayCycleData{DayTicks: gametime.DayTicks, CycleTicks: gametime.CycleTicks},
			ChunkSize:      world.GetChunkSize(),
			PlayerSpawn:    positionData{X: playerSpawn.X, Y: playerSpawn.Y},
			Quests:         serializeQuests(world.GetQuestRegistry().All()),
		},
	)
}

func serializeQuests(quests []world.Quest) []questData {
	result := make([]questData, len(quests))
	for i, quest := range quests {
		steps := make([]questStepData, len(quest.Steps))
		for stepIndex, step := range quest.Steps {
			steps[stepIndex] = questStepData{
				Id:          step.Id,
				Description: step.Description,
				Requirement: questRequirementData{
					EventId: step.Requirement.EventId,
					Count:   step.Requirement.Count,
				},
			}
		}
		result[i] = questData{
			Id:           quest.Id,
			DisplayName:  quest.DisplayName,
			Description:  quest.Description,
			StartEventId: quest.StartEventId,
			Steps:        steps,
			Rewards: questRewardsData{
				Items: serializeQuestRewardItems(quest.Rewards.Items),
			},
		}
	}
	return result
}

func serializeQuestRewardItems(items []world.QuestRewardItem) []questRewardItemData {
	result := make([]questRewardItemData, len(items))
	for i, item := range items {
		result[i] = questRewardItemData{
			DefinitionID: item.DefinitionID,
			Name:         item.Name(),
			Type:         item.Type(),
			Count:        item.Count,
		}
	}
	return result
}

func NewInstanceWorldMessage(w *world.World, interval time.Duration, instanceID string) Message {
	msg := NewWorldMessage(w, interval)
	data := msg.Data.(worldData)
	data.MapID, data.DisplayName, data.InstanceID = w.MapID, w.DisplayName, instanceID
	msg.Data = data
	return msg
}
