package system

import (
	"webscape/server/game/component"
	"webscape/server/game/model"
)

type socialParticipant struct{ Actor, Target model.EntityId }

// Social interactions keep participants still and facing one another.
func socialParticipants(manager *component.ComponentManager) []socialParticipant {
	result := []socialParticipant{}
	for _, id := range []component.ComponentId{component.ComponentIdActiveConversation, component.ComponentIdTrading, component.ComponentIdBanking} {
		for actor, value := range manager.GetComponent(id) {
			target := value.(interface{ GetTargetEntityId() model.EntityId }).GetTargetEntityId()
			result = append(result, socialParticipant{Actor: actor, Target: target})
		}
	}
	return result
}

func socialParticipantIds(manager *component.ComponentManager) map[model.EntityId]bool {
	pairs := socialParticipants(manager)
	if len(pairs) == 0 {
		return nil
	}
	ids := make(map[model.EntityId]bool, 2*len(pairs))
	for _, pair := range pairs {
		ids[pair.Actor] = true
		ids[pair.Target] = true
	}
	return ids
}
