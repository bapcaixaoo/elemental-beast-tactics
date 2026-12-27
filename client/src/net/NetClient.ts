import type { BotDifficulty, ClientMsg, ServerMsg } from '@ebt/shared';
import { useGameStore } from '../store/gameStore';
import type { EngineController } from '../engine/EngineController';
import { AudioManager } from '../audio/AudioManager';

const SESSION_KEY = 'ebt_session_v1';

interface SavedSession {
  roomId: string;
  sessionToken: string;
}

class NetClientClass {
  private ws: WebSocket | null = null;
  private engine: EngineController | null = null;
  private reconnectAttempt = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private lastHello: Omit<Extract<ClientMsg, { type: 'hello' }>, 'type'> | null = null;

  public bindEngine(engine: EngineController | null): void {
    this.engine = engine;
  }

  private getWsUrl(): string {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/ws`;
  }

  private loadSavedSession(): SavedSession | null {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      return raw ? (JSON.parse(raw) as SavedSession) : null;
    } catch {
      return null;
    }
  }

  private saveSession(roomId: string, sessionToken: string): void {
    try {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify({ roomId, sessionToken }));
    } catch {
      // ignore
    }
  }

  /** Probes /healthz first to gracefully handle Render Free Cold Start (10-45s) */
  public async connectWithWake(opts: {
    roomId?: string;
    create?: 'pvp' | 'solo';
    name?: string;
    avatarId?: string;
    botDifficulty?: BotDifficulty;
  }): Promise<void> {
    const store = useGameStore.getState();
    const saved = this.loadSavedSession();
    const sessionToken = opts.roomId && saved?.roomId === opts.roomId ? saved.sessionToken : undefined;

    this.lastHello = {
      roomId: opts.roomId,
      sessionToken,
      create: opts.create,
      name: opts.name,
      avatarId: opts.avatarId,
      botDifficulty: opts.botDifficulty,
    };

    store.setConnStatus('connecting', '');

    // Quick healthz check; if slow, display friendly Render wake UI
    const slowTimer = setTimeout(() => {
      useGameStore
        .getState()
        .setConnStatus('waking', 'Đang đánh thức máy chủ Render Free (có thể mất 10–45 giây)...');
    }, 1200);

    try {
      const res = await fetch('/healthz', { cache: 'no-store' });
      if (!res.ok) throw new Error('Health not ok');
    } catch {
      useGameStore
        .getState()
        .setConnStatus('waking', 'Máy chủ đang khởi động lại — sẽ tự kết nối lại...');
      clearTimeout(slowTimer);
      this.scheduleReconnect();
      return;
    }
    clearTimeout(slowTimer);

    this.openSocket();
  }

  private openSocket(): void {
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }

    const ws = new WebSocket(this.getWsUrl());
    this.ws = ws;

    ws.onopen = () => {
      this.reconnectAttempt = 0;
      useGameStore.getState().setConnStatus('connected', '');
      if (this.lastHello) {
        this.send({ type: 'hello', ...this.lastHello });
      }
    };

    ws.onmessage = (ev) => {
      let msg: ServerMsg;
      try {
        msg = JSON.parse(String(ev.data)) as ServerMsg;
      } catch {
        return;
      }

      if (msg.type === 'welcome') {
        this.saveSession(msg.roomId, msg.sessionToken);
        if (this.lastHello) {
          this.lastHello.roomId = msg.roomId;
          this.lastHello.sessionToken = msg.sessionToken;
        }
        // Reflect /r/:roomId cleanly in URL bar
        const desired = `/r/${msg.roomId}`;
        if (window.location.pathname !== desired) {
          window.history.replaceState({}, '', desired);
        }
      } else if (msg.type === 'state') {
        useGameStore.getState().setRoomState(msg.state);
        this.engine?.syncRoomState(msg.state);
      } else if (msg.type === 'combat') {
        // Bypass React for 10 Hz movement; EngineController interpolates at 60 FPS!
        this.engine?.syncCombatFrame(msg.frame);
      } else if (msg.type === 'event') {
        this.engine?.handleCombatEvent(msg.event);
      } else if (msg.type === 'error') {
        useGameStore.getState().showError(msg.message);
        AudioManager.playSfx('sfx_error');
      }
    };

    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      useGameStore
        .getState()
        .setConnStatus('disconnected', 'Mất kết nối máy chủ — đang tự kết nối lại...');
      this.scheduleReconnect();
    };

    ws.onerror = () => {
      ws.close();
    };
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer) return;
    const delay = Math.min(10_000, 1000 * Math.pow(1.6, this.reconnectAttempt++));
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.lastHello) {
        void this.connectWithWake(this.lastHello);
      }
    }, delay);
  }

  public send(msg: ClientMsg): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }
}

export const NetClient = new NetClientClass();
