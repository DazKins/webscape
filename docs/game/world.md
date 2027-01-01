# Willowbrook and the outer roads

Hold **↑** or **↓** to raise or lower the camera. On mobile, swipe up or down over the world. Lowering the camera zooms in slightly. Use **←** and **→** or swipe sideways to rotate around your character.

Click or tap the minimap to turn the camera and compass north. Scroll over the minimap to zoom in or out.

Press **M** or tap the folded map beside the minimap to open the world map. North stays at the top. A blue dot with a pulsing ring marks your position. Drag to pan, zoom in for people and services, or choose a destination by name. **M** or **Escape** closes the map. The game keeps running while you read it.

Tap a location to set a gold waypoint. If the waypoint is out of range, a diamond on the rim of the minimap points toward it. Tap the gold diamond on the world map or the waypoint in the footer to clear it.

![The blue player marker in Willowbrook Village and a gold waypoint to the east](world-map.jpg)

The overworld has 27 regions. Each uses a 32 × 32 tile grid. The coordinates below identify regions, while the map footer shows individual tile coordinates.

| Route from Willowbrook | What to look for |
| --- | --- |
| West through Willow Wood | **Amberfold** (−2, 0) has a bell, orchard, bakery and market. Talk to Wren the Courier in the starting square before leaving to pick up *Better Late*. Go north through Honeybank to Mirror Lake or south to the fishing platforms in Wickwater Fen. |
| North past the bank | Turn west at the Belltops for **Frostwick** (−1, −2). Tove knows what went wrong with the winter bell. The eastern snow road crosses White Spine to the Sun Kilns and Prism Field. |
| East through Eastwatch | At Eastgate Toll, take the northern road to the spring in Saffron Cut, then turn east for **Cinderstep** (3, −1). Farah and Dima sell supplies. Far Plaza provides another approach, with the occupied fort of Redwatch to its south. |
| South to the sea | **Saltmere** (0, 1) sits between Reed Delta and Shell Strand. Ask Lin Farshore about *Two Lights* on the main pier. The boardwalks connect Beacon Isle to the Oyster Beds in the west and Choir Reef in the east. |

## Underground

Every dungeon has two regions. Entering creates a fresh instance. The entrance remains available for retreat. Defeating the boss opens the reward chest and the second exit. Switch between the dungeon and overworld maps to see where you entered.

| Entrance | Inside |
| --- | --- |
| Lantern Ridge | Hollow Lantern Mine, where Garrick guards the depths beyond the workings. |
| The Belltops | Bell Vaults. Two aisles lead past the vestry to Edric and the avalanche bell. |
| The Sun Kilns | Glassworks. Follow the upper or lower gallery east and circle the Court of Mirrors to reach Vesra. |
| Choir Reef | Drowned Choir. Cross the cistern on timber walkways and follow the northern passage to Marro in the Sunken Nave. |

## Starting area

A village square, a western forest, and eastern training grounds, using 32 × 32 chunks. The default arrival is (15, 18), beside the village guide and DazKins. North is decreasing world Y. The road at Y 14–16 joins all three districts; the road continues to Eastgate Toll and Far Plaza.

| District | Places and people |
| --- | --- |
| Willowbrook (0, 0) | Founders fountain and lantern-lined square; Mara’s Trail Supplies northwest; Ember & Iron northeast; Copper Kettle southwest; Lantern Archive southeast. Nessa teaches fishing beside the northern pond; Sage Lumen teaches magic outside the archive. |
| Willow Wood (-1, 0) | Rowan teaches woodcutting beside the road. Old Fen lives in the lodge to the north. A winding trail leads to a fishing pool and ruined shrine, with a wood rat near the road. |
| Eastwatch (1, 0) | Tamsin’s Bent Bow and the training yard north of the road, with Iris (ranged) and Captain Ash (melee). Field rats are the easiest opponents; quarry rats south of the road are tougher. Armed outlaws occupy the southeastern watchhouse. |

Terrain ranges from height 0 in the quarry to 10 on the wooded ridges. The village square sits at height 4, with a lower pond and inn, a raised forge and archive, and level building floors. The training yard overlooks the quarry; the abandoned watchhouse occupies a higher ridge. Both fishing pools and their immediate banks are level. Hills taper through the western edge of Eastgate Toll so chunk transitions remain continuous.

Several village NPCs wander within small areas around their authored positions. Shopkeepers, Fen, and Nessa stay within one tile; most tutors and guides roam within two, while DazKins can patrol three tiles. Initial walk timers are staggered, and the existing movement system pauses NPCs during conversations and trading.

Each tutor visibly carries the appropriate tool or weapon. Tutor conversations explain existing mechanics, supplies, and nearby practice locations; they do not award skill levels or claim an unimplemented XP system. Shops have distinct inventories and buyback prices. Decorative archery targets are scenery; field rats are the live practice targets.

Buildings use open-top wall outlines so interiors stay visible, with working doors, furniture, and loot. Most supply chests deplete once per world lifetime. The wayfarer key chest stays repeatable so subsequent players can complete DazKins’ errand. The existing quest and conversation event ids are preserved: accept the errand in the square, collect the key inside Rowan’s Lodge, then defeat a rat and return to DazKins for the Ancient Scroll. Killing the rat advances to the return objective; speaking to DazKins afterward completes the quest.

## Related documentation

- [Character bible](characters/index.md)
- [World content implementation](../technical/world-content.md): authored equipment and validation.
- [Game project manifest](../../game-project/game.json): the content files loaded by the game.
