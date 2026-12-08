import { ID_PATTERN, isObject, serializeJson, type ValidationResult } from "./formatUtils";

export type { ValidationResult } from "./formatUtils";

export type MapDefinition = { displayName?: string; environment?: "outdoor" | "dungeon"; chunks: string[] };

export type GameProject = {
  maps?: Record<string, MapDefinition>;
  formatVersion: 2;
  id: string;
  displayName?: string;
  mana?: ManaSettings;
  world: { chunkSize: { x: number; y: number } };
  files: GameProjectFiles;
};

export type ManaSettings = {
  maxMana: number;
  staffCastCost: number;
  regenAmount: number;
  regenIntervalTicks: number;
};

export const DEFAULT_MANA_SETTINGS: ManaSettings = {
  maxMana: 100, staffCastCost: 10, regenAmount: 1, regenIntervalTicks: 2,
};

export type GameProjectFiles = {
  chunks: string[];
  conversations: string[];
  quests: string[];
};

export const DEFAULT_WORLD_PATH = "chunks/chunk_0_0.json";
export const MAP_FILE_DIRECTORY = "chunks";
export const CONVERSATION_FILE_DIRECTORY = "conversations";
export const QUEST_FILE_DIRECTORY = "quests";

export function createBlankGameProject(): GameProject {
  return {
    formatVersion: 2,
    id: "new_game",
    displayName: "New Game",
    mana: { ...DEFAULT_MANA_SETTINGS },
    world: { chunkSize: { x: 32, y: 32 } },
    files: {
      chunks: [DEFAULT_WORLD_PATH],
      conversations: [],
      quests: [],
    },
  };
}

export function normalizeGameProject(value: unknown): GameProject {
  if (!isObject(value)) {
    throw new Error("project data must contain a JSON object");
  }
  if (value.formatVersion !== 2) {
    throw new Error("project formatVersion must be 2");
  }

  const files = isObject(value.files) ? value.files : {};
  const worldValue = isObject(value.world) ? value.world : {};
  const chunkSizeValue = isObject(worldValue.chunkSize) ? worldValue.chunkSize : {};
  let maps: Record<string, MapDefinition> | undefined;
  if (value.maps !== undefined) {
    if (!isObject(value.maps)) throw new Error("maps must be an object");
    maps = {};
    for (const [id, raw] of Object.entries(value.maps)) {
      if (!isObject(raw) || !Array.isArray(raw.chunks)) throw new Error(`invalid map ${id}`);
      if (raw.environment !== undefined && raw.environment !== "outdoor" && raw.environment !== "dungeon") throw new Error(`map ${id}: environment must be outdoor or dungeon`);
      maps[id] = { displayName: typeof raw.displayName === "string" ? raw.displayName : undefined, environment: raw.environment, chunks: normalizePathList(raw.chunks) };
    }
  }
  const project: GameProject = {
    maps,
    formatVersion: 2,
    id: typeof value.id === "string" ? value.id : "untitled_game",
    displayName: typeof value.displayName === "string" ? value.displayName : undefined,
    world: { chunkSize: { x: Number(chunkSizeValue.x), y: Number(chunkSizeValue.y) } },
    mana: value.mana === undefined ? undefined : normalizeManaSettings(value.mana),
    files: {
      chunks: normalizePathList(files.chunks),
      conversations: normalizePathList(files.conversations),
      quests: normalizePathList(files.quests),
    },
  };

  const validation = validateGameProject(project);
  if (!validation.valid) {
    throw new Error(validation.errors.join("\n"));
  }

  return project;
}

export function validateGameProject(project: GameProject): ValidationResult {
  const errors: string[] = [];

  if (project.formatVersion !== 2) {
    errors.push("project formatVersion must be 2");
  }

  if (!ID_PATTERN.test(project.id)) {
    errors.push("project id must use lowercase letters, numbers, underscores, or dashes");
  }

  if (!Number.isInteger(project.world.chunkSize.x) || project.world.chunkSize.x < 1 || !Number.isInteger(project.world.chunkSize.y) || project.world.chunkSize.y < 1) {
    errors.push("world chunkSize must contain positive integers");
  }
  if (project.mana !== undefined) errors.push(...validateManaSettings(project.mana));
  validatePathList(errors, "chunk", project.files.chunks);
  validatePathList(errors, "conversation", project.files.conversations);
  validatePathList(errors, "quest", project.files.quests);

  if (project.maps) {
    if (!project.maps.overworld) errors.push("maps must include overworld");
    if (project.files.chunks.length) errors.push("use maps or files.chunks, not both");
    for (const [id, map] of Object.entries(project.maps)) {
      if (map.environment !== undefined && map.environment !== "outdoor" && map.environment !== "dungeon") errors.push(`map ${id}: environment must be outdoor or dungeon`);
      if (!ID_PATTERN.test(id) || !map.chunks.length) errors.push(`invalid map ${id}`);
      validatePathList(errors, `map ${id}`, map.chunks);
    }
  }
  validatePathList(errors, "project", [...allChunkPaths(project), ...project.files.conversations, ...project.files.quests]);
  if (allChunkPaths(project).length === 0) {
    errors.push("project must include at least one chunk");
  }

  return { valid: errors.length === 0, errors };
}

