import {
  AUGMENT_DURATION_SEC,
  AUGMENT_ROUNDS,
  AUTO_ROUND_XP,
  BENCH_SIZE,
  BOARD_ROWS,
  BUY_XP_AMOUNT,
  BUY_XP_COST,
  LEVEL_XP_REQ,
  MAX_CHAT_HISTORY,
  MAX_ITEMS_PER_UNIT,
  MAX_LEVEL,
  POOL_COUNTS,
  PREP_DURATION_SEC,
  PVE_ROUNDS,
  ROLL_COST,
  ROUND_RESULT_SEC,
  SELL_VALUES,
  SHOP_ODDS,
  SHOP_SIZE,
  START_GOLD,
  START_HP,
  START_LEVEL,
  START_SPIRIT,
  SUDDEN_DEATH_HP,
  baseRoundDamage,
  baseRoundIncome,
  benchToWorld,
  boardToWorld,
  pveLossDamage,
  streakBonus,
  type ElementId,
  type OriginId,
  type TraitId,
} from '../constants.js';
import {
  ALL_ARENA_MODIFIER_IDS,
  ARENA_MODIFIERS,
  type ArenaModifierId,
} from '../defs/arenaModifiers.js';
import { AUGMENTS_BY_TIER, AUGMENT_DEFS, type AugmentId } from '../defs/augments.js';
import { BEASTS_BY_COST, BEAST_DEFS, BEAST_LIST, PVE_WAVES, getBeastModel } from '../defs/beasts.js';
import { COMBINED_ITEM_IDS, SIGIL_IDS, combineSigils, isSigil, type ItemId } from '../defs/items.js';
import { DEFAULT_SPELLS, SPELL_DEFS, SPELLS_BY_SLOT, type SpellId, type SpellSlot } from '../defs/spells.js';
import type {
  BotDifficulty,
  ChatEntry,
  CombatEvent,
  CombatFrameSnapshot,
  GamePhase,
  MatchSummary,
  OwnedUnit,
  PlayerMatchStats,
  PlayerPublicState,
  RoomStateSnapshot,
  RoundResultSummary,
  ShopSlot,
  Side,
} from '../protocol.js';
import { CombatSimulator } from './CombatSimulator.js';
import { countBoardTraits, findMostFrequentTrait } from './combatMath.js';
import { SeededRng } from './rng.js';

interface InternalPlayer {
  side: Side;
  name: string;
  avatarId: string;
  isBot: boolean;
  botDifficulty?: BotDifficulty;
  connected: boolean;
  hp: number;
  maxHp: number;
  gold: number;
  streak: number;
  level: number;
  xp: number;
  ready: boolean;
  shopLocked: boolean;
  freeRolls: number;
  augments: AugmentId[];
  emblemTrait: TraitId | null;
  spells: Record<SpellSlot, SpellId>;
  spirit: number;
  units: OwnedUnit[];
  items: ItemId[];
  removers: number;
  shop: ShopSlot[];
  augmentChoices: AugmentId[] | null;
  augmentRerollUsed: boolean;
  pactUsed: boolean;
  pactBonusRounds: number;
  lastEmote: { id: string; at: number } | null;
  stats: PlayerMatchStats;
}

function emptyStats(): PlayerMatchStats {
  return {
    roundsWon: 0,
    roundsLost: 0,
    maxStreak: 0,
    evolutions2Star: 0,
    evolutions3Star: 0,
    perfectParries: 0,
    spellsCast: 0,
    pveBossSlain: false,
    droppedBelow25: false,
    hitTrait6: false,
    unitDamageTotals: {},
    achievements: [],
  };
}

export class GameSession {
  public readonly roomId: string;
  public mode: 'pvp' | 'solo';
  public rng: SeededRng;
  public phase: GamePhase = 'lobby';
  public round = 0;
  public arenaModifier: ArenaModifierId = 'mod_balanced';
  public phaseEndsAt = 0;
  public phaseDurationSec = 0;
  public winnerSide: Side | null = null;
  public lastRoundSummary: RoundResultSummary | null = null;
  public matchSummary: MatchSummary | null = null;
  public chat: ChatEntry[] = [];
  public startedAt = Date.now();

  public players: [InternalPlayer, InternalPlayer];
  public pool = new Map<string, number>();

  /** Active combat simulators (in PvE each side fights its own copy) */
  public combatSim: CombatSimulator | null = null;
  public pveSimP2: CombatSimulator | null = null;

  private uidSeq = 1;
  private pendingEvents: CombatEvent[] = [];

  constructor(roomId: string, mode: 'pvp' | 'solo' = 'solo', seed: number = Date.now()) {
    this.roomId = roomId;
    this.mode = mode;
    this.rng = new SeededRng(seed);
    this.players = [
      this.createPlayer(0, 'Thuần Thú Sư 1', 'avatar_alpaca', false),
      this.createPlayer(1, mode === 'solo' ? 'Bot Chiến Thuật' : 'Thuần Thú Sư 2', 'avatar_dolphin', mode === 'solo', 'tactical'),
    ];
    this.initPool();
  }

