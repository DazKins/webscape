import { type CSSProperties, type SyntheticEvent, useEffect, useLayoutEffect, useState } from "react";
import Game from "../game/game";
import { Glyph } from "./components/glyph";
import { ChatBoxContent, useChatHistory } from "./components/chatBox";
import InteractionMenu from "./components/interactionMenu";
import { EquipmentContent, InventoryBackpackContent } from "./components/inventory";
import { CombatLogContent } from "./components/combatLog";
import BankPanel from "./components/bankPanel";
import ShopPanel from "./components/shopPanel";
import PlayerVitals from "./components/playerVitals";
import PauseMenu from "./components/pauseMenu";
import DebugPanel from "./components/debugPanel";
import Minimap from "./components/minimap";
import ConversationPanel, { useConversation } from "./components/conversationPanel";
import { QuestPanelContent } from "./components/questPanel";
import QuestOverlay from "./components/questOverlay";
import panelStyles from "./components/uiPanel.module.css";
import styles from "./uiRoot.module.css";
import { subscribeToDeviceProfile, type DeviceProfile } from "../responsive";
import OnboardingOverlay, { type RegistrationViewState } from "./components/onboardingOverlay";

type Props = {
  game: Game;
  registration: RegistrationViewState;
  onRegister: (name: string) => void;
  onLogin: () => void;
  onRetry: () => void;
  onStayConnected: () => void;
  onLogout: () => void;
  authenticated: boolean;
  guest: boolean;
  allowGuests: boolean;
  signInEnabled: boolean;
  onGuest: () => void;
};

type LeftTab = "chat" | "combat";
type RightTab = "inventory" | "equipment" | "quests";
type MobileTab = LeftTab | RightTab;

const labels = {
  chat: "Chat", combat: "Activity", inventory: "Inventory", equipment: "Equipment", quests: "Quests",
};
const leftTabs: LeftTab[] = ["chat", "combat"];
const rightTabs: RightTab[] = ["inventory", "equipment", "quests"];
const mobileTabs = [...leftTabs, ...rightTabs];

function useDeviceProfile(game: Game): DeviceProfile {
  const [profile, setProfile] = useState(() => game.getDeviceProfile());
  useEffect(() => subscribeToDeviceProfile(game.sceneLayerRoot, setProfile), [game]);
  return profile;
}

// On mobile the keyboard can cover part of the layout viewport without resizing it.
function useKeyboardInsets() {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const style = document.documentElement.style;
    const update = () => {
      style.setProperty("--visible-top", `${viewport.offsetTop}px`);
      style.setProperty("--visible-bottom", `${Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)}px`);
    };
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
      style.removeProperty("--visible-top");
      style.removeProperty("--visible-bottom");
    };
  }, []);
}

function Dock<T extends MobileTab>({ game, tabs, active, onChange, label, position, children }: {
  game: Game;
  tabs: T[];
  active: T | null;
  onChange: (tab: T) => void;
  label: string;
  position: "left" | "right" | "mobile";
  children: React.ReactNode;
}) {
  const collapsible = position === "mobile";
  const stop = (event: SyntheticEvent) => event.stopPropagation();
  const leave = () => game.setPointerOverUi(false);
  return (
    <section className={`${panelStyles.panel} ${styles[position]}`} data-collapsed={active === null || undefined}
      aria-label={label} onClick={stop} onContextMenu={stop}
      onPointerEnter={() => game.setPointerOverUi(true)} onPointerLeave={leave}
      onPointerDown={event => { stop(event); game.setPointerOverUi(true); }}
      onPointerCancel={leave}
      onPointerUp={event => { stop(event); if (event.pointerType !== "mouse") leave(); }}>
      <div className={styles.tabs} style={{
        "--tab-count": tabs.length,
        "--tab-index": active === null ? undefined : tabs.indexOf(active),
      } as CSSProperties}>
        {active !== null && <span className={styles.marker} aria-hidden="true" />}
        {tabs.map(tab => (
          <button key={tab} type="button" className={styles.tabButton}
            aria-pressed={collapsible ? undefined : tab === active}
            aria-expanded={collapsible ? tab === active : undefined}
            aria-label={tab === "combat" ? "Activity Log" : labels[tab]}
            title={collapsible && tab === active ? `Collapse ${labels[tab]}` : labels[tab]}
            onClick={() => onChange(tab)}>
            <Glyph name={tab} />
            <span>{labels[tab]}</span>
          </button>
        ))}
      </div>
      {active !== null && <div key={active} className={styles.panelBody}>{children}</div>}
    </section>
  );
}

