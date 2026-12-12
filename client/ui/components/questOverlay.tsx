import { useEffect, useRef, useState } from "react";
import type Game from "../../game/game";
import { QuestStartedEvent, QuestStartedEventName } from "../../events/questStarted";
import { QuestCompletedEvent, QuestCompletedEventName } from "../../events/questCompleted";
import { Glyph, Ornament } from "./glyph";
import panel from "./uiPanel.module.css";
import styles from "./questOverlay.module.css";

export default function QuestOverlay({ game }: { game: Game }) {
  const [queue, setQueue] = useState<(QuestStartedEvent | QuestCompletedEvent)[]>([]);
  const dialog = useRef<HTMLDialogElement>(null);
  const current = queue[0];

  useEffect(() => {
    const enqueue = (event: Event) => {
      if (event instanceof QuestStartedEvent || event instanceof QuestCompletedEvent) {
        setQueue(previous => [...previous, event]);
      }
    };
    game.addEventListener(QuestStartedEventName, enqueue);
    game.addEventListener(QuestCompletedEventName, enqueue);
    return () => {
      game.removeEventListener(QuestStartedEventName, enqueue);
      game.removeEventListener(QuestCompletedEventName, enqueue);
    };
  }, [game]);

  useEffect(() => {
    const element = dialog.current;
    if (!current || !element) return;
    element.showModal();
    game.setMenuBlocked(true);
    return () => {
      element.close();
      game.setMenuBlocked(false);
      game.setPointerOverUi(false);
    };
  }, [current, game]);

  if (!current) return null;
  const quest = current.payload;
  const completed = current instanceof QuestCompletedEvent;
  const step = completed ? current.payload.completedStepSummary : current.payload.currentStepSummary;
  const dismiss = () => setQueue(previous => previous.slice(1));

  return (
    <dialog ref={dialog} className={styles.dialog} aria-labelledby="quest-title"
      onCancel={event => { event.preventDefault(); dismiss(); }}>
      <Ornament><Glyph name={completed ? "check" : "quests"} size={36} /></Ornament>
      <div className={panel.eyebrow}>{completed ? "Quest completed" : "New quest"}</div>
      <h2 id="quest-title">{quest.displayName || quest.questId}</h2>
      {quest.description && <p>{quest.description}</p>}
      {step && (
        <div className={styles.objective}>
          <span className={panel.eyebrow}>{completed ? "Objective complete" : "Current objective"}</span>
          <strong>{step}</strong>
        </div>
      )}
      {completed && current.payload.rewards.map((reward, index) => (
        <div key={index} className={styles.reward}>
          <span>{reward.name}{reward.count > 1 && ` × ${reward.count}`}</span>
          <span>{reward.delivery === "inventory" ? "Added to backpack" : "Dropped nearby"}</span>
        </div>
      ))}
      <button type="button" className={panel.primary} onClick={dismiss}>{completed ? "Close" : "Begin quest"}</button>
    </dialog>
  );
}
