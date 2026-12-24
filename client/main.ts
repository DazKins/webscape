import "./ui/theme.css";
import { prepareModelAssets } from "./game/assets/constructionClient";
import UiRoot from "./ui/uiRoot.tsx";
import { WebSocketClient } from "./ws.js";
import { createCommand } from "./command/command.ts";
import Game from "./game/game.ts";
import { createRoot } from "react-dom/client";
import React from "react";
import type { RegistrationViewState } from "./ui/components/onboardingOverlay.tsx";

let accountId = "";
let csrfToken = "";
let authenticated = false;
let guest = false;
// Deliberately page-local: refreshing must not restore a guest from its cookie.
let pageGuestAccountId = "";
let allowGuests = false;
let signInEnabled = false;
let username = "";
let authGeneration = 0;
let takeoverNextConnection = false;
let idleTimeoutMs = 15 * 60 * 1000;
let idleDeadline = 0;
let lastActivitySent = 0;
const loginFailed = new URLSearchParams(location.search).get("login") === "failed";
if (loginFailed) history.replaceState(null, "", location.pathname);

const sceneLayerRoot = document.getElementById("sceneLayerRoot")!;
const hudLayerRoot = document.getElementById("hudLayerRoot")!;

const game = new Game(sceneLayerRoot, hudLayerRoot);

const uiRoot = document.getElementById("uiLayerRoot")!;
const root = createRoot(uiRoot);

let registration: RegistrationViewState = {
  phase: "connecting",
  name: "",
  error: "",
};

function renderUi() {
  const inGame = registration.phase === "registered";
  sceneLayerRoot.style.visibility = inGame ? "visible" : "hidden";
  hudLayerRoot.style.visibility = inGame ? "visible" : "hidden";
  game.setRegistrationBlocked(!inGame);
  root.render(
    React.createElement(UiRoot, {
      game,
      registration,
      onRegister: register,
      onLogin: () => { location.assign("/auth/login"); },
      onRetry: () => {
        takeoverNextConnection = registration.phase === "activeElsewhere";
        wsClient.disconnect();
        setRegistration({ phase: "connecting", error: "", idleWarningUntil: undefined });
        void wsClient.connect();
      },
      onStayConnected: () => reportActivity(true),
      onLogout: () => { void logout(); },
      authenticated,
      guest,
      allowGuests,
      signInEnabled,
      onGuest: () => { void startGuest(); },
    })
  );
}

function setRegistration(update: Partial<RegistrationViewState>) {
  registration = { ...registration, ...update };
  renderUi();
}

function register(name: string, takeover = false) {
  const normalizedName = name.trim();
  setRegistration({ phase: "registering", name: normalizedName, error: "" });
  wsClient.sendMessage(
    createCommand("register", { ...(username ? {} : { name: normalizedName }), ...(takeover ? { takeover: true } : {}) })
  );
}

renderUi();

