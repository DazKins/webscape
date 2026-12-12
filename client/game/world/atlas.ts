import type { ChunkCoordinate as Point } from "./world";

type Region = Point & { name: string; pixels: string };
export type Landmark = Point & {
  name: string;
  kind: "shop" | "bank" | "gate" | "fish" | "talk";
  destination?: string;
};
export type Chart = { id: string; name: string; regions: Region[]; landmarks: Landmark[] };
export type Waypoint = Point & { mapId: string; name: string };

// Cartographic colors are independent of the lighting and materials in the scene.
// Palette characters correspond to server/message/atlas.go.
const colors: Record<string, string> = {
  g: "#90aa69", G: "#75975e", t: "#648853", m: "#c4b463", r: "#f4d795",
  w: "#40869a", d: "#ae7951", s: "#b9b4a0", i: "#d8e3de", c: "#c97e55",
  a: "#e5c58c", h: "#879095", p: "#cc915d", x: "#404854", b: "#584741",
};

export function regionAt(chart: Chart, size: Point, point: Point) {
  const x = Math.floor(point.x / size.x), y = Math.floor(point.y / size.y);
  return chart.regions.find(region => region.x === x && region.y === y);
}

// Paint once per chart. Keep separate images so a sparse project never allocates
// a canvas the size of the gaps between distant regions.
export function paintRegion(region: Region, size: Point) {
  const canvas = document.createElement("canvas");
  const scale = Math.min(8, 4096 / Math.max(size.x, size.y));
  canvas.width = size.x * scale;
  canvas.height = size.y * scale;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(scale, scale);
  for (let i = 0; i < region.pixels.length; i++) {
    const x = i % size.x, y = Math.floor(i / size.x);
    const pixel = region.pixels[i];
    ctx.fillStyle = colors[pixel];
    ctx.fillRect(x, y, 1, 1);
    const seed = Math.sin((x + region.x * size.x) * 12.9898 + (y + region.y * size.y) * 78.233) * 43758.5453 % 1;
    ctx.fillStyle = seed > 0 ? "#fff4c50b" : "#042c3c0a";
    ctx.fillRect(x, y, 1, 1);
    // Ink the shoreline, and highlight the windward edge of paved walls.
    if (pixel === "w" || pixel === "b") {
      ctx.fillStyle = pixel === "w" ? "#afe1d5" : "#715e48";
      if (x > 0 && region.pixels[i - 1] !== pixel) ctx.fillRect(x, y, 0.24, 1);
      if (y > 0 && region.pixels[i - size.x] !== pixel) ctx.fillRect(x, y, 1, 0.24);
      ctx.fillStyle = pixel === "w" ? "#afe1d5" : "#3b3127";
      if (x + 1 < size.x && region.pixels[i + 1] !== pixel) ctx.fillRect(x + 0.76, y, 0.24, 1);
      if (y + 1 < size.y && region.pixels[i + size.x] !== pixel) ctx.fillRect(x, y + 0.76, 1, 0.24);
    }
    if (pixel === "w" && seed > 0.87) {
      ctx.fillStyle = "#a9e3e873";
      ctx.fillRect(x, y + 0.5, 0.84, 0.12);
    }
  }
  // Tiny tree crowns, drawn over their adjoining tiles.
  for (let i = 0; i < region.pixels.length; i++) {
    if (region.pixels[i] !== "t") continue;
    const x = i % size.x + 0.5, y = Math.floor(i / size.x) + 0.5;
    ctx.fillStyle = "#274e41";
    ctx.beginPath();
    ctx.moveTo(x, y - 1.2);
    ctx.lineTo(x + 0.86, y + 0.66);
    ctx.lineTo(x - 0.86, y + 0.66);
    ctx.fill();
    ctx.fillStyle = "#48794c";
    ctx.fillRect(x - 0.26, y - 0.25, 0.33, 0.55);
  }
  return canvas;
}
