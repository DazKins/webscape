# Maps and instances

Maps are authored content. Instances are running copies of maps. The overworld
and other shared maps each have one permanent instance; `newInstance` portals
create a fresh private copy for each solo player.

Projects can replace `files.chunks` with named maps in `game.json`:

```json
"maps": {
  "overworld": { "displayName": "Willowbrook", "chunks": ["chunks/starter.json"] },
  "old-mine": { "displayName": "The Old Mine", "environment": "dungeon", "chunks": ["maps/old-mine/workings.json"] }
}
```

Keep conversations and quests in `files`. Maps share the project's chunk size
and registries. Each map requires one `playerSpawn`; chunk coordinates and entity
IDs are unique within that map. Older projects using only `files.chunks` still
load as the overworld. Paths are relative to the project root.

Map `environment` defaults to `outdoor`, which follows the global day cycle.
Use `dungeon` for dim ambient light, no sunlight, close dark fog, and always-lit
lamps. The server sends this setting in world metadata on entry and reconnect;
the client restores the destination's environment on every map change. Fog depth
adjusts to the camera so the player stays clear when zooming or orbiting. Place
`lantern` entities along routes and near interactions; the nearest eight sources
provide local light from a fixed pool. The editor exposes Environment per map.

Add a `portal` component to a normal positioned/rendered entity:

```json
"portal": { "mode": "newInstance", "mapId": "old-mine", "arrivalId": "entrance" }
```

Use `mode: "shared"` to enter the shared copy instead. The destination entity
has the matching authored ID, a `position`, and `"arrival": {}`. Arrival markers
are not live entities. `"portal": { "mode": "return" }` returns the player to
the map and position from which they entered. Use explicit shared-map portals
when a permanent doorway should always lead to a particular place.

Monsters, spawners, chests, and loot are ordinary authored content. The optional
`"requiresDefeated": { "entityId": "mine_warden" }` component disables an
entity's actions until that directly authored health entity dies. Its menu stays visible; attempts explain the prerequisite. It works
in any map, independently of instance lifecycle; it does not gate whole rooms.

The editor's Map selector keeps chunk grids separate and allows creation of named
maps. Edit portal, arrival, and condition components through the existing entity
component JSON editor. References and blocked arrivals are validated before save.

## Runtime and saves

Each simulation owns its ECS, spatial index, systems, and events. The root `Game`
coordinates these simulations under one mutex and tick loop. Every instance uses
the same global tick. Mutable authored component and spawner data is copied for
each instance.

Transfers preserve the player's identity and items, cancel local activities and
incoming combat, and reset the client's world stream. Wire envelopes carry
`streamId`; the client echoes it on commands. Transfers rotate it so old movement
and interactions cannot affect the destination. World metadata precedes chunks
and the complete state snapshot, and subsequent ticks use the existing deltas.

Private solo instances are destroyed when the player leaves or dies. Death
restores health/mana and returns to the entrance. Shared instances remain active.
Disconnected players are removed from simulation; their private instance keeps
running for the configured grace period:

```json
"instances": { "reconnectGraceSeconds": 120 }
```

This setting belongs in root runtime `config.json`, defaults to 120, and accepts
0–86400 seconds. Reconnection before expiry restores the same run. After expiry,
the offline player returns to the entrance and the instance is removed.

Snapshots still persist only players. Shared-map locations survive restart.
Players inside private instances are saved at their return location without
changing their live position. Private runs do not survive restart. Item durability
follows the existing committed-checkpoint guarantee; guests are not persisted.

## Test dungeon

The Hollow Lantern Mine entrance is at overworld `(44, -15)` on Lantern Ridge, northeast of town via the east meadow trail. Signs in town and on the ridge
point the way; Surveyor Nell explains the expedition inside.
Two chunks contain connected excavations, supply stores, poachers, an endlessly
respawning rat nest, a flooded pump room, optional records and caches, and Garrick,
the Hollow Warden. Defeating him unlocks a normal one-time chest containing a coat
of mail and the escape passage. The entrance always permits retreat.

The map is an integration fixture and playable starting point. A 15–20 minute
completion time still requires player balance testing.

Nameplates are reserved for distinct animate characters such as Nell and Garrick.
Scenery and repetitive mobs retain interaction names without `metadata.named`.
Signs use `renderable.type: "sign"`; cave portals use `"caveEntrance"` with a
2 × 2 metadata footprint.


Portal `approach: { "x": 1, "y": 2 }` is an optional tile offset from the
entity position. It must be walkable and immediately beside the footprint; both
pathing and travel execution use that exact tile. The 2×2 cave uses this offset
to enter through its south-facing mouth. Return travel remembers this landing.

Signs use `conversation: { "conversationId": "mine_notice", "interaction": "read" }`.
Other conversations default to `talk`. The same conversation UI and event IDs
serve both actions.

Dungeon combatants have `aggressive: { "radius": 5, "leashRadius": 9 }`. They
acquire living players in line of sight, retain their target during combat, and
return to their authored/spawn origin when the target dies, leaves, or exceeds
the leash. This is optional NPC behavior, so town characters remain peaceful.

On each world replacement the client covers the scene before clearing it,
blocks movement/interaction input, and waits for the first entity snapshot,
all queued terrain builds, and all streamed entity renderers. After rendering
the completed scene, it fades the cover out. Disconnect clears the cover;
terrain construction failures show a reconnect message rather than blank land.
