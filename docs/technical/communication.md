# Client/server communication

The Go server is authoritative, and the playable client communicates with it through `/ws`. Gameplay traffic follows three deliberately separate patterns:

| Flow | Purpose | Examples | Delivery semantics |
| --- | --- | --- | --- |
| Client → server commands | Express player intent for the server to validate and execute | `move`, `chat`, `interact`, `equip` | A request, never authoritative state or proof that an outcome occurred |
| Server → client state | Replicate the current authoritative truth | `world`, `chunkUpdate`, `gameUpdate` component deltas | Per-client and interest-filtered; reconnect and interest re-entry reconstruct current state |
| Server → client events | Notify eligible clients that something happened once | `chatMessage`, `combatResolved` | Stateless and not replayed; the client owns presentation and expiry |

Commands use `{ "type": ..., "data": ... }`. Server messages use `{ "metadata": { "type": ..., "time": ... }, "data": ... }`.

By default, authenticated sockets receive a public observer stream before registration.
Clients ready to send `register` on open can use `/ws?register=immediate` to skip that
stream. Session checks and command validation still apply. A failed registration
can be retried on the same socket. On success the server sends `registered`,
`world`, `chunkUpdate`, then the player's first `gameUpdate` in the destination map.

On each 500 ms game tick, the server runs its ECS systems and then synchronizes every active stream's visible chunks and entities. Each stream receives `gameUpdate` with `serverTick`, even when `entities` is an empty array. The entity array contains only changed serializable components. A `null` component value removes it. If a fact must survive reconnect or interest re-entry—position, health, inventory, quest progress, whether a door is open—it belongs in replicated state.

Each loaded chunk in `chunkUpdate` can include `blockedTiles`, the row-major indices of blocked terrain. An omitted list means no terrain blockers. The client combines these indices with walls and current entity footprints for movement targeting. The server validates destinations and finds routes.

Inventory rearranging uses optimistic presentation. The client sends `inventoryMove`
with `{itemId, slot, sequence}` and immediately previews moves and swaps over its
confirmed inventory. Each `gameUpdate` includes the connection-scoped
`inventoryMoveSequence`: the highest processed request, including gameplay
rejections. This acknowledgement accompanies the same tick’s authoritative state,
even when no components changed. The client removes acknowledged predictions and
reapplies newer requests; stack quantities and merging await server confirmation.
Disconnect clears pending moves and resets the sequence. Acknowledgements live in
connection state, not ECS components or player saves.

The `world.atlas` field contains a public chart for the current map followed by the overworld when underground. A region has a chunk coordinate, display name and a row-major string of palette characters, one per tile. The palette lives in `server/message/atlas.go` and `client/game/world/atlas.ts`. Landmark coordinates mark authored locations, so a wandering shopkeeper can move a few tiles from the symbol. Live entities, loot and interaction state still use interest-filtered updates. Waypoints stay on the client.

The initial `world` metadata includes `dayCycle: { dayTicks: 1200, cycleTicks: 2400 }` and `tickIntervalMs`. Clients derive the global day/night phase and countdown from confirmed `gameUpdate.serverTick` values. Sky, lighting, and the minimap dial interpolate only within the current tick and stop before the next unconfirmed tick if updates stall. No client clock can advance authoritative game time.

One-shot occurrences use the server's typed domain-event dispatcher instead. Registered subscribers can independently advance quests or project a safe event DTO to interested clients. Client events are sent after that tick's state deltas, so rendering reacts to the latest authoritative state. Chat bubbles, hit splats, and transient combat animations are client-owned effects. Ongoing fishing and woodcutting animations are selected from their replicated phase and phase-start tick.

Internal domain events and WebSocket messages are intentionally different contracts: the server explicitly chooses recipients and maps approved fields into a wire DTO. Events are not replayed after a disconnect. Specialized `conversation` and `questCompleted` notifications are also non-state messages, although they currently use their own targeted flows. Session-control responses such as `registered` and `registrationFailed` handle connection setup rather than gameplay state.

## Map transfers

State envelopes also carry a `streamId` when a world stream has been rotated.
The client echoes the current value on commands; an omitted initial value is the
empty string. Server handlers validate it under the simulation mutex, preventing
old movement or interactions from reaching a new map. A transfer sends `world`
(with `mapId`, `displayName`, and opaque `instanceId`), then `chunkUpdate`, then a
complete `gameUpdate` baseline. It preserves registration and player identity.
Old queued events for the transferring client are discarded. See
[Maps and instances](instances.md) for content and lifecycle behavior.