export function serializeGameProject(project: GameProject): string {
  if (project.maps) {
    const { chunks: _chunks, ...files } = project.files;
    return serializeJson({ ...project, files });
  }
  return serializeJson(project);
}

export function ensureProjectMapPath(project: GameProject, mapPath: string): GameProject {
  if (!isValidProjectPath(mapPath) || allChunkPaths(project).includes(mapPath)) {
    return project;
  }

  if (project.maps) throw new Error("selected chunk must belong to a named map");
  return {
    ...project,
    files: {
      ...project.files,
      chunks: [...project.files.chunks, mapPath],
    },
  };
}

export function setProjectMapPath(project: GameProject, previousPath: string, nextPath: string): GameProject {
  if (!isValidProjectPath(nextPath)) {
    return project;
  }

  if (project.maps) {
    const owner = Object.entries(project.maps).find(([, map]) => map.chunks.includes(previousPath));
    if (!owner) throw new Error("chunk must belong to a named map");
    return updateMapChunks(project, owner[0], owner[1].chunks.map(path => path === previousPath ? nextPath : path));
  }
  const maps = project.files.chunks.length > 0 ? project.files.chunks : [nextPath];
  const nextMaps = maps.map((path, index) => {
    if (path === previousPath || (index === 0 && !maps.includes(previousPath))) {
      return nextPath;
    }
    return path;
  });
  if (!nextMaps.includes(nextPath)) {
    nextMaps.push(nextPath);
  }

  return {
    ...project,
    files: {
      ...project.files,
      chunks: [...new Set(nextMaps)],
    },
  };
}

export function filenameFromProjectPath(path: string): string {
  const parts = path.split("/");
  return parts[parts.length - 1] ?? path;
}

export function mapPathFromFilename(filename: string): string {
  return projectPathFromFilename(MAP_FILE_DIRECTORY, filename);
}

export function conversationPathFromFilename(filename: string): string {
  return projectPathFromFilename(CONVERSATION_FILE_DIRECTORY, filename);
}

export function questPathFromFilename(filename: string): string {
  return projectPathFromFilename(QUEST_FILE_DIRECTORY, filename);
}

export function isValidProjectFilename(filename: string): boolean {
  if (!filename || filename.includes("/") || filename.includes("\\") || filename === "." || filename === "..") {
    return false;
  }

  return isValidProjectPath(filename);
}

export function isValidProjectPath(path: string): boolean {
  if (!path || path.startsWith("/") || path.endsWith("/") || path.includes("\\")) {
    return false;
  }

  return path.split("/").every((part) => part.length > 0 && part !== "." && part !== "..");
}

function projectPathFromFilename(directory: string, filename: string): string {
  const trimmed = filename.trim();
  if (!isValidProjectFilename(trimmed)) {
    return trimmed;
  }

  return `${directory}/${trimmed}`;
}

function normalizePathList(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.map(String).filter((path) => path.length > 0);
}

function validatePathList(errors: string[], label: string, paths: string[]) {
  const seen = new Set<string>();
  for (const path of paths) {
    if (!isValidProjectPath(path)) {
      errors.push(`${label} storage is invalid`);
    }
    if (seen.has(path)) {
      errors.push(`${label} storage is duplicated`);
    }
    seen.add(path);
  }
}

function normalizeManaSettings(value: unknown): ManaSettings {
  const errors = validateManaSettings(value);
  if (errors.length) throw new Error(errors.join("\n"));
  return { ...(value as ManaSettings) };
}

function validateManaSettings(value: unknown): string[] {
  if (!isObject(value)) return ["mana must be an object"];
  const keys = Object.keys(DEFAULT_MANA_SETTINGS);
  if (Object.keys(value).some((key) => !keys.includes(key))) return ["mana contains unknown settings"];
  if (keys.some((key) => typeof value[key] !== "number" || !Number.isInteger(value[key]) || value[key] < 1 || value[key] > 2147483647)) {
    return ["mana settings must contain positive integers up to 2147483647"];
  }
  const settings = value as ManaSettings;
  if (settings.staffCastCost > settings.maxMana || settings.regenAmount > settings.maxMana) {
    return ["mana staffCastCost and regenAmount must not exceed maxMana"];
  }
  return [];
}

export function projectMaps(project: GameProject): Record<string, MapDefinition> {
  return project.maps ?? { overworld: { displayName: project.displayName, chunks: project.files.chunks } };
}
export function allChunkPaths(project: GameProject): string[] {
  return Object.values(projectMaps(project)).flatMap(map => map.chunks);
}
export function updateMapChunks(project: GameProject, mapId: string, chunks: string[]): GameProject {
  if (!project.maps) return { ...project, files: { ...project.files, chunks } };
  return { ...project, maps: { ...project.maps, [mapId]: { ...project.maps[mapId], chunks } } };
}