  private createPlayer(
    side: Side,
    name: string,
    avatarId: string,
    isBot: boolean,
    botDifficulty?: BotDifficulty
  ): InternalPlayer {
    return {
      side,
      name,
      avatarId,
      isBot,
      botDifficulty,
      connected: true,
      hp: START_HP,
      maxHp: START_HP,
      gold: START_GOLD,
      streak: 0,
      level: START_LEVEL,
      xp: 0,
      ready: isBot,
      shopLocked: false,
      freeRolls: 0,
      augments: [],
      emblemTrait: null,
      spells: { ...DEFAULT_SPELLS },
      spirit: START_SPIRIT,
      units: [],
      items: [],
      removers: 1,
      shop: Array.from({ length: SHOP_SIZE }, () => ({ defId: null, bought: false })),
      augmentChoices: null,
      augmentRerollUsed: false,
      pactUsed: false,
      pactBonusRounds: 0,
      lastEmote: null,
      stats: emptyStats(),
    };
  }

  private initPool(): void {
    this.pool.clear();
    for (const b of BEAST_LIST) {
      this.pool.set(b.id, POOL_COUNTS[b.cost]);
    }
  }

  public getPoolRemaining(defId?: string): number {
    if (defId) return this.pool.get(defId) ?? 0;
    let total = 0;
    for (const v of this.pool.values()) total += v;
    return total;
  }

  public drainEvents(): CombatEvent[] {
    const out = this.pendingEvents;
    this.pendingEvents = [];
    return out;
  }

  public addChat(sender: string, side: Side | 'system', text: string): void {
    this.chat.push({
      id: `c_${this.uidSeq++}`,
      sender,
      side,
      text: text.slice(0, 140),
      at: Date.now(),
    });
    if (this.chat.length > MAX_CHAT_HISTORY) {
      this.chat.splice(0, this.chat.length - MAX_CHAT_HISTORY);
    }
  }

  public isPveRound(round = this.round): round is 3 | 7 | 11 {
    return (PVE_ROUNDS as readonly number[]).includes(round);
  }

  public isAugmentRound(round = this.round): boolean {
    return (AUGMENT_ROUNDS as readonly number[]).includes(round);
  }

  public getMaxBoardUnits(side: Side): number {
    const p = this.players[side];
    return p.level + (p.augments.includes('aug_d_sovereign') ? 1 : 0);
  }

  public getInterest(side: Side): number {
    const p = this.players[side];
    const cap = p.augments.includes('aug_s_treasury') ? 6 : 5;
    return Math.min(cap, Math.floor(p.gold / 10));
  }

  public getBoardUnits(side: Side): OwnedUnit[] {
    return this.players[side].units.filter((u) => u.location === 'board');
  }

  public getBenchUnits(side: Side): OwnedUnit[] {
    return this.players[side].units.filter((u) => u.location === 'bench');
  }

  public startMatch(overrideModifier?: ArenaModifierId): void {
    this.initPool();
    this.startedAt = Date.now();
    this.round = 1;
    this.winnerSide = null;
    this.lastRoundSummary = null;
    this.matchSummary = null;
    this.arenaModifier = overrideModifier ?? this.rng.pick(ALL_ARENA_MODIFIER_IDS);
    this.combatSim = null;
    this.pveSimP2 = null;

    for (const side of [0, 1] as Side[]) {
      const prev = this.players[side];
      const p = this.createPlayer(side, prev.name, prev.avatarId, prev.isBot, prev.botDifficulty);
      p.connected = prev.connected;
      p.ready = false;
      // Starting gift: 1 random sigil + 1 remover
      p.items.push(this.rng.pick(SIGIL_IDS));
      // Arena modifier start bonuses
      if (this.arenaModifier === 'mod_forge') p.items.push(this.rng.pick(SIGIL_IDS));
      if (this.arenaModifier === 'mod_royal_vault') p.gold += 4;
      if (this.arenaModifier === 'mod_evolution_pool') p.freeRolls += 1;
      // Starting 1G unit placed on board so Round 1 never looks empty
      const starter = this.rng.pick(BEASTS_BY_COST[1]);
      this.takeFromPool(starter.id);
      p.units.push({
        uid: `ow_${this.uidSeq++}`,
        defId: starter.id,
        star: 1,
        location: 'board',
        col: side === 0 ? 2 : 5,
        row: 2,
        benchIndex: -1,
        items: [],
      });
      this.players[side] = p;
      this.refreshShopInternal(side, true);
    }

    this.addChat('Hệ Thống', 'system', `Đấu trường: ${ARENA_MODIFIERS[this.arenaModifier].name} — ${ARENA_MODIFIERS[this.arenaModifier].desc}`);
    this.enterAugmentPhase();
  }

  public rematch(): void {
    this.startMatch();
  }

  private enterAugmentPhase(): void {
    this.phase = 'augment';
    this.phaseDurationSec = AUGMENT_DURATION_SEC;
    this.phaseEndsAt = Date.now() + AUGMENT_DURATION_SEC * 1000;
    for (const side of [0, 1] as Side[]) {
      const p = this.players[side];
      p.ready = false;
      p.augmentRerollUsed = false;
      p.augmentChoices = this.rollAugmentChoices(p);
    }
  }

  private rollAugmentChoices(p: InternalPlayer): AugmentId[] {
    const owned = new Set(p.augments);
    const pool: AugmentId[] =
      this.round <= 1
        ? [...AUGMENTS_BY_TIER.silver, ...AUGMENTS_BY_TIER.gold]
        : [...AUGMENTS_BY_TIER.gold, ...AUGMENTS_BY_TIER.diamond];
    const available = pool.filter((id) => !owned.has(id));
    this.rng.shuffle(available);
    return available.slice(0, 3);
  }

