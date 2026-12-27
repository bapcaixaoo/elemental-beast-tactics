import crypto from 'node:crypto';
import type { WebSocket } from 'ws';
import {
  AVATAR_DEFS,
  EMPTY_ROOM_GC_MS,
  FINISHED_ROOM_GC_MS,
  MAX_ROOMS,
  RECONNECT_GRACE_MS,
  STALE_ROOM_GC_MS,
  TICK_MS,
  GameSession,
  type ClientMsg,
  type CombatEvent,
  type CombatFrameSnapshot,
  type GameMode,
  type ServerMsg,
  type Side,
} from '@ebt/shared';

interface ClientSlot {
  ws: WebSocket | null;
  sessionToken: string;
  disconnectedAt: number | null;
}

export class GameRoom {
  public readonly roomId: string;
  public readonly session: GameSession;
  public readonly clients: [ClientSlot | null, ClientSlot | null] = [null, null];
  public createdAt = Date.now();
  public lastActivityAt = Date.now();
  public finishedAt: number | null = null;
  public emptySince: number | null = null;

  private combatInterval: ReturnType<typeof setInterval> | null = null;
  private phaseTimer: ReturnType<typeof setTimeout> | null = null;
  private phaseSeq = 0;
  private disposed = false;

  constructor(roomId: string, mode: GameMode) {
    this.roomId = roomId;
    this.session = new GameSession(roomId, mode, Math.floor(Math.random() * 0x7fffffff));
  }

  public isDisposed(): boolean {
    return this.disposed;
  }

  public connectedCount(): number {
    let n = 0;
    if (this.clients[0]?.ws) n++;
    if (this.clients[1]?.ws) n++;
    return n;
  }

  public sendTo(side: Side, msg: ServerMsg): void {
    const ws = this.clients[side]?.ws;
    if (ws && ws.readyState === 1 /* OPEN */) {
      ws.send(JSON.stringify(msg));
    }
  }

  public broadcastState(): void {
    for (const s of [0, 1] as Side[]) {
      if (this.clients[s]?.ws) {
        this.sendTo(s, { type: 'state', state: this.session.getPublicState(s) });
      }
    }
  }

  public broadcastEvent(event: CombatEvent): void {
    const raw = JSON.stringify({ type: 'event', event } satisfies ServerMsg);
    for (const s of [0, 1] as Side[]) {
      const ws = this.clients[s]?.ws;
      if (ws && ws.readyState === 1) ws.send(raw);
    }
  }

  public broadcastCombat(frame: CombatFrameSnapshot): void {
    const raw = JSON.stringify({ type: 'combat', frame } satisfies ServerMsg);
    for (const s of [0, 1] as Side[]) {
      const ws = this.clients[s]?.ws;
      if (ws && ws.readyState === 1) ws.send(raw);
    }
  }

  public attachClient(ws: WebSocket, side: Side, name?: string, avatarId?: string): string {
    const existing = this.clients[side];
    const token = existing?.sessionToken ?? crypto.randomBytes(12).toString('hex');
    this.clients[side] = { ws, sessionToken: token, disconnectedAt: null };
    this.session.players[side].connected = true;
    this.session.players[side].active = side === 0 || this.session.mode === 'coop';
    this.emptySince = null;
    this.lastActivityAt = Date.now();

    if (name && name.trim().length >= 2) {
      this.session.players[side].name = name.trim().slice(0, 16);
    }
    if (avatarId && AVATAR_DEFS.some((a) => a.id === avatarId)) {
      const oppSide: Side = side === 0 ? 1 : 0;
      if (this.session.players[oppSide].avatarId !== avatarId) {
        this.session.players[side].avatarId = avatarId;
      }
    }

    this.sendTo(side, { type: 'welcome', roomId: this.roomId, sessionToken: token, mySide: side });
    this.broadcastState();
    return token;
  }

  public findSideByToken(token?: string): Side | null {
    if (!token) return null;
    if (this.clients[0]?.sessionToken === token) return 0;
    if (this.clients[1]?.sessionToken === token) return 1;
    return null;
  }

  public detachSocket(ws: WebSocket): void {
    for (const s of [0, 1] as Side[]) {
      if (this.clients[s]?.ws === ws) {
        this.clients[s]!.ws = null;
        this.clients[s]!.disconnectedAt = Date.now();
        this.session.players[s].connected = false;
      }
    }
    if (this.connectedCount() === 0) {
      this.emptySince = Date.now();
    }
    this.broadcastState();
  }

  public clearTimers(): void {
    if (this.combatInterval) {
      clearInterval(this.combatInterval);
      this.combatInterval = null;
    }
    if (this.phaseTimer) {
      clearTimeout(this.phaseTimer);
      this.phaseTimer = null;
    }
  }

