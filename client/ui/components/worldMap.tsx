import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type Game from "../../game/game";
import type { ChunkCoordinate as Point } from "../../game/world/world";
import { paintRegion, regionAt, type Chart, type Landmark } from "../../game/world/atlas";
import styles from "./worldMap.module.css";

const icons = {
  gate: "M3 19v-8a9 9 0 0 1 18 0v8H3Zm5 0v-7a4 4 0 0 1 8 0v7",
  bank: "M2 9 12 3l10 6H2Zm4 3v6m6-6v6m6-6v6M3 21h18",
  shop: "M5 11v9h14v-9M3 9l2-6h14l2 6a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0Z",
  fish: "M6 12Q14 2 22 12 14 22 6 12ZM6 12l-4-4v8l4-4m10-1h.3",
  talk: "M3 4h18v13H10l-6 4v-4H3V4Zm5 6h8",
  locate: "M12 2v5m0 10v5M2 12h5m10 0h5M4 12a8 8 0 1 0 16 0 8 8 0 1 0-16 0Z",
  map: "M3 5l6-2 6 3 6-2v15l-6 2-6-3-6 2V5Zm6-2v15m6-12v15",
};
const legend = { gate: "Passage", bank: "Bank", shop: "Shop", fish: "Fishing", talk: "People" };
function Icon({ kind }: { kind: keyof typeof icons }) {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icons[kind]} /></svg>;
}

export default function WorldMap({ game }: { game: Game }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [chart, setChart] = useState<Chart>();
  const open = () => {
    const current = game.world?.atlas[0];
    if (!current || document.querySelector("dialog[open]")) return;
    setChart(current);
    dialog.current?.showModal();
    game.setMenuBlocked(true);
  };

  useEffect(() => {
    const modal = dialog.current!;
    const close = () => modal.close();
    const keyboard = (e: KeyboardEvent) => {
      if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "Escape" && modal.open) {
        e.preventDefault();
        e.stopImmediatePropagation();
        close();
      } else if (e.key.toLowerCase() === "m" && !e.repeat) {
        if (e.target instanceof HTMLElement && (e.target.isContentEditable || e.target.closest("input, textarea, select"))) return;
        if (!modal.open && document.querySelector("dialog[open]")) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (modal.open) close();
        else open();
      }
    };
    window.addEventListener("keydown", keyboard, true);
    game.addEventListener("worldChanged", close);
    return () => {
      window.removeEventListener("keydown", keyboard, true);
      game.removeEventListener("worldChanged", close);
      if (modal.open) {
        modal.close();
        game.setMenuBlocked(false);
      }
    };
  }, [game]);

  return <>
    <button className={styles.open} onClick={open} aria-label="World map" aria-haspopup="dialog"
      title="World map (M)" aria-keyshortcuts="M" onPointerDown={e => e.stopPropagation()} onPointerUp={e => e.stopPropagation()}>
      <Icon kind="map" /><kbd>M</kbd>
    </button>
    <dialog className={styles.dialog} ref={dialog} aria-label="World map"
      onClick={e => { if (e.target === e.currentTarget) e.currentTarget.close(); }}
      onClose={e => { if (!e.currentTarget.open) { setChart(undefined); game.setMenuBlocked(false); } }}
      onContextMenu={e => e.preventDefault()} onPointerDown={e => e.stopPropagation()} onPointerUp={e => e.stopPropagation()}>
      {chart && game.world && <div className={styles.panel}>
        <header>
          <h2>World map</h2>
          {game.world.atlas.length > 1 && <button onClick={() => setChart(game.world!.atlas.find(c => c !== chart))}>
            {chart === game.world.atlas[0] ? "Overworld" : "Dungeon"}
          </button>}
          <button aria-label="Close map" className={styles.close} onClick={() => dialog.current?.close()}>×</button>
        </header>
        <MapView key={chart.id} game={game} chart={chart} size={game.world.chunkSize} />
      </div>}
    </dialog>
  </>;
}

