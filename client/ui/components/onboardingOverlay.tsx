import { type FormEvent, useEffect, useRef, useState } from "react";
import { Glyph, Ornament } from "./glyph";
import panel from "./uiPanel.module.css";
import styles from "./onboardingOverlay.module.css";

export type RegistrationPhase =
  | "inactive"
  | "replaced"
  | "activeElsewhere"
  | "signedOut"
  | "signingOut"
  | "connectionError"
  | "connecting"
  | "nameEntry"
  | "registering"
  | "reconnecting"
  | "registered";

export type RegistrationViewState = {
  idleWarningUntil?: number;
  phase: RegistrationPhase;
  name: string;
  error: string;
};

type Props = {
  allowGuests: boolean;
  signInEnabled: boolean;
  onGuest: () => void;
  state: RegistrationViewState;
  onRegister: (name: string) => void;
  onLogin: () => void;
  onRetry: () => void;
  onStayConnected: () => void;
};

function validateName(name: string): string {
  const normalized = name.trim();
  if (normalized.length === 0) {
    return "Please enter a name.";
  }
  if (Array.from(normalized).length > 24) {
    return "Your name must be 24 characters or fewer.";
  }
  return "";
}

export default function OnboardingOverlay({ state, allowGuests, signInEnabled, onGuest, onRegister, onLogin, onRetry, onStayConnected }: Props) {
  const [name, setName] = useState(state.name);
  const [validationError, setValidationError] = useState("");
  const [serverError, setServerError] = useState(state.error);
  const [now, setNow] = useState(Date.now());
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setName(state.name);
  }, [state.name]);

  useEffect(() => {
    setServerError(state.error);
  }, [state.error]);

  useEffect(() => {
    if (state.phase === "nameEntry") {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [state.phase]);

  useEffect(() => {
    if (!state.idleWarningUntil) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [state.idleWarningUntil]);

  if (state.phase === "registered") {
    if (!state.idleWarningUntil) return null;
    const seconds = Math.max(0, Math.ceil((state.idleWarningUntil - now) / 1000));
    return (
      <div className={styles.warning} data-inactivity-warning role="region" aria-label="Inactivity warning"
        onPointerDown={(event) => event.stopPropagation()} onClick={(event) => event.stopPropagation()}>
        <p role="status">You’ll be disconnected for inactivity in {seconds} seconds.</p>
        <button className={panel.primary} type="button" onClick={onStayConnected}>Stay connected</button>
      </div>
    );
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const error = validateName(name);
    setValidationError(error);
    if (!error) {
      onRegister(name);
    }
  };

  const error = validationError || serverError;
  const isNameEntry = state.phase === "nameEntry";

  return (
    <div className={styles.backdrop} role="presentation">
      <section
        className={styles.card}
        role="dialog"
        aria-modal="true"
        aria-labelledby="onboarding-title"
        aria-describedby="onboarding-description"
      >
        <div className={styles.brand}>
          <Ornament><Glyph name="crest" size={56} /></Ornament>
          <div>Webscape</div>
        </div>
        {state.phase === "inactive" || state.phase === "replaced" || state.phase === "activeElsewhere" ? (
          <div>
            <h1 id="onboarding-title">{state.phase === "inactive" ? "Disconnected for inactivity" : state.phase === "replaced" ? "Your game was opened elsewhere" : "Already playing elsewhere"}</h1>
            <p id="onboarding-description" className={styles.description}>
              {state.phase === "inactive" ? "You’re still signed in. Rejoin whenever you’re ready." : state.phase === "replaced" ? "This game connection has ended. You’re still signed in." : "Continue here to end your other game connection and bring your character to this device."}
            </p>
            <button className={panel.primary} type="button" onClick={onRetry}>{state.phase === "activeElsewhere" ? "Continue here" : "Rejoin game"}</button>
          </div>
        ) : state.phase === "signedOut" || state.phase === "connectionError" ? (
          <div>
            <h1 id="onboarding-title">{state.phase === "signedOut" ? "Your adventure awaits" : "The path is interrupted"}</h1>
            <p id="onboarding-description" className={styles.description}>
              {state.phase === "connectionError" ? "Check your connection, then try again."
                : signInEnabled ? "Sign in to save your progress and return to your character."
                : "Play without an account."}
            </p>
            {state.error && <p role="alert" className={styles.error}>{state.error}</p>}
            {state.phase === "signedOut" ? (
              <div className={styles.loginActions}>
                {signInEnabled && <button className={panel.primary} type="button" onClick={onLogin}>Sign in</button>}
                {allowGuests && <button className={signInEnabled ? panel.action : panel.primary} type="button" onClick={onGuest}>Play as guest</button>}
                {allowGuests && <small>Guest progress is lost when you refresh or leave this page.</small>}
              </div>
            ) : <button className={panel.primary} type="button" onClick={onRetry}>Reconnect</button>}
          </div>
        ) : isNameEntry ? (
          <form onSubmit={handleSubmit} noValidate>
            <h1 id="onboarding-title">Name your adventurer</h1>
            <p id="onboarding-description" className={styles.description}>
              Choose the name other travelers will see in the world.
            </p>
            <label className={styles.label} htmlFor="adventurer-name">
              Display name
            </label>
            <input
              ref={inputRef}
              id="adventurer-name"
              className={error ? styles.inputError : ""}
              type="text"
              value={name}
              maxLength={48}
              autoComplete="nickname"
              enterKeyHint="go"
              aria-invalid={Boolean(error)}
              aria-describedby={error ? "name-error" : "name-hint"}
              onChange={(event) => {
                setName(event.target.value);
                setValidationError("");
                setServerError("");
              }}
            />
            <div className={styles.feedback} aria-live="polite">
              {error ? (
                <span id="name-error" className={styles.error}>{error}</span>
              ) : (
                <span id="name-hint">1–24 characters</span>
              )}
            </div>
            <button className={panel.primary} type="submit">Start my adventure</button>
          </form>
        ) : (
          <div className={styles.status} aria-live="polite">
            <div className={styles.spinner} aria-hidden="true">
              <Glyph name="star" size={16} />
            </div>
            <h1 id="onboarding-title">
              {state.phase === "signingOut" ? "Signing out…" : state.phase === "reconnecting"
                ? "Finding the path back…"
                : state.phase === "connecting"
                  ? "Opening the way…"
                  : "Entering the world…"}
            </h1>
            <p id="onboarding-description" className={styles.description}>
              {state.phase === "reconnecting"
                ? "Your connection was interrupted. Rejoining automatically."
                : state.name
                  ? `Preparing your adventure, ${state.name}.`
                  : "Connecting to the realm."}
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
