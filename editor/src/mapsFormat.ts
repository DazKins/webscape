import { projectMaps, type GameProject } from "./gameProject";
import { isObject, type ValidationResult } from "./formatUtils";
import { entityPosition, entitySize, type WorldFormat } from "./worldFormat";

export function validateMapLinks(project: GameProject, worlds: Record<string, WorldFormat>): ValidationResult {
  const errors: string[] = [];
  const maps = projectMaps(project);
  for (const [mapId, map] of Object.entries(maps)) {
    const entities = map.chunks.flatMap(path => worlds[path]?.entities ?? []);
    for (const path of map.chunks) {
      const world = worlds[path];
      if (!world) { errors.push(`map ${mapId}: missing chunk ${path}`); continue; }
      for (const entity of world.entities) {
        const { portal, requiresDefeated } = entity.components;
        const label = `${mapId}: ${entity.id}`;
        if ("arrival" in entity.components && (!isObject(entity.components.arrival) || Object.keys(entity.components.arrival).length)) errors.push(`${label}: arrival must be an empty object`);
        if (portal !== undefined) {
          if (!isObject(portal) || !["shared", "newInstance", "return"].includes(String(portal.mode))) {
            errors.push(`${label}: portal mode must be shared, newInstance, or return`);
          } else if (Object.keys(portal).some(key => !["mode", "mapId", "arrivalId", "approach"].includes(key))) {
            errors.push(`${label}: unknown portal field`);
          } else if (portal.mode === "return") {
            if (portal.mapId !== undefined || portal.arrivalId !== undefined) errors.push(`${label}: return portal cannot specify a destination`);
          } else {
            const target = typeof portal.mapId === "string" ? maps[portal.mapId] : undefined;
            if (!target) errors.push(`${label}: unknown destination map`);
            else if (!target.chunks.some(path => worlds[path]?.entities.some(e => e.id === portal.arrivalId && "arrival" in e.components))) errors.push(`${label}: unknown arrival marker`);
          }
        }
        if (isObject(portal) && "approach" in portal) {
          const offset = portal.approach, pos = entityPosition(entity), size = entitySize(entity);
          if (!isObject(offset) || Object.keys(offset).some(key => !["x", "y"].includes(key)) || !Number.isInteger(offset.x) || !Number.isInteger(offset.y) || !pos) {
            errors.push(`${label}: portal approach must contain integer x and y`);
          } else {
            const x = Number(offset.x), y = Number(offset.y);
            const adjacent = (x === -1 || x === size.width) && y >= 0 && y < size.height || (y === -1 || y === size.height) && x >= 0 && x < size.width;
            const gx = world.coordinate.x * world.size.x + pos.x + x, gy = world.coordinate.y * world.size.y + pos.y + y;
            const destination = map.chunks.map(p => worlds[p]).find(w => w && Math.floor(gx / w.size.x) === w.coordinate.x && Math.floor(gy / w.size.y) === w.coordinate.y);
            let blocked = !destination;
            if (destination) {
              const tx = gx - destination.coordinate.x * destination.size.x, ty = gy - destination.coordinate.y * destination.size.y;
              const index = ty * destination.size.x + tx;
              blocked = destination.blockers[index] || destination.terrain[index] === "water" || destination.walls.some(w => w.x === tx && w.y === ty) || destination.entities.some(e => {
                const at = entityPosition(e), footprint = entitySize(e);
                if (!at || !isObject(e.components.metadata) || e.components.metadata.blocksMovement !== true || isObject(e.components.openable) && e.components.openable.isOpen === true) return false;
                return tx >= at.x && tx < at.x + footprint.width && ty >= at.y && ty < at.y + footprint.height;
              });
            }
            if (!adjacent || blocked) errors.push(`${label}: portal approach must be an unblocked tile beside its footprint`);
          }
        }
        if (requiresDefeated !== undefined) {
          if (isObject(requiresDefeated) && Object.keys(requiresDefeated).some(key => key !== "entityId")) errors.push(`${label}: unknown requiresDefeated field`);
          const target = isObject(requiresDefeated) ? entities.find(e => e.id === requiresDefeated.entityId) : undefined;
          if (!target || target.id === entity.id || !("health" in target.components) || "spawn" in target.components || "arrival" in target.components || "playerSpawn" in target.components) errors.push(`${label}: requiresDefeated must reference a different direct health entity`);
        }
        if ("arrival" in entity.components || "playerSpawn" in entity.components) {
          const pos = entityPosition(entity);
          if (!pos) continue;
          const index = pos.y * world.size.x + pos.x;
          const blocked = world.blockers[index] || world.terrain[index] === "water" || world.walls.some(w => w.x === pos.x && w.y === pos.y);
          const occupied = world.entities.some(e => {
            if (!isObject(e.components.metadata) || e.components.metadata.blocksMovement !== true) return false;
            const at = entityPosition(e), size = entitySize(e);
            return at && pos.x >= at.x && pos.x < at.x + size.width && pos.y >= at.y && pos.y < at.y + size.height;
          });
          if (blocked || occupied) errors.push(`${label}: arrival is blocked`);
        }
        const spawn = entity.components.spawn;
        if (isObject(spawn) && isObject(spawn.entity) && isObject(spawn.entity.components)) {
          const template = spawn.entity.components;
          if (["portal", "arrival", "requiresDefeated", "playerSpawn"].some(key => key in template)) errors.push(`${label}: travel and condition components must be directly authored`);
        }
      }
    }
  }
  return { valid: errors.length === 0, errors };
}