function MapView({ game, chart, size }: { game: Game; chart: Chart; size: Point }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [viewport, setViewport] = useState({ x: 1, y: 1 });
  const [player, setPlayer] = useState<Point>();
  const [pin, setPin] = useState(game.waypoint);
  const current = game.world!.atlas[0];
  const exit = chart.landmarks.find(p => p.destination === current.id);
  const focus = current === chart ? player : exit;
  const focusStyle = current === chart ? styles.player : styles.you;
  const images = useMemo(() => chart.regions.map(region => paintRegion(region, size)), [chart, size]);
  const left = Math.min(...chart.regions.map(r => r.x)) * size.x;
  const top = Math.min(...chart.regions.map(r => r.y)) * size.y;
  const right = (1 + Math.max(...chart.regions.map(r => r.x))) * size.x;
  const bottom = (1 + Math.max(...chart.regions.map(r => r.y))) * size.y;
  const middle = { x: (left + right) / 2, y: (top + bottom) / 2 };
  const [center, setCenter] = useState(middle);
  const [zoom, setZoom] = useState(1);
  const drag = useRef<{ start: Point; center: Point } | null>(null);
  const didPan = useRef(false);
  const fit = Math.min(viewport.x / (right - left + 4), viewport.y / (bottom - top + 4));
  const scale = fit * zoom;
  const position = (x: number, y: number) => ({
    left: viewport.x / 2 + (x - center.x) * scale,
    top: viewport.y / 2 + (y - center.y) * scale,
  });
  const region = player && regionAt(current, size, player);
  const destinations = useMemo(() => [
    ...chart.regions.map(r => ({ x: r.x * size.x + Math.floor(size.x / 2), y: r.y * size.y + Math.floor(size.y / 2), name: r.name })),
    ...chart.landmarks.filter(p => p.kind !== "fish"),
  ].sort((a, b) => a.name.localeCompare(b.name)), [chart, size]);

  useLayoutEffect(() => {
    const element = canvas.current!;
    const resize = () => setViewport({ x: element.clientWidth, y: element.clientHeight });
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    let last: Point | undefined;
    const update = () => {
      const p = game.getEntityFocusPoint(game.myPlayerId);
      if (!p || (last && last.x === Math.floor(p.x) && last.y === Math.floor(p.z))) return;
      last = { x: Math.floor(p.x), y: Math.floor(p.z) };
      setPlayer(last);
    };
    update();
    game.addEventListener("frameRendered", update);
    return () => { observer.disconnect(); game.removeEventListener("frameRendered", update); };
  }, [game]);

  useLayoutEffect(() => {
    const element = canvas.current!;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    element.width = Math.round(viewport.x * ratio);
    element.height = Math.round(viewport.y * ratio);
    const ctx = element.getContext("2d")!;
    ctx.scale(ratio, ratio);
    chart.regions.forEach((r, i) => {
      const a = position(r.x * size.x, r.y * size.y);
      const b = position((r.x + 1) * size.x, (r.y + 1) * size.y);
      ctx.drawImage(images[i], Math.round(a.left), Math.round(a.top), Math.round(b.left) - Math.round(a.left), Math.round(b.top) - Math.round(a.top));
    });
  }, [center, scale, chart, images, size, viewport]);

  function placePin(point?: Point & { name: string }) {
    game.waypoint = point && { x: point.x, y: point.y, name: point.name, mapId: chart.id };
    setPin(game.waypoint);
  }
  function zoomBy(factor: number) {
    const next = Math.max(1, Math.min(10, zoom * factor));
    if (next === 1) setCenter(middle);
    setZoom(next);
  }
  function locate(p: Point) {
    setCenter({ x: p.x + 0.5, y: p.y + 0.5 });
    setZoom(Math.min(10, Math.max(1.5, 13 / fit)));
  }

  return <>
    <div className={styles.tools}>
      <select aria-label="Find a place or person" value="" onChange={e => {
        const p = destinations[Number(e.target.value)];
        placePin(p);
        locate(p);
        e.target.blur();
      }}>
        <option value="" disabled>Find a destination…</option>
        {destinations.map((p, i) => <option value={i} key={i}>{p.name}</option>)}
      </select>
      <button title="Center on your location" aria-label="Center on your location" onClick={() => focus && locate(focus)}><Icon kind="locate" /></button>
      <button aria-label="Zoom out" onClick={() => zoomBy(0.67)}>−</button>
      <button onClick={() => zoomBy(0)} className={styles.fit}>Fit</button>
      <button aria-label="Zoom in" onClick={() => zoomBy(1.5)}>+</button>
    </div>
    <div className={styles.view} onWheel={e => zoomBy(e.deltaY > 0 ? 0.8 : 1.25)}>
      <canvas ref={canvas} aria-label="North-up map. Drag to pan, tap to mark a waypoint, tap the marker to clear it."
        onPointerDown={e => {
          if (!e.isPrimary || e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          didPan.current = false;
          drag.current = { start: { x: e.clientX, y: e.clientY }, center };
        }}
        onPointerMove={e => {
          if (!drag.current || !e.isPrimary) return;
          const { start, center } = drag.current;
          if (!didPan.current && Math.hypot(e.clientX - start.x, e.clientY - start.y) <= 5) return;
          didPan.current = true;
          setCenter({
            x: Math.max(left, Math.min(right, center.x - (e.clientX - start.x) / scale)),
            y: Math.max(top, Math.min(bottom, center.y - (e.clientY - start.y) / scale)),
          });
        }}
        onPointerCancel={() => { drag.current = null; }}
        onPointerUp={e => { if (e.isPrimary) drag.current = null; }}
        onClick={e => {
          // Placing on pointerup would send a touch's following click to the new pin.
          if (didPan.current) return;
          const p = { x: Math.floor(center.x + (e.nativeEvent.offsetX - viewport.x / 2) / scale),
            y: Math.floor(center.y + (e.nativeEvent.offsetY - viewport.y / 2) / scale) };
          const r = regionAt(chart, size, p);
          if (pin?.mapId === chart.id && pin.x === p.x && pin.y === p.y) placePin();
          else if (r) placePin({ ...p, name: r.name });
        }} />
      {chart.regions.map(r => {
        const town = chart.landmarks.some(l => l.kind === "shop" && regionAt(chart, size, l) === r);
        const width = scale * size.x;
        if (!town && width < 104) return null;
        const label = width < 200 ? r.name.replace(/ (Village|Training Grounds)$/, "") : r.name;
        // Keep the region title clear of markers near the northern edge.
        const labelY = chart.id === "overworld" ? Math.max(0.07, 9 / width) : 0.1;
        return <span key={r.x + "," + r.y} className={town ? styles.town : styles.region}
          style={{ ...position((r.x + 0.5) * size.x, (r.y + labelY) * size.y), maxWidth: width - 4, fontSize: Math.min(town ? 16 : 14, Math.max(10, width / 6.4)) }}>
          {label}
        </span>;
      })}
      {chart.landmarks.map((p, i) => {
        if ((p.kind === "talk" || p.kind === "fish") && scale < 8) return null;
        if (p.kind === "shop" && scale < 6.5) return null;
        const label = legend[p.kind] + " · " + p.name;
        const at = position(p.x + 0.5, p.y + 0.5);
        if (at.left < -12 || at.top < -12 || at.left > viewport.x + 12 || at.top > viewport.y + 12) return null;
        return <button key={i} className={styles.landmark} data-kind={p.kind}
          style={at} title={label} aria-label={label}
          onClick={() => placePin(p)}><Icon kind={p.kind} /></button>;
      })}
      {focus && <span className={focusStyle} title={current === chart ? "You" : current.name}
        style={position(focus.x + 0.5, focus.y + 0.5)} />}
      {pin?.mapId === chart.id && <button className={styles.pin} style={position(pin.x + 0.5, pin.y + 0.5)}
        title="Clear waypoint" aria-label={`Clear waypoint at ${pin.name} (${pin.x}, ${pin.y})`} onClick={() => placePin()} />}
      <span className={styles.north} aria-hidden="true">N</span>
    </div>
    <div className={styles.legend}>
      {(Object.keys(legend) as Landmark["kind"][]).map(kind => <span data-kind={kind} key={kind}><Icon kind={kind} />{legend[kind]}</span>)}
    </div>
    <footer>
      <span><i className={focusStyle} />{current === chart ? region?.name : current.name + " entrance"} {focus && <small>({focus.x}, {focus.y})</small>}</span>
      {pin?.mapId === chart.id ? <button onClick={() => placePin()} title="Clear waypoint" aria-label="Clear waypoint">
        ◆ {pin.name} ({pin.x}, {pin.y}) ×
      </button> : <small>Drag to pan · Tap to pin · Zoom for detail</small>}
    </footer>
  </>;
}
