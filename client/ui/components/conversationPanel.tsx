import { useEffect, useState } from "react";
import Game from "../../game/game";
import {
  ConversationCloseEventName,
  ConversationEvent,
  ConversationEventName,
  type ConversationPayload,
} from "../../events/conversation";
import panelStyles from "./uiPanel.module.css";
import Portrait from "./portrait";
import { Glyph } from "./glyph";
import styles from "./conversationPanel.module.css";

export function useConversation(game: Game) {
  const [conversation, setConversation] = useState(() => game.getActiveConversation());
  useEffect(() => {
    const open = (event: ConversationEvent) => setConversation(event.payload);
    const close = () => {
      game.setPointerOverUi(false);
      setConversation(null);
    };
    game.addEventListener(ConversationEventName, open as EventListener);
    game.addEventListener(ConversationCloseEventName, close);
    return () => {
      game.removeEventListener(ConversationEventName, open as EventListener);
      game.removeEventListener(ConversationCloseEventName, close);
    };
  }, [game]);
  return conversation;
}

type Props = {
  game: Game;
  conversation: ConversationPayload;
};

export default function ConversationPanel({ game, conversation }: Props) {
  const [messageIndex, setMessageIndex] = useState(0);
  const messages = conversation.messages.length > 0 ? conversation.messages : [{ text: "" }];
  const currentMessage = messages[Math.min(messageIndex, messages.length - 1)];
  const showingOptions = messageIndex >= messages.length - 1;
  const entityName = game.getEntityName(conversation.targetEntityId, "Conversation");

  function handleContinue() {
    if (messageIndex < messages.length - 1) {
      setMessageIndex((current) => current + 1);
      return;
    }
    if (conversation.endConversation) {
      game.handleConversationClose(conversation.conversationId, conversation.nodeId);
    }
  }

  function handleOption(optionId: string) {
    game.handleConversationOptionClick(
      conversation.conversationId,
      conversation.nodeId,
      optionId
    );
  }

  return (
    <div
      className={`${panelStyles.panel} ${styles.container}`}
      data-interaction="conversation" role="region" aria-label={`Conversation with ${entityName}`}
      onClick={(event) => event.stopPropagation()}
      onPointerMove={(event) => event.stopPropagation()}
      onPointerDown={(event) => {
        event.stopPropagation();
        game.setPointerOverUi(true);
      }}
      onPointerEnter={() => game.setPointerOverUi(true)}
      onPointerLeave={() => game.setPointerOverUi(false)}
    >
      <div className={styles.speaker}>
        <Portrait game={game} entityId={conversation.targetEntityId} />
        {entityName}
        {messages.length > 1 && <span>{messageIndex + 1} / {messages.length}</span>}
      </div>
      <div key={`${conversation.nodeId}:${messageIndex}`} className={`${panelStyles.panelContent} ${styles.content}`}>
        <div className={styles.message}>
          <div className={styles.text}>{currentMessage.text}</div>
        </div>

        <div className={styles.actions}>
          {!showingOptions ? (
            <button className={styles.continueButton} type="button" onClick={handleContinue}>
              Continue <Glyph name="next" size={16} />
            </button>
          ) : conversation.endConversation ? (
            <button className={styles.continueButton} type="button" onClick={handleContinue}>
              Close
            </button>
          ) : (
            (conversation.options ?? []).map((option) => (
              <button
                className={styles.option}
                key={option.id}
                type="button"
                onClick={() => handleOption(option.id)}
              >
                <Glyph name="next" size={16} />{option.text}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
