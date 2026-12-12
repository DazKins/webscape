import type { ReactNode } from "react";
import styles from "./uiPanel.module.css";

const paths = {
  chat: <><path d="M4 4.5h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-9L5 22v-4.5H4a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2Z"/><path d="M7 9h10M7 13h6"/></>,
  combat: <path d="m3 2 4 1 12 13-3 3L3 6zm11 18 6-6m-2 4 4 4m-2 0 2-2M14.5 7.5 18 3l4-1-1 4-4.5 4.5m-6 6L7 20l-3-3 3.5-3.5M3 14l7 7m-5-2-3 3"/>,
  inventory: <><path d="M8.5 6V4a3.5 2 0 0 1 7 0v2M5 7h14l2 12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/><path d="M4.5 10 7 13h10l2.5-3M10 12h4v4h-4zM7 17v1m10-1v1"/></>,
  equipment: <><path d="M12 2c3 2 6 3 9 3v6c0 5-4 9-9 11-5-2-9-6-9-11V5c3 0 6-1 9-3Z"/><path d="M12 5.5c2 1 4 2 6 2V11c0 3-2.5 6-6 7.6Z" fill="currentColor" stroke="none"/></>,
  quests: <><path d="M6 3h13a2 2 0 0 1 2 2v3h-4m0 10V5a2 2 0 0 1 2-2M6 3a2 2 0 0 0-2 2v11m11 5a2 2 0 0 0 2-2v-2H2v2a2 2 0 0 0 2 2Z"/><path d="M8 8h5m-5 4h4"/></>,
  send: <path d="M2 3 22 12 2 21l4-9Zm4 9h15"/>,
  close: <path d="M5 5l14 14M5 19 19 5"/>,
  down: <path d="m5 9 7 7 7-7"/>,
  next: <path d="m9 5 7 7-7 7"/>,
  menu: <path d="M3 6h18M3 12h18M3 18h18"/>,
  bank: <path d="M3 10V7a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v12H3zm0 0h18M6 5v14M18 5v14m-8-9v4h4v-4"/>,
  shop: <path d="M4 12v9h16v-9M3 4h18l1 5a2.5 2.5 0 0 1-5 0 2.5 2.5 0 0 1-5 0 2.5 2.5 0 0 1-5 0 2.5 2.5 0 0 1-5 0ZM9 21v-6h6v6"/>,
  check: <path d="m4 12 5 5L20 6"/>,
  star: <path d="M12 1 14.5 9 22 12l-7.5 2.5L12 23l-2.5-8.5L2 12l7.5-3Z" fill="currentColor" stroke="none"/>,
  crest: <><path d="M3 5.5 8 7v4l-5-2Zm18 0L16 7v4l5-2ZM5 10l2 8 5 4 5-4 2-8M8 7l4-5 4 5m-8 9 4-6 4 6m-4-6v9"/><path d="m12 3 2 3-2 2-2-2Z" fill="currentColor"/></>,
};
export type GlyphName = keyof typeof paths;

export function Glyph({ name, size = 22 }: { name: GlyphName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={name === "crest" ? 1.1 : 1.65} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths[name]}
    </svg>
  );
}

export function Ornament({ children }: { children?: ReactNode }) {
  return <div className={styles.ornament}>{children ?? <Glyph name="star" size={16} />}</div>;
}
