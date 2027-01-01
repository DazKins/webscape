package game

import (
	"sync"
	"testing"
	"webscape/server/game/model"
	"webscape/server/message"
)

func TestCommandsCanRunConcurrentlyWithUpdates(t *testing.T) {
	game := NewGameWithWorldAndChunkRadius(loadInterestWorld(t), 0)
	game.RegisterSender(func(string, message.Message) {})
	game.HandleRegister("client", model.NewEntityId(), "player")

	start := make(chan struct{})
	var workers sync.WaitGroup
	workers.Add(2)
	go func() {
		defer workers.Done()
		<-start
		for range 100 {
			game.HandleMove("client", 1, 1)
		}
	}()
	go func() {
		defer workers.Done()
		<-start
		for range 100 {
			game.update()
		}
	}()

	close(start)
	workers.Wait()
}