  public rerollAugment(side: Side): boolean {
    if (this.phase !== 'augment') return false;
    const p = this.players[side];
    if (p.augmentRerollUsed) return false;
    p.augmentRerollUsed = true;
    p.augmentChoices = this.rollAugmentChoices(p);
    return true;
  }

  public pickAugment(side: Side, augmentId: AugmentId): boolean {
    if (this.phase !== 'augment') return false;
    const p = this.players[side];
    if (!p.augmentChoices || !p.augmentChoices.includes(augmentId)) return false;

    p.augments.push(augmentId);
    p.augmentChoices = null;
    p.ready = true;
    this.applyAugmentImmediate(side, augmentId);

    if (this.players[0].augmentChoices === null && this.players[1].augmentChoices === null) {
      this.enterPrepPhase();
    }
    return true;
  }

  private applyAugmentImmediate(side: Side, id: AugmentId): void {
    const p = this.players[side];
    switch (id) {
      case 'aug_s_treasury':
        p.gold += 8;
        break;
      case 'aug_s_anvil':
        p.items.push(this.rng.pick(SIGIL_IDS));
        p.removers += 1;
        p.gold += 3;
        break;
      case 'aug_g_emblem': {
        const trait = findMostFrequentTrait(this.getBoardUnits(side));
        p.emblemTrait = trait;
        const match = BEASTS_BY_COST[3].find((b) => b.origin === trait || b.element === trait) ?? BEASTS_BY_COST[3][0];
        this.grantUnitToBench(side, match.id);
        break;
      }
      case 'aug_g_evolution':
        p.freeRolls += 2;
        break;
      case 'aug_g_merchant':
        this.addXp(side, 10);
        break;
      case 'aug_d_sovereign':
        p.items.push(this.rng.pick(SIGIL_IDS));
        break;
      case 'aug_d_golden': {
        p.gold += 22;
        p.items.push(this.rng.pick(COMBINED_ITEM_IDS));
        const unit4 = this.rng.pick(BEASTS_BY_COST[4]);
        this.grantUnitToBench(side, unit4.id);
        break;
      }
      case 'aug_d_legend': {
        const unit5 = this.rng.pick(BEASTS_BY_COST[5]);
        this.grantUnitToBench(side, unit5.id);
        break;
      }
      default:
        break;
    }
  }

  public grantUnitToBench(side: Side, defId: string): OwnedUnit | null {
    const idx = this.findFreeBenchSlot(side);
    if (idx === -1) return null;
    this.takeFromPool(defId);
    const u: OwnedUnit = {
      uid: `ow_${this.uidSeq++}`,
      defId,
      star: 1,
      location: 'bench',
      col: side === 0 ? 0 : 4,
      row: 0,
      benchIndex: idx,
      items: [],
    };
    this.players[side].units.push(u);
    this.tryAutoMerge(side);
    return u;
  }

  public enterPrepPhase(): void {
    this.phase = 'prep';
    this.phaseDurationSec = PREP_DURATION_SEC;
    this.phaseEndsAt = Date.now() + PREP_DURATION_SEC * 1000;
    this.combatSim = null;
    this.pveSimP2 = null;

    for (const side of [0, 1] as Side[]) {
      const p = this.players[side];
      p.ready = false;
      p.augmentChoices = null;
      if (this.round > 1) {
        if (p.augments.includes('aug_g_merchant')) p.freeRolls += 1;
        if (this.arenaModifier === 'mod_evolution_pool') p.freeRolls += 1;
        if (!p.shopLocked) this.refreshShopInternal(side, true);
        p.shopLocked = false;
      }
      // Track trait 6 achievement
      const traits = countBoardTraits(this.getBoardUnits(side), p.emblemTrait);
      if (traits.some((t) => t.tier >= 3)) p.stats.hitTrait6 = true;
    }
  }

  private takeFromPool(defId: string): boolean {
    const cur = this.pool.get(defId) ?? 0;
    if (cur <= 0) return false;
    this.pool.set(defId, cur - 1);
    return true;
  }

  private returnToPool(defId: string, copies: number): void {
    const cur = this.pool.get(defId) ?? 0;
    this.pool.set(defId, cur + copies);
  }

  private refreshShopInternal(side: Side, free: boolean): boolean {
    const p = this.players[side];
    if (!free) {
      if (p.freeRolls > 0) {
        p.freeRolls--;
      } else if (p.gold >= ROLL_COST) {
        p.gold -= ROLL_COST;
      } else {
        return false;
      }
    }

    const odds = SHOP_ODDS[p.level] ?? SHOP_ODDS[MAX_LEVEL];
    const newShop: ShopSlot[] = [];

    for (let i = 0; i < SHOP_SIZE; i++) {
      const roll = this.rng.next() * 100;
      let acc = 0;
      let tier = 1;
      for (let t = 0; t < 5; t++) {
        acc += odds[t];
        if (roll < acc) {
          tier = t + 1;
          break;
        }
      }
      // Build weighted list of available pool cards at that tier (fallback to lower tiers if depleted)
      let chosen: string | null = null;
      for (let fallbackTier = tier; fallbackTier >= 1 && !chosen; fallbackTier--) {
        const candidates = BEASTS_BY_COST[fallbackTier].filter((b) => (this.pool.get(b.id) ?? 0) > 0);
        if (candidates.length > 0) {
          const totalWeight = candidates.reduce((s, c) => s + (this.pool.get(c.id) ?? 0), 0);
          let w = this.rng.next() * totalWeight;
          for (const c of candidates) {
            w -= this.pool.get(c.id) ?? 0;
            if (w <= 0) {
              chosen = c.id;
              break;
            }
          }
          if (!chosen) chosen = candidates[candidates.length - 1].id;
        }
      }
      newShop.push({ defId: chosen, bought: false });
    }
    p.shop = newShop;
    return true;
  }

