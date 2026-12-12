import type { ReactNode, Ref } from "react";
import type Game from "../../game/game";
import { Glyph } from "./glyph";
import panel from "./uiPanel.module.css";
import styles from "./exchangePanel.module.css";

type Props = {
  game: Game;
  kind: "bank" | "shop";
  title: string;
  closeRef: Ref<HTMLButtonElement>;
  onClose: () => void;
  children: ReactNode;
};

export default function ExchangePanel({ game, kind, title, closeRef, onClose, children }: Props) {
  return (
    <section className={`${panel.panel} ${styles.container}`} data-interaction={kind}
      role="dialog" aria-labelledby={`${kind}-title`}
      onClick={event => event.stopPropagation()}
      onContextMenu={event => { event.preventDefault(); event.stopPropagation(); }}
      onPointerDown={event => { event.stopPropagation(); game.setPointerOverUi(true); }}
      onPointerMove={event => event.stopPropagation()}
      onPointerEnter={() => game.setPointerOverUi(true)}
      onPointerLeave={() => game.setPointerOverUi(false)}
      onPointerUp={event => { if (event.pointerType !== "mouse") game.setPointerOverUi(false); }}>
      <header className={panel.panelHeader}>
        <Glyph name={kind} />
        <span id={`${kind}-title`}>{title}</span>
        <button ref={closeRef} type="button" className={panel.iconButton}
          aria-label={`Close ${kind}`} onClick={onClose}><Glyph name="close" size={18} /></button>
      </header>
      {children}
    </section>
  );
}