async function checkSession(): Promise<boolean> {
  const generation = authGeneration;
  const response = await fetch("/auth/session", { cache: "no-store", signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error("Session check failed");
  const session = await response.json();
  if (generation !== authGeneration) return false;
  if (session.authenticated && session.guest && session.accountId !== pageGuestAccountId) {
    const ended = await fetch("/auth/logout", {
      method: "POST", headers: { "X-CSRF-Token": session.csrfToken }, signal: AbortSignal.timeout(10000),
    });
    if (!ended.ok) throw new Error("Could not end previous guest session");
    if (generation !== authGeneration) return false;
    return checkSession();
  }
  guest = session.guest === true;
  allowGuests = session.allowGuests === true;
  signInEnabled = session.signInEnabled === true;
  username = typeof session.username === "string" ? session.username : "";
  if (!session.authenticated) {
    authenticated = false;
    csrfToken = "";
    game.clearSession();
    setRegistration({ phase: "signedOut", name: "", error: loginFailed ? "Sign-in did not complete. Please try again." : "" });
    return false;
  }
  if (accountId && accountId !== session.accountId) {
    // A full reload also clears React panel history and pending presentation events.
    wsClient.disconnect();
    game.clearSession();
    location.reload();
    return false;
  }
  authenticated = true;
  csrfToken = session.csrfToken;
  accountId = session.accountId;
  if (username) registration.name = username;
  else if (!guest && !registration.name) registration.name = localStorage.getItem(`playerName:${accountId}`) ?? "";
  if (guest && !registration.name) {
    registration.name = `guest-${Math.floor(Math.random() * 36 ** 5).toString(36).padStart(5, "0")}`;
  }
  return true;
}

async function startGuest() {
  if (registration.phase !== "signedOut") return;
  authGeneration++;
  wsClient.disconnect();
  setRegistration({ phase: "connecting", name: "", error: "" });
  try {
    const response = await fetch("/auth/guest", { method: "POST", signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error("Guest login failed");
    const session = await response.json();
    pageGuestAccountId = session.accountId;
    accountId = "";
    await wsClient.connect();
  } catch {
    setRegistration({ phase: "signedOut", error: "Could not start a guest session. Please try again." });
  }
}

async function logout() {
  authGeneration++;
  wsClient.disconnect();
  game.clearSession();
  setRegistration({ phase: "signingOut", error: "" });
  try {
    const response = await fetch("/auth/logout", {
      method: "POST", headers: { "X-CSRF-Token": csrfToken }, signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error("Logout failed");
    location.replace("/");
  } catch {
    setRegistration({ phase: "connectionError", error: "Could not sign out. Retry sign-out or reconnect." });
  }
}

const wsClient = new WebSocketClient({
  beforeConnect: checkSession,
  registerOnOpen: () => !!registration.name,
  onUnavailable: () => setRegistration({ phase: "connectionError", error: "Could not connect. Please try again." }),
  onConnect: () => {
    if (registration.name) {
      const takeover = takeoverNextConnection;
      takeoverNextConnection = false;
      register(registration.name, takeover);
    } else {
      setRegistration({ phase: "nameEntry", error: "" });
    }
  },
  onDisconnect: (event) => {
    game.clearSession();
    if (event.code === 4001) {
      authenticated = false;
      csrfToken = "";
      setRegistration({ phase: "signedOut", error: "Your session has ended. Please start a new session.", idleWarningUntil: undefined });
    } else if (event.code === 4003) {
      setRegistration({ phase: "replaced", error: "", idleWarningUntil: undefined });
    } else if (event.code === 4002 || (registration.phase === "registered" && idleDeadline > 0 && Date.now() >= idleDeadline)) {
      endForInactivity();
    } else {
      setRegistration({ phase: registration.name ? "reconnecting" : "connecting", error: "", idleWarningUntil: undefined });
    }
  },
  onError: (error) => {
    console.error("WebSocket error:", error);
  },
  onMessage: (msg: any) => {
    const type = msg.metadata.type;
    const data = msg.data;

    switch (type) {
      case "bankResult":
        game.handleBankResult(data);
        break;
      case "tradeResult":
        game.handleTradeResult(data);
        break;
      case "gameUpdate":
        game.handleGameUpdate(data);
        // Direct registration can precede world and chunkUpdate. Keep the
        // scene and HUD blocked until we have applied the player's snapshot.
        if (registration.phase === "registering" && game.myPlayerId) {
          setRegistration({ phase: "registered", error: "", idleWarningUntil: undefined });
        }
        break;
      case "world":
        game.registerWorld(data);
        break;
      case "chunkUpdate":
        game.handleChunkUpdate(data);
        break;
      case "registered":
        idleDeadline = Date.now() + idleTimeoutMs;
        lastActivitySent = 0;
        game.registerMyPlayerId(data.entityId);
        if (!guest && !username) window.localStorage.setItem(`playerName:${accountId}`, data.name);
        registration.name = data.name;
        break;
      case "inactivity":
        idleTimeoutMs = data.timeoutMs;
        idleDeadline = Date.now() + data.remainingMs;
        setRegistration({ idleWarningUntil: data.warning ? idleDeadline : undefined });
        break;
      case "registrationFailed":
        if (data.code === "playerAlreadyActive") {
          wsClient.disconnect();
          game.clearSession();
          setRegistration({ phase: "activeElsewhere", error: "", idleWarningUntil: undefined });
          break;
        }
        setRegistration({
          phase: username || guest ? "connectionError" : "nameEntry",
          error: data.reason || "Registration failed. Please try again.",
        });
        break;
      case "conversation":
        game.handleConversation(data);
        break;
      case "questCompleted":
        game.handleQuestCompleted(data);
        break;
      case "questStarted":
        game.handleQuestStarted(data);
        break;
      case "adminCommandResult":
        game.handleAdminCommandResult(data);
        break;
      case "chatMessage":
        game.handleChatMessage(data);
        break;
      case "combatResolved":
        game.handleCombatResolved(data);
        break;
      case "itemPickedUp":
        game.handleItemPickedUp(data);
        break;
      case "combatProjectileLaunched":
        game.handleCombatProjectileLaunched(data);
        break;
      default:
        console.warn("Unknown message type:", type);
    }
  },
});

function endForInactivity() {
  wsClient.disconnect();
  game.clearSession();
  setRegistration({ phase: "inactive", error: "", idleWarningUntil: undefined });
}

function reportActivity(force = false) {
  if (registration.phase !== "registered" || !wsClient.isConnected) return;
  const now = Date.now();
  if (idleDeadline > 0 && now >= idleDeadline) { endForInactivity(); return; }
  // Send only in response to input, never from an interval or visibility event.
  if (!force && !registration.idleWarningUntil && now - lastActivitySent < Math.min(10000, idleTimeoutMs / 4)) return;
  lastActivitySent = now;
  idleDeadline = now + idleTimeoutMs;
  wsClient.sendMessage(createCommand("activity", {}));
}

for (const type of ["pointerdown", "keydown", "wheel"] as const) {
  document.addEventListener(type, (event) => {
    // Let the warning button complete its click before dismissing the warning.
    if (event.target instanceof Element && event.target.closest("[data-inactivity-warning]")) return;
    if (event.isTrusted && !(event instanceof KeyboardEvent && event.repeat)) reportActivity();
  }, { capture: true, passive: true });
}
// A suspended tab may resume before its close event is delivered.
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && registration.phase === "registered" && idleDeadline > 0 && Date.now() >= idleDeadline) endForInactivity();
});

game.registerWsClient(wsClient);

void prepareModelAssets().catch(error => console.error("Model preparation failed", error)).finally(() => wsClient.connect());

// Avoid rendering at 120/144+ FPS on high-refresh displays.
const FRAME_INTERVAL_MS = 1000 / 60;
let previousFrameTime: number | null = null;
let nextFrameTime = 0;
let animationFrameId = 0;

function animate(frameTime: number) {
  if (document.hidden) return;
  animationFrameId = requestAnimationFrame(animate);
  if (frameTime < nextFrameTime - 0.5) return;

  const deltaSeconds =
    previousFrameTime === null ? 0 : Math.min((frameTime - previousFrameTime) / 1000, 0.1);
  previousFrameTime = frameTime;
  // Keep the cadence across skipped refreshes, without catching up after a stall.
  nextFrameTime = Math.max(nextFrameTime + FRAME_INTERVAL_MS, frameTime);

  if (registration.phase === "registered") game.update(deltaSeconds);
}

function resetAnimationLoop() {
  cancelAnimationFrame(animationFrameId);
  previousFrameTime = null;
  nextFrameTime = 0;
  if (!document.hidden) animationFrameId = requestAnimationFrame(animate);
}

document.addEventListener("visibilitychange", resetAnimationLoop);
resetAnimationLoop();