function Hud({ game, profile, name, debugMode }: {
  game: Game; profile: DeviceProfile; name: string; debugMode: boolean;
}) {
  const [left, setLeft] = useState<LeftTab>("chat");
  const [right, setRight] = useState<RightTab>("inventory");
  const [mobile, setMobile] = useState<MobileTab | null>("inventory");
  const mobilePanelOpen = profile.isMobileLayout && mobile !== null;
  const chats = useChatHistory(game);
  const conversation = useConversation(game);
  const talking = conversation !== null;

  useLayoutEffect(() => {
    if (!mobilePanelOpen && !talking) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Keep the action visible above bottom panels or to the left of side panels.
    if (profile.isMobileLayout && !profile.isPortrait) {
      game.camera.setPanelOffset(Math.min(0.18, 145 / profile.width), 0, reduceMotion);
    } else {
      const shift = talking ? 0.13 : Math.min(0.1, 80 / profile.height);
      game.camera.setPanelOffset(0, shift, reduceMotion);
    }
    return () => game.camera.setPanelOffset(0, 0, reduceMotion);
  }, [talking, game, mobilePanelOpen, profile.isMobileLayout, profile.isPortrait, profile.width, profile.height]);

  const content = (tab: MobileTab) => {
    switch (tab) {
      case "chat": return <ChatBoxContent game={game} chats={chats} />;
      case "combat": return <CombatLogContent game={game} />;
      case "inventory": return <InventoryBackpackContent game={game} />;
      case "equipment": return <EquipmentContent game={game} />;
      case "quests": return <QuestPanelContent game={game} />;
    }
  };

  return (
    <>
      <Minimap game={game} />
      <PlayerVitals game={game} name={name} />
      {debugMode && <DebugPanel game={game} />}
      {profile.isMobileLayout ? (
        <Dock game={game} tabs={mobileTabs} active={mobile}
          onChange={tab => setMobile(current => current === tab ? null : tab)}
          label="Game panels" position="mobile">
          {mobile !== null && content(mobile)}
        </Dock>
      ) : (
        <>
          <Dock game={game} tabs={leftTabs} active={left} onChange={setLeft}
            label="Message panels" position="left">{content(left)}</Dock>
          <Dock game={game} tabs={rightTabs} active={right} onChange={setRight}
            label="Character panels" position="right">{content(right)}</Dock>
        </>
      )}
      <InteractionMenu game={game} />
      {conversation && <ConversationPanel game={game} conversation={conversation}
        key={`${conversation.conversationId}:${conversation.nodeId}`} />}
      <ShopPanel game={game} />
      <BankPanel game={game} />
      <QuestOverlay game={game} />
    </>
  );
}

export default function UiRoot(props: Props) {
  const [debugMode, setDebugMode] = useState(false);
  const profile = useDeviceProfile(props.game);
  useKeyboardInsets();
  const registered = props.registration.phase === "registered";

  return (
    <div className={styles.root} data-layout={profile.isMobileLayout
      ? (profile.isPortrait ? "portrait" : "landscape") : "desktop"}>
      {registered && <Hud game={props.game} profile={profile} name={props.registration.name} debugMode={debugMode} />}
      <PauseMenu game={props.game} registration={props.registration}
        authenticated={props.authenticated} guest={props.guest} onLogout={props.onLogout}
        debugMode={debugMode} onToggleDebugMode={() => setDebugMode(enabled => !enabled)} />
      <OnboardingOverlay allowGuests={props.allowGuests} signInEnabled={props.signInEnabled}
        onGuest={props.onGuest} state={props.registration} onRegister={props.onRegister}
        onLogin={props.onLogin} onRetry={props.onRetry} onStayConnected={props.onStayConnected} />
    </div>
  );
}