  public rollShop(side: Side): boolean {
    if (this.phase !== 'prep') return false;
    return this.refreshShopInternal(side, false);
  }

  public toggleShopLock(side: Side): boolean {
    const p = this.players[side];
    p.shopLocked = !p.shopLocked;
    return p.shopLocked;
  }

  public buyXp(side: Side): boolean {
    if (this.phase !== 'prep') return false;
    const p = this.players[side];
    if (p.level >= MAX_LEVEL || p.gold < BUY_XP_COST) return false;
    p.gold -= BUY_XP_COST;
    this.addXp(side, BUY_XP_AMOUNT);
    return true;
  }

  public addXp(side: Side, amount: number): void {
    const p = this.players[side];
    p.xp += amount;
    while (p.level < MAX_LEVEL) {
      const req = LEVEL_XP_REQ[p.level];
      if (p.xp >= req) {
        p.xp -= req;
        p.level++;
      } else {
        break;
      }
    }
    if (p.level >= MAX_LEVEL) p.xp = 0;
  }

  private findFreeBenchSlot(side: Side): number {
    const used = new Set(this.getBenchUnits(side).map((u) => u.benchIndex));
    for (let i = 0; i < BENCH_SIZE; i++) {
      if (!used.has(i)) return i;
    }
    return -1;
  }

  private findFreeBoardSlot(side: Side): { col: number; row: number } | null {
    const board = this.getBoardUnits(side);
    const used = new Set(board.map((u) => `${u.col},${u.row}`));
    const cols = side === 0 ? [2, 1, 3, 0] : [5, 6, 4, 7];
    const rows = [2, 3, 1, 4, 0, 5];
    for (const c of cols) {
      for (const r of rows) {
        if (!used.has(`${c},${r}`)) return { col: c, row: r };
      }
    }
    return null;
  }

  public canMergeImmediately(side: Side, defId: string): boolean {
    const copies = this.players[side].units.filter((u) => u.defId === defId && u.star === 1);
    return copies.length >= 2;
  }

  public buyShopSlot(side: Side, index: number): { ok: boolean; reason?: string } {
    if (this.phase !== 'prep') return { ok: false, reason: 'Không phải pha chuẩn bị.' };
    const p = this.players[side];
    const slot = p.shop[index];
    if (!slot || slot.bought || !slot.defId) return { ok: false, reason: 'Ô cửa hàng trống.' };
    const def = BEAST_DEFS[slot.defId];
    if (!def) return { ok: false, reason: 'Linh thú không hợp lệ.' };
    if (p.gold < def.cost) return { ok: false, reason: 'Không đủ vàng.' };

    const freeBench = this.findFreeBenchSlot(side);
    const willMerge = this.canMergeImmediately(side, def.id);
    if (freeBench === -1 && !willMerge) {
      return { ok: false, reason: 'Hàng chờ đã đầy.' };
    }

    p.gold -= def.cost;
    this.takeFromPool(def.id);
    slot.bought = true;

    const unit: OwnedUnit = {
      uid: `ow_${this.uidSeq++}`,
      defId: def.id,
      star: 1,
      location: 'bench',
      col: side === 0 ? 0 : 4,
      row: 0,
      benchIndex: freeBench === -1 ? 99 : freeBench,
      items: [],
    };
    p.units.push(unit);
    this.tryAutoMerge(side);
    return { ok: true };
  }

  /** Cascading 3-of-a-kind merge (1★ -> 2★ -> 3★) emitting star_up & evolve events */
  public tryAutoMerge(side: Side): number {
    const p = this.players[side];
    let mergedCount = 0;
    let changed = true;

    while (changed) {
      changed = false;
      for (const star of [1, 2] as const) {
        const groups = new Map<string, OwnedUnit[]>();
        for (const u of p.units) {
          if (u.star !== star) continue;
          const list = groups.get(u.defId) ?? [];
          list.push(u);
          groups.set(u.defId, list);
        }
        for (const [defId, list] of groups.entries()) {
          if (list.length < 3) continue;
          // Prefer keeping a unit already on board
          list.sort((a, b) => (a.location === 'board' ? -1 : b.location === 'board' ? 1 : 0));
          const keep = list[0];
          const consumed = [list[1], list[2]];
          const oldModel = getBeastModel(defId, star);
          const nextStar = (star + 1) as 2 | 3;
          const newModel = getBeastModel(defId, nextStar);

          // Combine items up to max 3; return overflow to bag
          const allItems: ItemId[] = [...keep.items];
          for (const c of consumed) allItems.push(...c.items);
          keep.items = allItems.slice(0, MAX_ITEMS_PER_UNIT);
          if (allItems.length > MAX_ITEMS_PER_UNIT) {
            p.items.push(...allItems.slice(MAX_ITEMS_PER_UNIT));
          }

          keep.star = nextStar;
          const consumedIds = new Set(consumed.map((c) => c.uid));
          p.units = p.units.filter((u) => !consumedIds.has(u.uid));

          if (keep.location === 'bench' && keep.benchIndex === 99) {
            keep.benchIndex = Math.max(0, this.findFreeBenchSlot(side));
          }

          const evolved = oldModel !== newModel;
          const worldPos =
            keep.location === 'board'
              ? boardToWorld(keep.col, keep.row)
              : benchToWorld(side, keep.benchIndex);
          this.pendingEvents.push({
            type: 'star_up',
            side,
            uid: keep.uid,
            defId,
            star: nextStar,
            evolved,
            x: worldPos.x,
            z: worldPos.z,
          });
          if (evolved) {
            this.pendingEvents.push({
              type: 'evolve',
              side,
              defId,
              name: BEAST_DEFS[defId]?.name ?? defId,
              star: nextStar,
              oldModel,
              newModel,
              x: worldPos.x,
              z: worldPos.z,
            });
          }

          if (nextStar === 2) p.stats.evolutions2Star++;
          if (nextStar === 3) p.stats.evolutions3Star++;

          mergedCount++;
          changed = true;
          break;
        }
        if (changed) break;
      }
    }
    return mergedCount;
  }