  public getActiveTimerCount(): number {
    return (this.combatInterval ? 1 : 0) + (this.phaseTimer ? 1 : 0);
  }

  public cleanupMatch(): void {
    this.phaseSeq++;
    this.clearTimers();
    this.finishedAt = null;
    this.session.cleanupMatch();
  }

  private schedulePhaseDeadline(): void {
    if (this.phaseTimer) {
      clearTimeout(this.phaseTimer);
      this.phaseTimer = null;
    }
    const expectedEpoch = this.session.matchEpoch;
    const expectedSeq = this.phaseSeq;
    const ms = Math.max(250, this.session.phaseEndsAt - Date.now());
    this.phaseTimer = setTimeout(() => {
      this.phaseTimer = null;
      this.onPhaseTimeout(expectedEpoch, expectedSeq);
    }, ms);
  }

  private onPhaseTimeout(expectedEpoch: number, expectedSeq: number): void {
    if (this.disposed) return;
    if (this.session.matchEpoch !== expectedEpoch || this.phaseSeq !== expectedSeq) return;
    if (this.session.phase === 'augment') {
      for (const s of this.session.getActiveSides()) {
        const ch = this.session.players[s].augmentChoices;
        if (ch && ch.length > 0) this.session.pickAugment(s, ch[Math.min(1, ch.length - 1)]);
      }
      this.afterPhaseTransition();
    } else if (this.session.phase === 'prep') {
      this.session.startCombat();
      this.afterPhaseTransition();
    } else if (this.session.phase === 'round_result') {
      this.session.advanceAfterRoundResult();
      this.afterPhaseTransition();
    }
  }

  private afterPhaseTransition(): void {
    if (this.disposed) return;
    this.phaseSeq++;
    const phase = this.session.phase;

    if (phase === 'combat') {
      if (this.phaseTimer) {
        clearTimeout(this.phaseTimer);
        this.phaseTimer = null;
      }
      this.startCombatLoop();
      this.broadcastState();
      return;
    }

    this.stopCombatLoop();

    if (phase === 'game_over' || phase === 'victory_final') {
      this.clearTimers();
      if (phase === 'game_over') this.finishedAt = Date.now();
      for (const ev of this.session.drainEvents()) this.broadcastEvent(ev);
      this.broadcastState();
      return;
    }

    // Drain any deferred board+bench merge / synergy / 9G unlock events emitted on phase transitions
    for (const ev of this.session.drainEvents()) this.broadcastEvent(ev);
    this.schedulePhaseDeadline();
    this.broadcastState();
  }

  private startCombatLoop(): void {
    if (this.combatInterval) clearInterval(this.combatInterval);
    const expectedEpoch = this.session.matchEpoch;
    const expectedLevel = this.session.level;
    this.combatInterval = setInterval(() => {
      if (
        this.disposed ||
        this.session.phase !== 'combat' ||
        this.session.matchEpoch !== expectedEpoch ||
        this.session.level !== expectedLevel
      ) {
        this.stopCombatLoop();
        return;
      }
      const frame = this.session.stepCombat();
      if (frame) this.broadcastCombat(frame);

      if (this.session.phase !== 'combat') {
        this.stopCombatLoop();
        this.afterPhaseTransition();
      }
    }, TICK_MS);
  }

  private stopCombatLoop(): void {
    if (this.combatInterval) {
      clearInterval(this.combatInterval);
      this.combatInterval = null;
    }
  }

