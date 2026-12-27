import type { ClientMsg, GameMode, ServerMsg } from '@ebt/shared';
import { useGameStore } from '../store/gameStore';
import type { EngineController } from '../engine/EngineController';
import { AudioManager } from '../audio/AudioManager';

const SESSION_KEY = 'ebt_session_v2';

interface SavedSession {
  roomId: string;
  sessionToken: string;
}

class NetClientClass {
  private ws: WebSocket | null = null;
  private engine: EngineController | null = null;
  private reconnectAttempt = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private slowTimer: ReturnType<typeof setTimeout> | null = null;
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

  public async connectWithWake(opts: {
    roomId?: string;
    create?: GameMode;
    name?: string;
    avatarId?: string;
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
    };

    store.setConnStatus('connecting', '');

    if (this.slowTimer) {
      clearTimeout(this.slowTimer);
      this.slowTimer = null;
    }
    this.slowTimer = setTimeout(() => {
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
      if (this.slowTimer) {
        clearTimeout(this.slowTimer);
        this.slowTimer = null;
      }
      this.scheduleReconnect();
      return;
    }
    if (this.slowTimer) {
      clearTimeout(this.slowTimer);
      this.slowTimer = null;
    }

    this.openSocket();
  }

  public disconnect(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.slowTimer) {
      clearTimeout(this.slowTimer);
      this.slowTimer = null;
    }
    if (this.ws) {
      const old = this.ws;
      this.ws = null;
      old.onopen = null;
      old.onmessage = null;
      old.onclose = null;
      old.onerror = null;
      try {
        old.close(1000, 'Client disconnect');
      } catch {
        // ignore
      }
    }
  }

  private openSocket(): void {
    if (this.ws) {
      const old = this.ws;
      this.ws = null;
      old.onopen = null;
      old.onmessage = null;
      old.onclose = null;
      old.onerror = null;
      try { old.close(); } catch { /* ignore */ }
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
      try { msg = JSON.parse(String(ev.data)) as ServerMsg; } catch { return; }

      if (msg.type === 'welcome') {
        this.saveSession(msg.roomId, msg.sessionToken);
        if (this.lastHello) {
          this.lastHello.roomId = msg.roomId;
          this.lastHello.sessionToken = msg.sessionToken;
        }
        const desired = `/r/${msg.roomId}`;
        if (window.location.pathname !== desired) {
          window.history.replaceState({}, '', desired);
        }
      } else if (msg.type === 'state') {
        useGameStore.getState().setRoomState(msg.state);
        this.engine?.syncRoomState(msg.state);
      } else if (msg.type === 'shop_delta') {
        useGameStore.getState().applyShopDelta(msg);
      } else if (msg.type === 'combat') {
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
      useGameStore.getState().setConnStatus('disconnected', 'Mất kết nối máy chủ — đang tự kết nối lại...');
      this.scheduleReconnect();
    };

    ws.onerror = () => ws.close();
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer) return;
    const delay = Math.min(10_000, 1000 * Math.pow(1.6, this.reconnectAttempt++));
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.lastHello) void this.connectWithWake(this.lastHello);
    }, delay);
  }

  public send(msg: ClientMsg): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }
}

export const NetClient = new NetClientClass();