  public moveUnit(
    side: Side,
    uid: string,
    toLocation: 'board' | 'bench',
    col?: number,
    row?: number,
    benchIndex?: number
  ): { ok: boolean; reason?: string } {
    if (this.phase !== 'prep') return { ok: false, reason: 'Không thể xếp thú khi đang giao tranh.' };
    const p = this.players[side];
    const unit = p.units.find((u) => u.uid === uid);
    if (!unit) return { ok: false, reason: 'Không tìm thấy thú.' };

    if (toLocation === 'board') {
      const minCol = side === 0 ? 0 : 4;
      const maxCol = side === 0 ? 3 : 7;
      const targetCol = Math.max(minCol, Math.min(maxCol, col ?? minCol));
      const targetRow = Math.max(0, Math.min(BOARD_ROWS - 1, row ?? 0));
      const occupant = p.units.find(
        (u) => u.uid !== uid && u.location === 'board' && u.col === targetCol && u.row === targetRow
      );

      if (!occupant && unit.location === 'bench' && this.getBoardUnits(side).length >= this.getMaxBoardUnits(side)) {
        return { ok: false, reason: `Đã đạt tối đa ${this.getMaxBoardUnits(side)} thú trên sân.` };
      }

      if (occupant) {
        occupant.location = unit.location;
        occupant.col = unit.col;
        occupant.row = unit.row;
        occupant.benchIndex = unit.benchIndex;
      }
      unit.location = 'board';
      unit.col = targetCol;
      unit.row = targetRow;
      unit.benchIndex = -1;
      return { ok: true };
    } else {
      const targetIdx = Math.max(0, Math.min(BENCH_SIZE - 1, benchIndex ?? this.findFreeBenchSlot(side)));
      const occupant = p.units.find(
        (u) => u.uid !== uid && u.location === 'bench' && u.benchIndex === targetIdx
      );
      if (occupant) {
        occupant.location = unit.location;
        occupant.col = unit.col;
        occupant.row = unit.row;
        occupant.benchIndex = unit.benchIndex;
      }
      unit.location = 'bench';
      unit.benchIndex = targetIdx;
      return { ok: true };
    }
  }

  public sellUnit(side: Side, uid: string): { ok: boolean; goldGained: number } {
    if (this.phase !== 'prep') return { ok: false, goldGained: 0 };
    const p = this.players[side];
    const idx = p.units.findIndex((u) => u.uid === uid);
    if (idx === -1) return { ok: false, goldGained: 0 };
    const unit = p.units[idx];
    const def = BEAST_DEFS[unit.defId];
    const refund = SELL_VALUES[def.cost][unit.star];
    const copies = unit.star === 1 ? 1 : unit.star === 2 ? 3 : 9;

    // Return items to bag
    if (unit.items.length > 0) {
      p.items.push(...unit.items);
    }
    this.returnToPool(unit.defId, copies);
    p.gold += refund;
    p.units.splice(idx, 1);
    return { ok: true, goldGained: refund };
  }

  public equipItem(side: Side, itemIndex: number, uid: string): { ok: boolean; reason?: string; combined?: ItemId } {
    if (this.phase !== 'prep') return { ok: false, reason: 'Chỉ lắp trang bị ở Pha Chuẩn Bị.' };
    const p = this.players[side];
    const item = p.items[itemIndex];
    const unit = p.units.find((u) => u.uid === uid);
    if (!item || !unit) return { ok: false, reason: 'Trang bị hoặc thú không hợp lệ.' };

    // If installing a sigil on a unit that already holds a sigil, try fusing!
    if (isSigil(item)) {
      const existingSigilIdx = unit.items.findIndex((i) => isSigil(i));
      if (existingSigilIdx !== -1) {
        const existingSigil = unit.items[existingSigilIdx];
        if (existingSigil === item) {
          return { ok: false, reason: 'Hai Ấn cùng hệ không thể hợp nhất!' };
        }
        const combined = combineSigils(existingSigil, item);
        if (combined) {
          unit.items[existingSigilIdx] = combined;
          p.items.splice(itemIndex, 1);
          return { ok: true, combined };
        }
      }
    }

    if (unit.items.length >= MAX_ITEMS_PER_UNIT) {
      return { ok: false, reason: 'Thú đã đeo tối đa 3 trang bị.' };
    }
    unit.items.push(item);
    p.items.splice(itemIndex, 1);
    return { ok: true };
  }