  public handleMessage(side: Side, msg: ClientMsg): void {
    if (this.disposed) return;
    this.lastActivityAt = Date.now();
    const s = this.session;

    switch (msg.type) {
      case 'update_profile': {
        if (s.phase !== 'lobby') return;
        if (msg.name && msg.name.trim().length >= 2) {
          s.players[side].name = msg.name.trim().slice(0, 16);
        }
        if (msg.avatarId && AVATAR_DEFS.some((a) => a.id === msg.avatarId)) {
          const opp: Side = side === 0 ? 1 : 0;
          if (s.mode === 'coop' && s.players[opp].connected && s.players[opp].avatarId === msg.avatarId) {
            this.sendTo(side, { type: 'error', message: 'Thú đại diện đã được đồng đội chọn!' });
            return;
          }
          s.players[side].avatarId = msg.avatarId;
        }
        this.broadcastState();
        break;
      }
      case 'start_solo': {
        if (s.phase !== 'lobby') return;
        s.mode = 'solo';
        s.players[1].active = false;
        s.startMatch();
        this.afterPhaseTransition();
        break;
      }
      case 'create_coop': {
        if (s.phase !== 'lobby') return;
        s.mode = 'coop';
        s.players[1].active = true;
        s.players[0].ready = false;
        s.players[1].ready = false;
        this.broadcastState();
        break;
      }
      case 'toggle_ready': {
        if (s.phase === 'lobby') {
          s.toggleReady(side);
          const allReady = s.getActiveSides().every((ps) => {
            if (s.mode === 'coop' && ps === 1 && !this.clients[1]?.ws) return false;
            return s.players[ps].ready;
          });
          if (allReady) {
            s.startMatch();
            this.afterPhaseTransition();
          } else {
            this.broadcastState();
          }
        } else if (s.phase === 'prep') {
          s.toggleReady(side);
          if ((s.phase as string) === 'combat') this.afterPhaseTransition();
          else this.broadcastState();
        }
        break;
      }
      case 'buy_shop': {
        const res = s.buyShopSlot(side, msg.index);
        if (!res.ok) this.sendTo(side, { type: 'error', message: res.reason ?? 'Không thể mua tướng.' });
        else {
          for (const ev of s.drainEvents()) this.broadcastEvent(ev);
          this.broadcastState();
        }
        break;
      }
      case 'roll_shop': {
        if (!s.rollShop(side)) this.sendTo(side, { type: 'error', message: 'Không đủ vàng để Roll!' });
        else {
          const p = s.players[side];
          this.sendTo(side, {
            type: 'shop_delta',
            shop: p.shop.map((sl) => ({ ...sl })),
            gold: p.gold,
            interest: s.getInterest(side),
            freeRolls: p.freeRolls,
            shopLocked: p.shopLocked,
          });
        }
        break;
      }
      case 'toggle_shop_lock': {
        s.toggleShopLock(side);
        const p = s.players[side];
        this.sendTo(side, {
          type: 'shop_delta',
          shop: p.shop.map((sl) => ({ ...sl })),
          gold: p.gold,
          interest: s.getInterest(side),
          freeRolls: p.freeRolls,
          shopLocked: p.shopLocked,
        });
        break;
      }
      case 'buy_xp': {
        if (!s.buyXp(side)) this.sendTo(side, { type: 'error', message: 'Không thể mua thêm EXP.' });
        else {
          for (const ev of s.drainEvents()) this.broadcastEvent(ev);
          this.broadcastState();
        }
        break;
      }
      case 'move_unit': {
        const res = s.moveUnit(side, msg.uid, msg.toLocation, msg.col, msg.row, msg.benchIndex);
        if (!res.ok) this.sendTo(side, { type: 'error', message: res.reason ?? 'Không thể di chuyển.' });
        else {
          for (const ev of s.drainEvents()) this.broadcastEvent(ev);
          this.broadcastState();
        }
        break;
      }
      case 'sell_unit': {
        const res = s.sellUnit(side, msg.uid);
        if (!res.ok) this.sendTo(side, { type: 'error', message: res.reason ?? 'Không thể bán linh thú.' });
        else {
          for (const ev of s.drainEvents()) this.broadcastEvent(ev);
          this.broadcastState();
        }
        break;
      }
      case 'equip_item': {
        const res = s.equipItem(side, msg.itemIndex, msg.uid);
        if (!res.ok) this.sendTo(side, { type: 'error', message: res.reason ?? 'Không thể lắp trang bị.' });
        else {
          for (const ev of s.drainEvents()) this.broadcastEvent(ev);
          this.broadcastState();
        }
        break;
      }
      case 'use_remover': {
        const res = s.useRemover(side, msg.uid);
        if (!res.ok) this.sendTo(side, { type: 'error', message: res.reason ?? 'Không thể tháo trang bị.' });
        else {
          for (const ev of s.drainEvents()) this.broadcastEvent(ev);
          this.broadcastState();
        }
        break;
      }
      case 'pick_augment': {
        if (s.pickAugment(side, msg.augmentId)) {
          for (const ev of s.drainEvents()) this.broadcastEvent(ev);
          if (s.phase === 'prep') this.afterPhaseTransition();
          else this.broadcastState();
        }
        break;
      }
      case 'reroll_augment': {
        if (s.rerollAugment(side)) this.broadcastState();
        break;
      }
      case 'send_gold': {
        const res = s.sendGold(side, msg.amount);
        if (!res.ok) this.sendTo(side, { type: 'error', message: res.reason ?? 'Không thể chuyển vàng.' });
        else {
          for (const ev of s.drainEvents()) this.broadcastEvent(ev);
          this.broadcastState();
        }
        break;
      }
      case 'send_emote': {
        s.players[side].lastEmote = { id: msg.emoteId.slice(0, 40), at: Date.now() };
        this.broadcastState();
        break;
      }
      case 'ping_hex': {
        if (s.pingHex(side, msg.col, msg.row, msg.kind)) {
          for (const ev of s.drainEvents()) this.broadcastEvent(ev);
        }
        break;
      }
      case 'continue_endless': {
        if (s.phase !== 'victory_final') return;
        this.finishedAt = null;
        if (s.continueEndless()) {
          this.afterPhaseTransition();
        }
        break;
      }
      case 'leave_match': {
        if (s.phase === 'game_over' || s.phase === 'victory_final') {
          this.cleanupMatch();
          s.phase = 'lobby';
          this.broadcastState();
        }
        break;
      }
      case 'rematch': {
        if (s.phase !== 'game_over' && s.phase !== 'victory_final') return;
        this.clearTimers();
        this.phaseSeq++;
        this.finishedAt = null;
        s.rematch();
        this.afterPhaseTransition();
        break;
      }
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.phaseSeq++;
    this.clearTimers();
    for (const s of [0, 1] as Side[]) {
      const ws = this.clients[s]?.ws;
      if (ws) {
        try {
          ws.removeAllListeners();
          if (ws.readyState === 1) ws.close(1000, 'Room closed');
        } catch {
          // ignore
        }
      }
      this.clients[s] = null;
    }
    this.session.destroy();
  }
}

export class RoomManager {
  public readonly rooms = new Map<string, GameRoom>();
  private gcTimer: ReturnType<typeof setInterval> | null = null;
  private maxRooms = MAX_ROOMS;

