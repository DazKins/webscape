import { useEffect, useLayoutEffect, useRef, useState } from "react";
import styles from "./chatBox.module.css";
import panelStyles from "./uiPanel.module.css";
import type Game from "../../game/game";
import { ChatMessageEvent, ChatMessageEventName } from "../../events/chat";
import { Glyph } from "./glyph";

type Chat = { message: string; from: string };

// Keep receiving messages while another panel is open. Unmount with the session.
export function useChatHistory(game: Game) {
  const [chats, setChats] = useState<Chat[]>([]);
  useEffect(() => {
    const handler = (event: ChatMessageEvent) => {
      setChats(history => [...history.slice(-99), { message: event.message, from: event.from }]);
    };
    game.addEventListener(ChatMessageEventName, handler as EventListener);
    return () => game.removeEventListener(ChatMessageEventName, handler as EventListener);
  }, [game]);
  return chats;
}

export function ChatBoxContent({ game, chats }: { game: Game; chats: Chat[] }) {
  const [text, setText] = useState(game.typedChatText);
  const input = useRef<HTMLInputElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  useEffect(() => {
    const update = () => setText(game.typedChatText);
    game.addEventListener("typedChatTextChanged", update);
    return () => game.removeEventListener("typedChatTextChanged", update);
  }, [game]);
  useLayoutEffect(() => {
    if (log.current && follow.current) log.current.scrollTop = log.current.scrollHeight;
  }, [chats]);

  return (
    <>
      <div className={panelStyles.panelContent} role="log" ref={log}
        onScroll={({ currentTarget: el }) => { follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 12; }}
        onClick={() => input.current?.focus({ preventScroll: true })}>
        {chats.length === 0 && <div className={styles.welcome}>Welcome to Webscape.</div>}
        {chats.map((chat, index) => (
          <div key={index} className={styles.chat}><strong>{chat.from}</strong> {chat.message}</div>
        ))}
      </div>
      <form className={styles.composer} onSubmit={event => {
        event.preventDefault();
        follow.current = true;
        game.sendTypedChatText();
        input.current?.focus();
      }}>
        <input ref={input} type="text" value={text} autoComplete="off" enterKeyHint="send"
          aria-label="Chat message" placeholder="Say something…" spellCheck={false}
          onKeyDown={event => {
            if (event.key === "Escape" && !event.nativeEvent.isComposing) {
              game.setTypedChatText("");
              event.currentTarget.blur();
            }
          }}
          onChange={event => game.setTypedChatText(event.target.value)} />
        <button type="submit" className={panelStyles.iconButton} aria-label="Send message">
          <Glyph name="send" size={19} />
        </button>
      </form>
    </>
  );
}