  public useRemover(side: Side, uid: string): { ok: boolean; reason?: string } {
    if (this.phase !== 'prep') return { ok: false, reason: 'Chỉ tháo đồ ở Pha Chuẩn Bị.' };
    const p = this.players[side];
    if (p.removers <= 0) return { ok: false, reason: 'Không còn Búa Tách Trang Bị.' };
    const unit = p.units.find((u) => u.uid === uid);
    if (!unit || unit.items.length === 0) return { ok: false, reason: 'Thú không mang trang bị.' };
    p.items.push(...unit.items);
    unit.items = [];
    p.removers--;
    return { ok: true };
  }

  public setSpell(side: Side, slot: SpellSlot, spellId: SpellId): boolean {
    if (this.phase !== 'prep' && this.phase !== 'lobby' && this.phase !== 'augment') return false;
    if (!SPELLS_BY_SLOT[slot].includes(spellId)) return false;
    if (!SPELL_DEFS[spellId]) return false;
    this.players[side].spells[slot] = spellId;
    return true;
  }

  public toggleReady(side: Side): boolean {
    if (this.phase === 'lobby') {
      this.players[side].ready = !this.players[side].ready;
      return this.players[side].ready;
    }
    if (this.phase === 'prep') {
      this.players[side].ready = !this.players[side].ready;
      if (this.players[0].ready && this.players[1].ready) {
        this.startCombat();
      }
      return this.players[side].ready;
    }
    return false;
  }

  public autoFillBoardIfUnderCap(side: Side): void {
    const p = this.players[side];
    while (this.getBoardUnits(side).length < this.getMaxBoardUnits(side)) {
      const bench = this.getBenchUnits(side);
      if (bench.length === 0) break;
      const slot = this.findFreeBoardSlot(side);
      if (!slot) break;
      const pick = bench[0];
      pick.location = 'board';
      pick.col = slot.col;
      pick.row = slot.row;
      pick.benchIndex = -1;
    }
    // Check trait 6 again
    const traits = countBoardTraits(this.getBoardUnits(side), p.emblemTrait);
    if (traits.some((t) => t.tier >= 3)) p.stats.hitTrait6 = true;
  }

  public startCombat(): void {
    for (const s of [0, 1] as Side[]) {
      this.autoFillBoardIfUnderCap(s);
    }

    this.phase = 'combat';
    this.phaseDurationSec = 35;
    this.phaseEndsAt = Date.now() + 35_000;

    const p0Input = {
      side: 0 as Side,
      units: this.getBoardUnits(0),
      augments: [...this.players[0].augments],
      emblemTrait: this.players[0].emblemTrait,
      spells: { ...this.players[0].spells },
      pactBonusRounds: this.players[0].pactBonusRounds,
    };
    const p1Input = {
      side: 1 as Side,
      units: this.getBoardUnits(1),
      augments: [...this.players[1].augments],
      emblemTrait: this.players[1].emblemTrait,
      spells: { ...this.players[1].spells },
      pactBonusRounds: this.players[1].pactBonusRounds,
    };

    const isPve = this.isPveRound();
    this.combatSim = new CombatSimulator(p0Input, p1Input, {
      seed: this.rng.int(1, 999999),
      isPve,
      pveRound: isPve ? (this.round as 3 | 7 | 11) : null,
      arenaModifier: this.arenaModifier,
    });

    if (isPve) {
      // P2 fights its own PvE mirror
      const p2Mirror = { ...p1Input, side: 0 as Side };
      this.pveSimP2 = new CombatSimulator(p2Mirror, p0Input, {
        seed: this.rng.int(1, 999999),
        isPve: true,
        pveRound: this.round as 3 | 7 | 11,
        arenaModifier: this.arenaModifier,
      });
    } else {
      this.pveSimP2 = null;
    }
  }

  public stepCombat(): CombatFrameSnapshot | null {
    if (this.phase !== 'combat' || !this.combatSim) return null;

    this.combatSim.step();
    if (this.pveSimP2 && !this.pveSimP2.finished) {
      this.pveSimP2.step();
    }

    const frame = this.combatSim.getSnapshot();
    const extraEvents = this.drainEvents();
    if (extraEvents.length > 0) frame.events.push(...extraEvents);

    // Mirror spirit energy for UI
    this.players[0].spirit = frame.spirit[0];
    this.players[1].spirit = this.pveSimP2 ? Math.round(this.pveSimP2.spirit[0]) : frame.spirit[1];

    if (this.combatSim.finished) {
      // Fast-finish P2 PvE mirror if needed
      if (this.pveSimP2) {
        let guard = 0;
        while (!this.pveSimP2.finished && guard++ < 400) this.pveSimP2.step();
      }
      this.resolveCombatEnd();
    }
    return frame;
  }

