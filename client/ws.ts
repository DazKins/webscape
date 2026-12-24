type WebSocketClientOptions = {
  maxReconnectAttempts?: number;
  reconnectDelay?: number;
  beforeConnect?: () => Promise<boolean>;
  registerOnOpen?: () => boolean;
  onConnect?: () => void;
  onDisconnect?: (event: CloseEvent) => void;
  onUnavailable?: () => void;
  onError?: (event: Event) => void;
  onMessage?: (data: any) => void;
};

export class WebSocketClient {
  private ws?: WebSocket;
  private timer?: number;
  private generation = 0;
  private streamId = "";
  private worldReady = false;
  private stopped = true;
  private connecting = false;
  private attempts = 0;
  isConnected = false;

  constructor(private options: WebSocketClientOptions = {}) {}

  async connect() {
    if (this.connecting || this.isConnected) return;
    this.stopped = false;
    this.connecting = true;
    const generation = this.generation;
    try {
      const allowed = await (this.options.beforeConnect?.() ?? Promise.resolve(true));
      if (this.stopped || generation !== this.generation) return;
      if (!allowed) { this.stopped = true; return; }
      const protocol = location.protocol === "https:" ? "wss" : "ws";
      const query = this.options.registerOnOpen?.() ? "?register=immediate" : "";
      const ws = new WebSocket(`${protocol}://${location.host}/ws${query}`);
      this.ws = ws;
      const current = () => !this.stopped && generation === this.generation && this.ws === ws;
      ws.onopen = () => {
        if (!current()) { ws.close(); return; }
        this.isConnected = true;
        this.attempts = 0;
        this.options.onConnect?.();
      };
      ws.onmessage = (event) => {
        if (!current()) return;
        try {
          const message = JSON.parse(event.data);
          if (message.metadata?.type === "world") { this.streamId = message.streamId ?? ""; this.worldReady = false; }
          if (message.metadata?.type === "gameUpdate") this.worldReady = true;
          this.options.onMessage?.(message);
        }
        catch (error) { console.error("Invalid game message", error); }
      };
      ws.onclose = (event) => {
        if (!current()) return;
        this.ws = undefined;
        this.isConnected = false;
        this.worldReady = false;
        // Intentional game-session endings require a user action to reconnect.
        if (event.code === 4001 || event.code === 4002 || event.code === 4003) this.stopped = true;
        this.options.onDisconnect?.(event);
        this.reconnect();
      };
      ws.onerror = (event) => { if (current()) this.options.onError?.(event); };
    } catch {
      if (!this.stopped && generation === this.generation) this.reconnect();
    } finally {
      if (generation === this.generation) this.connecting = false;
    }
  }

  private reconnect() {
    if (this.stopped) return;
    if (this.attempts++ >= (this.options.maxReconnectAttempts ?? 5)) {
      this.options.onUnavailable?.();
      return;
    }
    this.timer = window.setTimeout(() => { void this.connect(); }, this.options.reconnectDelay ?? 1000);
  }

  sendMessage(message: any) {
    if (!this.worldReady && message.type !== "register" && message.type !== "activity") return;
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ ...message, streamId: this.streamId }));
  }

  disconnect() {
    this.worldReady = false;
    this.stopped = true;
    this.generation++;
    this.connecting = false;
    this.isConnected = false;
    this.attempts = 0;
    window.clearTimeout(this.timer);
    this.ws?.close();
    this.ws = undefined;
  }
}
