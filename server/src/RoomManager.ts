import crypto from 'node:crypto';
import type { WebSocket } from 'ws';
import {
  EMPTY_ROOM_GC_MS,
  FINISHED_ROOM_GC_MS,
  MAX_ROOMS,
  RECONNECT_GRACE_MS,
  STALE_ROOM_GC_MS,
  TICK_DT,
  TICK_MS,
  type BotDifficulty,
  type ClientMsg,
  type CombatEvent,
  type CombatFrameSnapshot,
  type ServerMsg,
  type Side,
  BotAI,
  GameSession,
  SPELL_DEFS,
  AVATAR_DEFS,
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
  public readonly bots: [BotAI | null, BotAI | null] = [null, null];
  public createdAt = Date.now();
  public lastActivityAt = Date.now();
  public finishedAt: number | null = null;
  public emptySince: number | null = null;

  private combatInterval: ReturnType<typeof setInterval> | null = null;
  private phaseTimer: ReturnType<typeof setTimeout> | null = null;
  private disposed = false;

  constructor(roomId: string, mode: 'pvp' | 'solo', botDifficulty: BotDifficulty = 'tactical') {
    this.roomId = roomId;
    this.session = new GameSession(roomId, mode, Math.floor(Math.random() * 0x7fffffff));
    if (mode === 'solo') {
      this.bots[1] = new BotAI(botDifficulty);
      this.session.players[1].botDifficulty = botDifficulty;
      this.session.players[1].name =
        botDifficulty === 'novice'
          ? 'Bot Tân Thủ'
          : botDifficulty === 'master'
            ? 'Bot Cao Thủ'
            : 'Bot Chiến Thuật';
    }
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
    for (const s of [0, 1] as Side[]) {
      this.sendTo(s, { type: 'event', event });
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

    // Ensure opponent bot uses a different avatar in solo mode
    if (this.session.mode === 'solo' && this.session.players[1].avatarId === this.session.players[0].avatarId) {
      const alt = AVATAR_DEFS.find((a) => a.id !== this.session.players[0].avatarId);
      if (alt) this.session.players[1].avatarId = alt.id;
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

  private schedulePhaseDeadline(): void {
    if (this.phaseTimer) {
      clearTimeout(this.phaseTimer);
      this.phaseTimer = null;
    }
    const ms = Math.max(250, this.session.phaseEndsAt - Date.now());
    this.phaseTimer = setTimeout(() => this.onPhaseTimeout(), ms);
  }

  private onPhaseTimeout(): void {
    if (this.disposed) return;
    if (this.session.phase === 'augment') {
      // Auto-pick middle choice
      for (const s of [0, 1] as Side[]) {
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

    if (phase === 'game_over') {
      this.finishedAt = Date.now();
      this.broadcastState();
      return;
    }

    // Bot actions for augment / prep
    for (const s of [0, 1] as Side[]) {
      const bot = this.bots[s];
      if (!bot) continue;
      if (phase === 'augment') {
        bot.pickAugment(this.session, s);
      } else if (phase === 'prep') {
        bot.runPrepPhase(this.session, s);
      }
    }

    // If bot picked last augment and transitioned immediately to prep, schedule prep!
    if (this.session.phase !== phase) {
      this.afterPhaseTransition();
      return;
    }

    this.schedulePhaseDeadline();
    this.broadcastState();
  }

  private startCombatLoop(): void {
    if (this.combatInterval) clearInterval(this.combatInterval);
    this.combatInterval = setInterval(() => {
      if (this.disposed || this.session.phase !== 'combat') {
        this.stopCombatLoop();
        return;
      }
      for (const s of [0, 1] as Side[]) {
        this.bots[s]?.updateCombat(this.session, s, TICK_DT);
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
          if (s.players[opp].avatarId !== msg.avatarId) {
            s.players[side].avatarId = msg.avatarId;
          } else {
            this.sendTo(side, { type: 'error', message: 'Thú đại diện đã được đối thủ chọn!' });
            return;
          }
        }
        this.broadcastState();
        break;
      }
      case 'start_solo': {
        if (s.phase !== 'lobby') return;
        s.mode = 'solo';
        this.bots[1] = new BotAI(msg.botDifficulty);
        s.players[1].isBot = true;
        s.players[1].botDifficulty = msg.botDifficulty;
        s.players[1].connected = true;
        s.players[1].name =
          msg.botDifficulty === 'novice'
            ? 'Bot Tân Thủ'
            : msg.botDifficulty === 'master'
              ? 'Bot Cao Thủ'
              : 'Bot Chiến Thuật';
        if (s.players[1].avatarId === s.players[0].avatarId) {
          const alt = AVATAR_DEFS.find((a) => a.id !== s.players[0].avatarId);
          if (alt) s.players[1].avatarId = alt.id;
        }
        s.startMatch();
        this.afterPhaseTransition();
        break;
      }
      case 'toggle_ready': {
        if (s.phase === 'lobby') {
          s.toggleReady(side);
          if (s.mode === 'solo' || (s.players[0].ready && s.players[1].ready)) {
            s.startMatch();
            this.afterPhaseTransition();
          } else {
            this.broadcastState();
          }
        } else if (s.phase === 'prep') {
          s.toggleReady(side);
          if ((s.phase as string) === 'combat') {
            this.afterPhaseTransition();
          } else {
            this.broadcastState();
          }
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
        else this.broadcastState();
        break;
      }
      case 'toggle_shop_lock': {
        s.toggleShopLock(side);
        this.broadcastState();
        break;
      }
      case 'buy_xp': {
        if (!s.buyXp(side)) this.sendTo(side, { type: 'error', message: 'Không thể mua thêm EXP.' });
        else this.broadcastState();
        break;
      }
      case 'move_unit': {
        const res = s.moveUnit(side, msg.uid, msg.toLocation, msg.col, msg.row, msg.benchIndex);
        if (!res.ok) this.sendTo(side, { type: 'error', message: res.reason ?? 'Không thể di chuyển.' });
        else this.broadcastState();
        break;
      }
      case 'sell_unit': {
        const res = s.sellUnit(side, msg.uid);
        if (!res.ok) this.sendTo(side, { type: 'error', message: 'Không thể bán linh thú.' });
        else this.broadcastState();
        break;
      }
      case 'equip_item': {
        const res = s.equipItem(side, msg.itemIndex, msg.uid);
        if (!res.ok) this.sendTo(side, { type: 'error', message: res.reason ?? 'Không thể lắp trang bị.' });
        else this.broadcastState();
        break;
      }
      case 'use_remover': {
        const res = s.useRemover(side, msg.uid);
        if (!res.ok) this.sendTo(side, { type: 'error', message: res.reason ?? 'Không thể tháo trang bị.' });
        else this.broadcastState();
        break;
      }
      case 'pick_augment': {
        if (s.pickAugment(side, msg.augmentId)) {
          if (s.phase === 'prep') this.afterPhaseTransition();
          else this.broadcastState();
        }
        break;
      }
      case 'reroll_augment': {
        if (s.rerollAugment(side)) this.broadcastState();
        break;
      }
      case 'set_spell': {
        if (s.setSpell(side, msg.slot, msg.spellId)) this.broadcastState();
        break;
      }
      case 'cast_spell': {
        if (s.phase !== 'combat' || !s.combatSim) return;
        const sim = s.isPveRound() && side === 1 && s.pveSimP2 ? s.pveSimP2 : s.combatSim;
        const castSide: Side = s.isPveRound() && side === 1 ? 0 : side;
        if (!sim.castSpell(castSide, msg.slot, msg.x, msg.z, msg.targetUid)) {
          const sp = SPELL_DEFS[s.players[side].spells[msg.slot]];
          this.sendTo(side, { type: 'error', message: `Chưa sẵn sàng ${sp.name}!` });
        }
        break;
      }
      case 'send_emote': {
        s.players[side].lastEmote = { id: msg.emoteId.slice(0, 40), at: Date.now() };
        this.broadcastState();
        break;
      }
      case 'send_chat': {
        const clean = msg.text.trim();
        if (clean.length > 0) {
          s.addChat(s.players[side].name, side, clean);
          this.broadcastState();
        }
        break;
      }
      case 'rematch': {
        if (s.phase !== 'game_over') return;
        this.finishedAt = null;
        s.rematch();
        this.afterPhaseTransition();
        break;
      }
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.clearTimers();
    for (const s of [0, 1] as Side[]) {
      const ws = this.clients[s]?.ws;
      if (ws && ws.readyState === 1) {
        try {
          ws.close(1000, 'Room closed');
        } catch {
          // ignore
        }
      }
      this.clients[s] = null;
    }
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

  public createRoom(mode: 'pvp' | 'solo', botDifficulty: BotDifficulty = 'tactical', preferredId?: string): GameRoom | null {
    if (this.rooms.size >= this.maxRooms) return null;
    const roomId = preferredId && /^[A-Z0-9]{4,10}$/.test(preferredId) && !this.rooms.has(preferredId)
      ? preferredId
      : this.generateRoomId();
    const room = new GameRoom(roomId, mode, botDifficulty);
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

      // Reconnect grace check (if one player drops mid-game > 45s in PvP)
      if (room.session.mode === 'pvp' && room.session.phase !== 'lobby' && room.session.phase !== 'game_over') {
        for (const s of [0, 1] as Side[]) {
          const slot = room.clients[s];
          if (slot && slot.disconnectedAt !== null && now - slot.disconnectedAt >= RECONNECT_GRACE_MS) {
            room.session.players[s].hp = 0;
            room.session.resolveCombatEnd();
            room.finishedAt = now;
            room.broadcastState();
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

  public disposeAll(): void {
    for (const room of this.rooms.values()) room.dispose();
    this.rooms.clear();
    if (this.gcTimer) {
      clearInterval(this.gcTimer);
      this.gcTimer = null;
    }
  }
}