  public resolveCombatEnd(): void {
    const res = this.combatSim?.result;
    if (!res) return;

    // Accumulate damage stats & perfect parries
    for (const entry of res.damageMeter) {
      if (entry.isSummon) continue;
      if (this.isPveRound() && entry.side === 1) continue;
      const p = this.players[entry.side];
      const prev = p.stats.unitDamageTotals[entry.defId] ?? {
        defId: entry.defId,
        star: entry.star,
        physical: 0,
        magic: 0,
        trueDmg: 0,
        kills: 0,
      };
      prev.star = entry.star > prev.star ? entry.star : prev.star;
      prev.physical += entry.physical;
      prev.magic += entry.magic;
      prev.trueDmg += entry.trueDmg;
      prev.kills += entry.kills;
      p.stats.unitDamageTotals[entry.defId] = prev;
    }

    this.players[0].stats.perfectParries += res.perfectParries[0];
    this.players[0].stats.spellsCast += res.spellsCast[0];
    if (!this.isPveRound()) {
      this.players[1].stats.perfectParries += res.perfectParries[1];
      this.players[1].stats.spellsCast += res.spellsCast[1];
    }

    let dmgToP0 = 0;
    let dmgToP1 = 0;
    let rewardsNote = '';
    let pveCleared: [boolean, boolean] | undefined;

    if (this.isPveRound()) {
      const wave = PVE_WAVES[this.round as 3 | 7 | 11];
      const p0Clear = !!res.pveCleared;
      const p1Clear = this.pveSimP2 ? !!this.pveSimP2.result?.pveCleared : true;
      pveCleared = [p0Clear, p1Clear];

      for (const [side, cleared] of [[0, p0Clear], [1, p1Clear]] as [Side, boolean][]) {
        const p = this.players[side];
        if (cleared) {
          for (let i = 0; i < wave.rewardSigils; i++) p.items.push(this.rng.pick(SIGIL_IDS));
          p.gold += wave.rewardGold;
          p.removers += wave.rewardRemover;
          for (let i = 0; i < wave.rewardCombined; i++) p.items.push(this.rng.pick(COMBINED_ITEM_IDS));
          if (wave.round === 11 && (side === 0 ? res.pveBossSlain : this.pveSimP2?.result?.pveBossSlain)) {
            p.stats.pveBossSlain = true;
          }
        } else {
          p.items.push(this.rng.pick(SIGIL_IDS)); // consolation sigil
          const lossDmg = pveLossDamage(this.round);
          if (side === 0) dmgToP0 = lossDmg;
          else dmgToP1 = lossDmg;
        }
      }
      rewardsNote = p0Clear ? `Rương Kho Báu mở! +${wave.rewardSigils} Ấn, +${wave.rewardGold}G` : 'Nhận 1 Ấn an ủi';
      this.pendingEvents.push({ type: 'loot_drop', side: 0, x: 4, z: 0, kind: wave.rewardCombined ? 'item' : 'sigil' });
    } else {
      const baseDmg = baseRoundDamage(this.round);
      if (res.winnerSide === 0) {
        dmgToP1 = baseDmg + res.survivorDmgP1;
        this.players[0].gold += 1;
        this.players[0].streak = this.players[0].streak >= 0 ? this.players[0].streak + 1 : 1;
        this.players[1].streak = this.players[1].streak <= 0 ? this.players[1].streak - 1 : -1;
        this.players[0].stats.roundsWon++;
        this.players[1].stats.roundsLost++;
      } else if (res.winnerSide === 1) {
        dmgToP0 = baseDmg + res.survivorDmgP2;
        this.players[1].gold += 1;
        this.players[1].streak = this.players[1].streak >= 0 ? this.players[1].streak + 1 : 1;
        this.players[0].streak = this.players[0].streak <= 0 ? this.players[0].streak - 1 : -1;
        this.players[1].stats.roundsWon++;
        this.players[0].stats.roundsLost++;
      } else {
        dmgToP0 = baseDmg;
        dmgToP1 = baseDmg;
      }
    }

    // Apply HP damage & check Khế Ước Bất Diệt (aug_d_pact)
    for (const [side, dmg] of [[0, dmgToP0], [1, dmgToP1]] as [Side, number][]) {
      if (dmg <= 0) continue;
      const p = this.players[side];
      p.hp = Math.max(0, p.hp - dmg);
      if (p.hp <= SUDDEN_DEATH_HP) p.stats.droppedBelow25 = true;
      if (p.hp <= 0 && p.augments.includes('aug_d_pact') && !p.pactUsed) {
        p.pactUsed = true;
        p.hp = 1;
        p.gold += 18;
        p.pactBonusRounds = 2;
        this.addChat('Hệ Thống', 'system', `${p.name} kích hoạt Khế Ước Bất Diệt — sống sót ở 1 HP!`);
      }
    }

    // Update max streak & decrement pact bonus
    for (const p of this.players) {
      if (p.streak > p.stats.maxStreak) p.stats.maxStreak = p.streak;
      if (p.pactBonusRounds > 0) p.pactBonusRounds--;
    }

    this.lastRoundSummary = {
      round: this.round,
      winnerSide: res.winnerSide,
      damageDealt: [dmgToP0, dmgToP1],
      isPve: this.isPveRound(),
      pveCleared,
      rewardsNote,
    };

    // Check game over
    if (this.players[0].hp <= 0 || this.players[1].hp <= 0) {
      this.finishMatch();
      return;
    }

    // Economy payout for next round
    const nextRound = this.round + 1;
    for (const side of [0, 1] as Side[]) {
      const p = this.players[side];
      const inc = baseRoundIncome(nextRound) + this.getInterest(side) + streakBonus(Math.abs(p.streak));
      p.gold += inc;
      this.addXp(side, AUTO_ROUND_XP);
    }

    this.phase = 'round_result';
    this.phaseDurationSec = ROUND_RESULT_SEC;
    this.phaseEndsAt = Date.now() + ROUND_RESULT_SEC * 1000;
  }