  constructor(maxRooms = MAX_ROOMS) {
    this.maxRooms = maxRooms;
  }

  private ensureGcRunning(): void {
    if (this.gcTimer || this.rooms.size === 0) return;
    this.gcTimer = setInterval(() => this.sweep(), 15_000);
  }

  private maybeStopGc(): void {
    if (this.rooms.size === 0 && this.gcTimer) {
      clearInterval(this.gcTimer);
      this.gcTimer = null;
    }
  }

  public generateRoomId(): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    for (let attempt = 0; attempt < 20; attempt++) {
      let id = '';
      for (let i = 0; i < 6; i++) id += chars[Math.floor(Math.random() * chars.length)];
      if (!this.rooms.has(id)) return id;
    }
    return `R${Date.now().toString(36).toUpperCase().slice(-5)}`;
  }

  public createRoom(mode: GameMode, preferredId?: string): GameRoom | null {
    if (this.rooms.size >= this.maxRooms) return null;
    const roomId =
      preferredId && /^[A-Z0-9]{4,10}$/.test(preferredId) && !this.rooms.has(preferredId)
        ? preferredId
        : this.generateRoomId();
    const room = new GameRoom(roomId, mode);
    this.rooms.set(roomId, room);
    this.ensureGcRunning();
    return room;
  }

  public getRoom(roomId: string): GameRoom | undefined {
    return this.rooms.get(roomId.toUpperCase());
  }

  public deleteRoom(roomId: string): void {
    const key = roomId.toUpperCase();
    const room = this.rooms.get(key);
    if (!room) return;
    room.dispose();
    this.rooms.delete(key);
    this.maybeStopGc();
  }

  public sweep(now = Date.now()): number {
    let removed = 0;
    for (const [id, room] of this.rooms.entries()) {
      const emptyExpired = room.emptySince !== null && now - room.emptySince >= EMPTY_ROOM_GC_MS;
      const finishedExpired = room.finishedAt !== null && now - room.finishedAt >= FINISHED_ROOM_GC_MS;
      const staleExpired = now - room.lastActivityAt >= STALE_ROOM_GC_MS;

      // In Co-op, if a player disconnects > 45s gracefully mark them disconnected (partner keeps playing!)
      if (room.session.mode === 'coop' && room.session.phase !== 'lobby' && room.session.phase !== 'game_over') {
        for (const s of [0, 1] as Side[]) {
          const slot = room.clients[s];
          if (slot && slot.disconnectedAt !== null && now - slot.disconnectedAt >= RECONNECT_GRACE_MS) {
            room.session.players[s].connected = false;
          }
        }
      }

      if (emptyExpired || finishedExpired || staleExpired) {
        room.dispose();
        this.rooms.delete(id);
        removed++;
      }
    }
    this.maybeStopGc();
    return removed;
  }

  public getActiveTimerCount(): number {
    let total = this.gcTimer ? 1 : 0;
    for (const room of this.rooms.values()) {
      total += room.getActiveTimerCount();
    }
    return total;
  }

  public disposeAll(): void {
    for (const room of this.rooms.values()) room.dispose();
    this.rooms.clear();
    if (this.gcTimer) {
      clearInterval(this.gcTimer);
      this.gcTimer = null;
    }
  }
}
