package main

import (
	"context"
	"log"
	"os"
	"os/signal"
	"syscall"
	"time"
	"webscape/server"
	"webscape/server/config"
	"webscape/server/game/world"
)

func main() {
	configPath := os.Getenv("WEBSCAPE_CONFIG")
	if configPath == "" {
		configPath = "config.json"
	}
	runtimeConfig, err := config.LoadFromFile(configPath)
	if err != nil {
		log.Fatal(err)
	}
	log.Printf("Using startup config %q", configPath)

	gameWorld, err := world.LoadFromGameFolder(runtimeConfig.Game.Folder)
	if err != nil {
		log.Fatal(err)
	}
	log.Printf("Using game folder %q", runtimeConfig.Game.Folder)
	clientFolderInfo, err := os.Stat(runtimeConfig.Client.Folder)
	if err != nil {
		log.Fatalf("read client folder %q: %v", runtimeConfig.Client.Folder, err)
	}
	if !clientFolderInfo.IsDir() {
		log.Fatalf("client folder %q is not a directory", runtimeConfig.Client.Folder)
	}
	log.Printf("Using client folder %q", runtimeConfig.Client.Folder)

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	if err := server.StartWithInstances(
		ctx,
		os.DirFS(runtimeConfig.Client.Folder),
		gameWorld,
		runtimeConfig.Server.Address,
		runtimeConfig.Streaming.ChunkRadius,
		time.Duration(runtimeConfig.Server.TickIntervalMs)*time.Millisecond,
		runtimeConfig.Server.DevMode,
		runtimeConfig.Persistence,
		runtimeConfig.Auth,
		runtimeConfig.AdminCommands,
		runtimeConfig.Instances,
		runtimeConfig.Server.Connections,
	); err != nil {
		log.Fatal(err)
	}
}