  public advanceAfterRoundResult(): void {
    if (this.phase !== 'round_result') return;
    this.round++;
    if (this.isAugmentRound(this.round)) {
      this.enterAugmentPhase();
    } else {
      this.enterPrepPhase();
    }
  }

  private finishMatch(): void {
    this.phase = 'game_over';
    const p0 = this.players[0];
    const p1 = this.players[1];
    this.winnerSide = p0.hp >= p1.hp ? 0 : 1;

    // Award achievements
    let mvp: MatchSummary['mvp'] = null;
    for (const p of this.players) {
      const achs: string[] = [];
      if (p.stats.evolutions3Star > 0) achs.push('ach_first_3star');
      if (p.stats.perfectParries >= 2) achs.push('ach_parry_master');
      if (this.winnerSide === p.side && p.stats.droppedBelow25) achs.push('ach_comeback');
      if (p.stats.maxStreak >= 4) achs.push('ach_win_streak');
      if (p.stats.pveBossSlain) achs.push('ach_boss_slayer');
      if (p.stats.hitTrait6) achs.push('ach_trait_6');
      p.stats.achievements = achs;

      for (const u of Object.values(p.stats.unitDamageTotals)) {
        const total = u.physical + u.magic + u.trueDmg;
        if (!mvp || total > mvp.totalDamage) {
          mvp = { side: p.side, defId: u.defId, star: u.star, totalDamage: total, kills: u.kills };
        }
      }
    }

    this.matchSummary = {
      winnerSide: this.winnerSide,
      totalRounds: this.round,
      durationSec: Math.round((Date.now() - this.startedAt) / 1000),
      arenaModifier: this.arenaModifier,
      mvp,
      players: [
        {
          name: p0.name,
          avatarId: p0.avatarId,
          hp: p0.hp,
          finalTraits: countBoardTraits(this.getBoardUnits(0), p0.emblemTrait),
          finalBoard: this.getBoardUnits(0),
          augments: [...p0.augments],
          stats: { ...p0.stats },
        },
        {
          name: p1.name,
          avatarId: p1.avatarId,
          hp: p1.hp,
          finalTraits: countBoardTraits(this.getBoardUnits(1), p1.emblemTrait),
          finalBoard: this.getBoardUnits(1),
          augments: [...p1.augments],
          stats: { ...p1.stats },
        },
      ],
    };
  }

  public isSuddenDeath(): boolean {
    return this.phase !== 'lobby' && (this.players[0].hp <= SUDDEN_DEATH_HP || this.players[1].hp <= SUDDEN_DEATH_HP);
  }

  public getPublicState(mySide: Side): RoomStateSnapshot {
    const toPub = (p: InternalPlayer): PlayerPublicState => {
      const board = p.units.filter((u) => u.location === 'board');
      const bench = p.units.filter((u) => u.location === 'bench');
      const revealShop = p.side === mySide;
      return {
        side: p.side,
        name: p.name,
        avatarId: p.avatarId,
        isBot: p.isBot,
        botDifficulty: p.botDifficulty,
        connected: p.connected,
        hp: p.hp,
        maxHp: p.maxHp,
        gold: p.gold,
        interest: this.getInterest(p.side),
        streak: p.streak,
        level: p.level,
        xp: p.xp,
        xpReq: LEVEL_XP_REQ[p.level] ?? 0,
        maxBoardUnits: this.getMaxBoardUnits(p.side),
        boardUnits: board.length,
        ready: p.ready,
        shopLocked: p.shopLocked,
        freeRolls: p.freeRolls,
        augments: [...p.augments],
        emblemTrait: p.emblemTrait,
        spells: { ...p.spells },
        spirit: Math.round(p.spirit),
        board,
        bench,
        items: [...p.items],
        removers: p.removers,
        shop: revealShop ? p.shop.map((s) => ({ ...s })) : [],
        augmentChoices: revealShop && p.augmentChoices ? [...p.augmentChoices] : null,
        augmentRerollUsed: p.augmentRerollUsed,
        pactUsed: p.pactUsed,
        pactBonusRounds: p.pactBonusRounds,
        lastEmote: p.lastEmote,
        stats: { ...p.stats },
      };
    };

    return {
      roomId: this.roomId,
      mode: this.mode,
      phase: this.phase,
      round: this.round,
      isPveRound: this.isPveRound(),
      isSuddenDeath: this.isSuddenDeath(),
      arenaModifier: this.arenaModifier,
      phaseEndsAt: this.phaseEndsAt,
      phaseDurationSec: this.phaseDurationSec,
      players: [toPub(this.players[0]), toPub(this.players[1])],
      winnerSide: this.winnerSide,
      lastRoundSummary: this.lastRoundSummary,
      matchSummary: this.matchSummary,
      chat: this.chat.slice(-MAX_CHAT_HISTORY),
      poolRemaining: this.getPoolRemaining(),
      mySide,
    };
  }
}
