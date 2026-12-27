import {
  AUGMENT_DURATION_SEC,
  AUGMENT_LEVELS,
  AUTO_ROUND_XP,
  BENCH_SIZE,
  BOSS_WIN_HEAL_HP,
  BUY_XP_AMOUNT,
  BUY_XP_COST,
  COMBAT_MAX_SEC,
  ELEMENTAL_HEX_DEFS,
  FINAL_BOSS_LEVEL,
  LEVEL_XP_REQ,
  LOW_HP_WARNING,
  MAX_ITEMS_PER_UNIT,
  MAX_LEVEL,
  POOL_COUNTS,
  PREP_DURATION_SEC,
  ROLL_COST,
  ROUND_RESULT_SEC,
  SELL_VALUES,
  SHOP_ODDS,
  SHOP_SIZE,
  SHOP_TIERS,
  START_GOLD,
  START_HP,
  START_LEVEL,
  baseRoundIncome,
  calcCoopLossDamage,
  isBossLevel,
  streakBonus,
  type ElementalHexKind,
  type ElementalHexTile,
  type TraitId,
} from '../constants.js';
import {
  ALL_ARENA_MODIFIER_IDS,
  type ArenaModifierId,
} from '../defs/arenaModifiers.js';
import { AUGMENTS_BY_TIER, type AugmentId } from '../defs/augments.js';
import {
  BEASTS_BY_COST,
  BEASTS_BY_ROLL_TIER,
  BEAST_DEFS,
  BEAST_LIST,
  MYTHIC_MONSTER_IDS,
  getBeastModel,
} from '../defs/beasts.js';
import { COMBINED_ITEM_IDS, ITEM_DEFS, SIGIL_IDS, combineSigils, isSigil, type ItemId } from '../defs/items.js';
import { ALL_TRAITS } from '../defs/traits.js';
import {
  benchToWorld,
  hexToWorld,
  isAllyPrepHex,
  isValidHex,
} from '../hexMath.js';
import type {
  CombatEvent,
  CombatFrameSnapshot,
  GameMode,
  GamePhase,
  MatchSummary,
  MonsterUnlockStatus,
  MonsterUnlocksSnapshot,
  OwnedUnit,
  PlayerMatchStats,
  PlayerPublicState,
  PreviewEnemyUnit,
  RoomStateSnapshot,
  RoundResultSummary,
  ShopSlot,
  Side,
} from '../protocol.js';
import { CombatSimulator } from './CombatSimulator.js';
import { generateEnemyWave, type EnemyWaveSpec } from './WaveGenerator.js';
import { countBoardTraits, findMostFrequentTrait } from './combatMath.js';
import { SeededRng } from './rng.js';

interface InternalPlayer {
  side: Side;
  active: boolean;
  name: string;
  avatarId: string;
  connected: boolean;
  gold: number;
  streak: number;
  level: number;
  xp: number;
  ready: boolean;
  shopLocked: boolean;
  freeRolls: number;
  augments: AugmentId[];
  emblemTrait: TraitId | null;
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
    levelsWon: 0,
    levelsLost: 0,
    maxStreak: 0,
    evolutions2Star: 0,
    evolutions3Star: 0,
    bossesSlain: 0,
    goldGifted: 0,
    used2Colossi: false,
    droppedBelow25AtLevel: null,
    survivedLowHpLevels: 0,
    hitTrait6: false,
    totalDamageDealt: 0,
    unitDamageTotals: {},
    achievements: [],
  };
}

const ELEMENTAL_HEX_P1_POOL: Array<{ col: number; row: number; kind: ElementalHexKind }> = [
  { col: 2, row: 6, kind: 'ember' },
  { col: 4, row: 5, kind: 'bastion' },
  { col: 1, row: 8, kind: 'mana_well' },
  { col: 3, row: 7, kind: 'fury_spire' },
  { col: 2, row: 5, kind: 'bastion' },
  { col: 0, row: 7, kind: 'ember' },
];

const ELEMENTAL_HEX_P2_POOL: Array<{ col: number; row: number; kind: ElementalHexKind }> = [
  { col: 7, row: 6, kind: 'ember' },
  { col: 5, row: 5, kind: 'bastion' },
  { col: 8, row: 8, kind: 'mana_well' },
  { col: 6, row: 7, kind: 'fury_spire' },
  { col: 7, row: 5, kind: 'bastion' },
  { col: 9, row: 7, kind: 'mana_well' },
];

const ALL_ELEMENTAL_HEX_POOL = [...ELEMENTAL_HEX_P1_POOL, ...ELEMENTAL_HEX_P2_POOL];

const TIER_FALLBACK_ORDER: Record<number, readonly (1 | 2 | 3 | 4 | 5)[]> = {
  1: [1, 2, 3, 4, 5],
  2: [2, 1, 3, 4, 5],
  3: [3, 2, 1, 4, 5],
  4: [4, 3, 2, 1, 5],
  5: [5, 4, 3, 2, 1],
};

export class GameSession {
  public readonly roomId: string;
  public mode: GameMode;
  public rng: SeededRng;
  public phase: GamePhase = 'lobby';
  public level = 0; // Endless level: 1..25 (Final Boss) -> 26+ (Endless)
  public matchEpoch = 0;
  public endlessUnlocked = false;
  public teamHp = START_HP;
  public teamMaxHp = START_HP;
  public bossesSlain = 0;
  public arenaModifier: ArenaModifierId = 'mod_balanced';
  public elementalHexes: ElementalHexTile[] = [];
  public nextEnemyWave: EnemyWaveSpec | null = null;
  public phaseEndsAt = 0;
  public phaseDurationSec = 0;
  public lastRoundSummary: RoundResultSummary | null = null;
  public matchSummary: MatchSummary | null = null;
  public startedAt = Date.now();

  public players: [InternalPlayer, InternalPlayer];
  public pool = new Map<string, number>();
  public teamMaxedBeastIds = new Set<string>();
  public maxWaveCleared = 0;
  public teamTotalKills = 0;
  public teamThreeStarsCreated = 0;
  public teamCombinedItemsEquipped = 0;
  public maxPlayerLevel = 0;
  public activeTraitCount = 0;
  public hasMaxTierTrait = false;
  public unlockedMonsterIds = new Set<string>();
  public roundHistory: RoundResultSummary[] = [];
  public chatLog: string[] = [];
  public hexPings: Array<{ side: Side; col: number; row: number; at: number }> = [];
  public combatSim: CombatSimulator | null = null;

  private uidSeq = 1;
  private combatKillsCountedThisRound = 0;
  private pendingEvents: CombatEvent[] = [];
  private announcedMaxTraits = new Set<TraitId>();
  private announcedApexIds = new Set<string>();
  private scratchTierWeights = new Int32Array(6);

  constructor(roomId: string, mode: GameMode = 'solo', seed: number = Date.now()) {
    this.roomId = roomId;
    this.mode = mode;
    this.rng = new SeededRng(seed);
    this.players = [
      this.createPlayer(0, true, 'Thuần Thú Sư 1', 'avatar_alpaca'),
      this.createPlayer(1, mode === 'coop', 'Thuần Thú Sư 2', 'avatar_dolphin'),
    ];
    this.initPool();
  }

  private createPlayer(side: Side, active: boolean, name: string, avatarId: string): InternalPlayer {
    return {
      side,
      active,
      name,
      avatarId,
      connected: active && side === 0,
      gold: START_GOLD,
      streak: 0,
      level: START_LEVEL,
      xp: 0,
      ready: false,
      shopLocked: false,
      freeRolls: 0,
      augments: [],
      emblemTrait: null,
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

  public getActiveSides(): Side[] {
    return this.mode === 'coop' ? [0, 1] : [0];
  }

  private initPool(): void {
    this.pool.clear();
    for (const b of BEAST_LIST) {
      // Unlock-required 9G Mythic Monsters start at 0 copies and activate 9 copies in sharedPool upon unlock!
      this.pool.set(b.id, b.unlockRequired ? 0 : POOL_COUNTS[b.cost]);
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

  public isAugmentLevel(level = this.level): boolean {
    return (AUGMENT_LEVELS as readonly number[]).includes(level);
  }

  public getBoardUnits(side: Side): OwnedUnit[] {
    return this.players[side].units.filter((u) => u.location === 'board');
  }

  public getBenchUnits(side: Side): OwnedUnit[] {
    return this.players[side].units.filter((u) => u.location === 'bench');
  }

  public getUsedBoardSlots(side: Side): number {
    let used = 0;
    for (const u of this.getBoardUnits(side)) {
      used += BEAST_DEFS[u.defId]?.slotCost ?? 1;
    }
    return used;
  }

  public getMaxBoardSlots(side: Side): number {
    const p = this.players[side];
    return p.level + (p.augments.includes('aug_d_sovereign') ? 1 : 0);
  }

  public getInterest(side: Side): number {
    const p = this.players[side];
    const cap = p.augments.includes('aug_s_treasury') ? 6 : 5;
    return Math.min(cap, Math.floor(p.gold / 10));
  }

  private addElementalHex(): void {
    const unused = ALL_ELEMENTAL_HEX_POOL.filter(
      (cand) => !this.elementalHexes.some((e) => e.col === cand.col && e.row === cand.row)
    );
    if (unused.length > 0) {
      this.elementalHexes.push({ ...this.rng.pick(unused) });
    }
  }

  /** Complete cleanup of all match collections, combat sim, timers/epoch & player arrays */
  public cleanupMatch(): void {
    this.matchEpoch++;
    if (this.combatSim) {
      this.combatSim.dispose();
      this.combatSim = null;
    }
    this.pool.clear();
    this.teamMaxedBeastIds.clear();
    this.unlockedMonsterIds.clear();
    this.maxWaveCleared = 0;
    this.teamTotalKills = 0;
    this.teamThreeStarsCreated = 0;
    this.teamCombinedItemsEquipped = 0;
    this.maxPlayerLevel = 0;
    this.activeTraitCount = 0;
    this.hasMaxTierTrait = false;
    this.combatKillsCountedThisRound = 0;
    this.pendingEvents.length = 0;
    this.elementalHexes.length = 0;
    this.roundHistory.length = 0;
    this.chatLog.length = 0;
    this.hexPings.length = 0;
    this.announcedMaxTraits.clear();
    this.announcedApexIds.clear();
    this.nextEnemyWave = null;
    this.lastRoundSummary = null;
    this.matchSummary = null;
    this.endlessUnlocked = false;
    this.phaseEndsAt = 0;
    this.phaseDurationSec = 0;

    for (const side of [0, 1] as Side[]) {
      const p = this.players[side];
      p.units.length = 0;
      p.items.length = 0;
      p.augments.length = 0;
      p.shop.length = 0;
      p.augmentChoices = null;
      p.emblemTrait = null;
      p.lastEmote = null;
      p.stats = emptyStats();
    }
  }

  public destroy(): void {
    this.cleanupMatch();
    this.phase = 'lobby';
  }

  public startMatch(overrideModifier?: ArenaModifierId): void {
    this.cleanupMatch();
    this.initPool();
    this.startedAt = Date.now();
    this.level = 1;
    this.teamHp = START_HP;
    this.teamMaxHp = START_HP;
    this.bossesSlain = 0;
    this.arenaModifier = overrideModifier ?? this.rng.pick(ALL_ARENA_MODIFIER_IDS);

    // Randomized balanced Elemental Hexes: 2 on P1 half + 2 on P2 half (+2 with mod_elemental_nexus)
    const p1Cands = [...ELEMENTAL_HEX_P1_POOL];
    const p2Cands = [...ELEMENTAL_HEX_P2_POOL];
    this.rng.shuffle(p1Cands);
    this.rng.shuffle(p2Cands);
    this.elementalHexes = [
      { ...p1Cands[0] },
      { ...p1Cands[1] },
      { ...p2Cands[0] },
      { ...p2Cands[1] },
    ];
    if (this.arenaModifier === 'mod_elemental_nexus') {
      this.addElementalHex();
      this.addElementalHex();
    }

    for (const side of [0, 1] as Side[]) {
      const prev = this.players[side];
      const active = side === 0 || this.mode === 'coop';
      const p = this.createPlayer(side, active, prev.name, prev.avatarId);
      p.connected = prev.connected;
      if (active) {
        p.items.push(this.rng.pick(SIGIL_IDS));
        p.items.push(this.rng.pick(SIGIL_IDS));
        if (this.arenaModifier === 'mod_forge') p.items.push(this.rng.pick(SIGIL_IDS));
        if (this.arenaModifier === 'mod_royal_vault') p.gold += 5;
        if (this.arenaModifier === 'mod_evolution_pool') p.freeRolls += 1;

        // Starter 1G beast placed in the player's own lower-half 10x10 prep zone
        const starter = this.rng.pick(BEASTS_BY_COST[1]);
        this.takeFromPool(starter.id);
        p.units.push({
          uid: `ow_${this.uidSeq++}`,
          defId: starter.id,
          star: 1,
          location: 'board',
          col: side === 0 ? 2 : 7,
          row: 6,
          benchIndex: -1,
          items: [],
        });
      }
      this.players[side] = p;
      if (active) this.refreshShopInternal(side, true);
    }

    this.recomputeUnlockMetrics();
    this.generateCurrentWave();
    this.enterAugmentPhase();
  }

  public rematch(): void {
    this.startMatch();
  }

  public continueEndless(): boolean {
    if (this.phase !== 'victory_final') return false;
    this.endlessUnlocked = true;
    this.matchSummary = null;
    this.level = FINAL_BOSS_LEVEL + 1;
    this.generateCurrentWave();
    this.enterPrepPhase();
    return true;
  }

  public getCombinedTeamTraits() {
    const sides = this.getActiveSides();
    const units = sides.flatMap((s) => this.getBoardUnits(s));
    const emblems = sides.map((s) => this.players[s].emblemTrait).filter((e): e is TraitId => e !== null);
    return countBoardTraits(units, emblems);
  }

  public recomputeUnlockMetrics(): void {
    const sides = this.getActiveSides();
    let equippedCombined = 0;
    let maxLv = 0;
    let owned3Stars = 0;

    for (let i = 0; i < sides.length; i++) {
      const p = this.players[sides[i]];
      if (!p.active) continue;
      if (p.level > maxLv) maxLv = p.level;
      for (let ui = 0; ui < p.units.length; ui++) {
        const u = p.units[ui];
        if (u.star >= 3) owned3Stars++;
        for (let ii = 0; ii < u.items.length; ii++) {
          if (ITEM_DEFS[u.items[ii]]?.isCombined) equippedCombined++;
        }
      }
    }

    this.teamCombinedItemsEquipped = equippedCombined;
    this.maxPlayerLevel = maxLv;
    if (owned3Stars > this.teamThreeStarsCreated) {
      this.teamThreeStarsCreated = owned3Stars;
    }

    const traits = this.getCombinedTeamTraits();
    let activeCount = 0;
    let maxTier = false;
    for (let i = 0; i < traits.length; i++) {
      if (traits[i].tier >= 1) activeCount++;
      if (traits[i].tier >= 3) maxTier = true;
    }
    this.activeTraitCount = activeCount;
    this.hasMaxTierTrait = maxTier;
  }

  public checkMonsterUnlocks(): string[] {
    this.recomputeUnlockMetrics();
    const isSolo = this.mode === 'solo';
    const newlyUnlocked: string[] = [];

    const conditions: Record<(typeof MYTHIC_MONSTER_IDS)[number], boolean> = {
      monster_stone_golem:
        this.maxWaveCleared >= 10 && this.teamCombinedItemsEquipped >= (isSolo ? 4 : 6),
      monster_werewolf:
        this.teamThreeStarsCreated >= (isSolo ? 2 : 3) && this.teamTotalKills >= (isSolo ? 45 : 80),
      monster_insectoid:
        this.maxWaveCleared >= 15 &&
        this.maxPlayerLevel >= 10 &&
        (this.activeTraitCount >= (isSolo ? 4 : 5) || this.hasMaxTierTrait),
    };

    for (const id of MYTHIC_MONSTER_IDS) {
      if (this.unlockedMonsterIds.has(id)) continue;
      if (!conditions[id]) continue;
      this.unlockedMonsterIds.add(id);
      this.pool.set(id, POOL_COUNTS[9]);
      newlyUnlocked.push(id);
      const def = BEAST_DEFS[id];
      this.pendingEvents.push({
        type: 'monster_unlocked',
        defId: id,
        name: def?.name ?? id,
        subtitle: `Thần Quái 9G đã gia nhập Cửa Hàng Bậc 5 (${POOL_COUNTS[9]} bản sao chung)!`,
        unlockedCount: this.unlockedMonsterIds.size,
        totalMonsters: MYTHIC_MONSTER_IDS.length,
      });
    }
    return newlyUnlocked;
  }

  public getMonsterUnlocksSnapshot(): MonsterUnlocksSnapshot {
    this.recomputeUnlockMetrics();
    const isSolo = this.mode === 'solo';
    const golemItemsTarget = isSolo ? 4 : 6;
    const wolfStarsTarget = isSolo ? 2 : 3;
    const wolfKillsTarget = isSolo ? 45 : 80;
    const insectTraitsTarget = isSolo ? 4 : 5;

    const monsters: MonsterUnlockStatus[] = [
      {
        id: 'monster_stone_golem',
        unlocked: this.unlockedMonsterIds.has('monster_stone_golem'),
        checks: [
          { label: 'Vượt Boss Lv.10', current: Math.min(10, this.maxWaveCleared), target: 10, done: this.maxWaveCleared >= 10 },
          {
            label: 'Đồ hoàn chỉnh đang đeo',
            current: Math.min(golemItemsTarget, this.teamCombinedItemsEquipped),
            target: golemItemsTarget,
            done: this.teamCombinedItemsEquipped >= golemItemsTarget,
          },
        ],
      },
      {
        id: 'monster_werewolf',
        unlocked: this.unlockedMonsterIds.has('monster_werewolf'),
        checks: [
          {
            label: 'Ghép Linh Thú 3★',
            current: Math.min(wolfStarsTarget, this.teamThreeStarsCreated),
            target: wolfStarsTarget,
            done: this.teamThreeStarsCreated >= wolfStarsTarget,
          },
          {
            label: 'Hạ gục quái địch',
            current: Math.min(wolfKillsTarget, this.teamTotalKills),
            target: wolfKillsTarget,
            done: this.teamTotalKills >= wolfKillsTarget,
          },
        ],
      },
      {
        id: 'monster_insectoid',
        unlocked: this.unlockedMonsterIds.has('monster_insectoid'),
        checks: [
          { label: 'Vượt Boss Lv.15', current: Math.min(15, this.maxWaveCleared), target: 15, done: this.maxWaveCleared >= 15 },
          { label: 'Đạt Cấp >= 10', current: Math.min(10, this.maxPlayerLevel), target: 10, done: this.maxPlayerLevel >= 10 },
          {
            label: `Kích hoạt >= ${insectTraitsTarget} Tộc/Hệ (hoặc mốc Tối Đa)`,
            current: this.hasMaxTierTrait ? insectTraitsTarget : Math.min(insectTraitsTarget, this.activeTraitCount),
            target: insectTraitsTarget,
            done: this.activeTraitCount >= insectTraitsTarget || this.hasMaxTierTrait,
          },
        ],
      },
    ];

    return {
      unlockedIds: Array.from(this.unlockedMonsterIds),
      maxWaveCleared: this.maxWaveCleared,
      teamTotalKills: this.teamTotalKills,
      teamThreeStarsCreated: this.teamThreeStarsCreated,
      teamCombinedItemsEquipped: this.teamCombinedItemsEquipped,
      maxPlayerLevel: this.maxPlayerLevel,
      activeTraitCount: this.activeTraitCount,
      hasMaxTierTrait: this.hasMaxTierTrait,
      monsters,
    };
  }

  private checkJointMaxTraitAnnouncement(): void {
    const traits = this.getCombinedTeamTraits();
    for (const t of traits) {
      if (t.tier >= 3) {
        for (const s of this.getActiveSides()) this.players[s].stats.hitTrait6 = true;
        if (!this.announcedMaxTraits.has(t.id)) {
          this.announcedMaxTraits.add(t.id);
          this.pendingEvents.push({
            type: 'team_synergy_max',
            traitId: t.id,
            label: ALL_TRAITS[t.id]?.name ?? t.id,
          });
        }
      }
    }
  }

  public pingHex(side: Side, col: number, row: number, kind?: 'assist' | 'target' | 'position'): boolean {
    if (!isValidHex(col, row)) return false;
    if (!this.players[side].active) return false;
    const wp = hexToWorld(col, row);
    const eHex = this.elementalHexes.find((h) => h.col === col && h.row === row);
    const isEnemy = row <= 4;
    const resolvedKind = kind ?? (isEnemy ? 'target' : eHex ? 'assist' : 'position');
    const pName = this.players[side].name;
    const label = eHex
      ? `${pName}: Gợi ý đứng ${ELEMENTAL_HEX_DEFS[eHex.kind].name}!`
      : isEnemy
        ? `${pName}: Tập trung mục tiêu này!`
        : `${pName}: Đánh dấu vị trí chiến thuật!`;

    this.hexPings.push({ side, col, row, at: Date.now() });
    if (this.hexPings.length > 8) this.hexPings.shift();
    this.pendingEvents.push({
      type: 'hex_ping',
      side,
      col,
      row,
      x: wp.x,
      z: wp.z,
      label,
      kind: resolvedKind,
    });
    return true;
  }

  private generateCurrentWave(): void {
    const playerCount: 1 | 2 = this.mode === 'coop' ? 2 : 1;
    this.nextEnemyWave = generateEnemyWave(this.level, playerCount, this.rng);
  }

  private enterAugmentPhase(): void {
    this.phase = 'augment';
    this.phaseDurationSec = AUGMENT_DURATION_SEC;
    this.phaseEndsAt = Date.now() + AUGMENT_DURATION_SEC * 1000;
    for (const side of this.getActiveSides()) {
      const p = this.players[side];
      p.ready = false;
      p.augmentRerollUsed = false;
      p.augmentChoices = this.rollAugmentChoices(p);
    }
  }

  private rollAugmentChoices(p: InternalPlayer): AugmentId[] {
    const owned = new Set(p.augments);
    const pool: AugmentId[] =
      this.level <= 1
        ? [...AUGMENTS_BY_TIER.silver, ...AUGMENTS_BY_TIER.gold]
        : this.level <= 5
          ? [...AUGMENTS_BY_TIER.gold, ...AUGMENTS_BY_TIER.silver]
          : [...AUGMENTS_BY_TIER.gold, ...AUGMENTS_BY_TIER.diamond];
    const available = pool.filter((id) => !owned.has(id));
    this.rng.shuffle(available);
    return available.slice(0, 3);
  }

  public rerollAugment(side: Side): boolean {
    if (this.phase !== 'augment') return false;
    const p = this.players[side];
    if (!p.active || p.augmentRerollUsed) return false;
    p.augmentRerollUsed = true;
    p.augmentChoices = this.rollAugmentChoices(p);
    return true;
  }

  public pickAugment(side: Side, augmentId: AugmentId): boolean {
    if (this.phase !== 'augment') return false;
    const p = this.players[side];
    if (!p.active || !p.augmentChoices || !p.augmentChoices.includes(augmentId)) return false;

    p.augments.push(augmentId);
    p.augmentChoices = null;
    p.ready = true;
    this.applyAugmentImmediate(side, augmentId);

    const allDone = this.getActiveSides().every((s) => this.players[s].augmentChoices === null);
    if (allDone) this.enterPrepPhase();
    return true;
  }

  private applyAugmentImmediate(side: Side, id: AugmentId): void {
    const p = this.players[side];
    switch (id) {
      case 'aug_s_treasury':
        p.gold += 10;
        break;
      case 'aug_s_hex_blessing':
        this.addElementalHex();
        break;
      case 'aug_s_anvil':
        p.items.push(this.rng.pick(SIGIL_IDS));
        p.removers += 1;
        p.gold += 4;
        break;
      case 'aug_g_emblem': {
        const trait = findMostFrequentTrait(this.getBoardUnits(side));
        p.emblemTrait = trait;
        const match =
          BEASTS_BY_COST[3].find((b) => b.origin === trait || b.element === trait) ??
          BEASTS_BY_COST[3][0];
        this.grantUnitToBench(side, match.id);
        break;
      }
      case 'aug_g_evolution':
        p.freeRolls += 2;
        break;
      case 'aug_g_merchant':
        this.addXp(side, 12);
        break;
      case 'aug_d_sovereign':
        p.items.push(this.rng.pick(SIGIL_IDS));
        break;
      case 'aug_d_golden':
        p.gold += 24;
        p.items.push(this.rng.pick(COMBINED_ITEM_IDS));
        this.grantUnitToBench(side, this.rng.pick(BEASTS_BY_COST[4]).id);
        break;
      case 'aug_d_star_forge':
        p.gold += 12;
        p.freeRolls += 3;
        break;
      case 'aug_d_legend':
        this.grantUnitToBench(side, this.rng.pick(BEASTS_BY_COST[5]).id);
        break;
      default:
        break;
    }
    this.checkMonsterUnlocks();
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
      col: side === 0 ? 0 : 5,
      row: 6,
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
    if (this.combatSim) {
      this.combatSim.dispose();
      this.combatSim = null;
    }

    if (!this.nextEnemyWave || this.nextEnemyWave.level !== this.level) {
      this.generateCurrentWave();
    }

    for (const side of this.getActiveSides()) {
      const p = this.players[side];
      p.ready = false;
      p.augmentChoices = null;
      // Complete any deferred board+bench triples bought during combat!
      this.tryAutoMerge(side);

      if (this.level > 1) {
        if (p.augments.includes('aug_g_merchant')) p.freeRolls += 1;
        if (this.arenaModifier === 'mod_evolution_pool') p.freeRolls += 1;
        if (!p.shopLocked) this.refreshShopInternal(side, true);
        p.shopLocked = false;
      }

      const board = this.getBoardUnits(side);
      const colossiCount = board.filter((u) => (BEAST_DEFS[u.defId]?.slotCost ?? 1) === 2).length;
      if (colossiCount >= 1) p.stats.used2Colossi = true;
    }
    this.checkJointMaxTraitAnnouncement();
    this.checkMonsterUnlocks();
  }

  private takeFromPool(defId: string): boolean {
    const cur = this.pool.get(defId) ?? 0;
    if (cur <= 0) return false;
    this.pool.set(defId, cur - 1);
    return true;
  }

  private returnToPool(defId: string, copies: number): void {
    const def = BEAST_DEFS[defId];
    const cap = def ? POOL_COUNTS[def.cost] ?? 12 : 12;
    this.pool.set(defId, Math.min(cap, (this.pool.get(defId) ?? 0) + copies));
  }

  /** Joint team 3★ exclusion set: if EITHER P1 or P2 owns 3★ of species X (board or bench), exclude X for BOTH players! */
  public refreshTeamMaxedBeasts(): Set<string> {
    const maxed = this.teamMaxedBeastIds;
    maxed.clear();
    for (let s = 0; s < 2; s++) {
      const pl = this.players[s];
      if (!pl.active) continue;
      for (let i = 0; i < pl.units.length; i++) {
        const u = pl.units[i];
        if (u.star >= 3) maxed.add(u.defId);
      }
    }
    return maxed;
  }

  private refreshShopInternal(side: Side, free: boolean): boolean {
    const p = this.players[side];
    if (!free) {
      if (p.freeRolls > 0) p.freeRolls--;
      else if (p.gold >= ROLL_COST) p.gold -= ROLL_COST;
      else return false;
    }

    const odds = SHOP_ODDS[p.level] ?? SHOP_ODDS[MAX_LEVEL];
    const maxed = this.refreshTeamMaxedBeasts();
    const hasMaxed = maxed.size > 0;
    const reuseShop = p.shop.length === SHOP_SIZE;
    const numTiers = SHOP_TIERS.length;

    // Precompute remaining available pool weight per rollTier (1..5) ONCE per roll (zero allocations!)
    const tierW = this.scratchTierWeights;
    tierW.fill(-1);

    const getTierWeight = (t: 1 | 2 | 3 | 4 | 5): number => {
      if (tierW[t] !== -1) return tierW[t];
      const list = BEASTS_BY_ROLL_TIER[t];
      let totalW = 0;
      for (let bi = 0; bi < list.length; bi++) {
        const b = list[bi];
        if (hasMaxed && maxed.has(b.id)) continue;
        if (b.unlockRequired && !this.unlockedMonsterIds.has(b.id)) continue;
        const cnt = this.pool.get(b.id) ?? 0;
        if (cnt > 0) totalW += cnt;
      }
      tierW[t] = totalW;
      return totalW;
    };

    for (let i = 0; i < SHOP_SIZE; i++) {
      const roll = this.rng.next() * 100;
      let acc = 0;
      let tier: number = SHOP_TIERS[0];
      for (let t = 0; t < numTiers; t++) {
        acc += odds[t];
        if (roll < acc) {
          tier = SHOP_TIERS[t];
          break;
        }
      }

      const tierOrder = TIER_FALLBACK_ORDER[tier] ?? TIER_FALLBACK_ORDER[1];
      let chosen: string | null = null;

      for (let oi = 0; oi < tierOrder.length; oi++) {
        const candTier = tierOrder[oi];
        const totalW = getTierWeight(candTier);
        if (totalW > 0) {
          const list = BEASTS_BY_ROLL_TIER[candTier];
          let w = this.rng.next() * totalW;
          for (let bi = 0; bi < list.length; bi++) {
            const b = list[bi];
            if (hasMaxed && maxed.has(b.id)) continue;
            if (b.unlockRequired && !this.unlockedMonsterIds.has(b.id)) continue;
            const cnt = this.pool.get(b.id) ?? 0;
            if (cnt <= 0) continue;
            w -= cnt;
            chosen = b.id;
            if (w <= 0) break;
          }
          break;
        }
      }

      // Extreme edge case: team owns 3★ of 100% of all remaining pool beasts (still NEVER leak locked 9G!)
      if (!chosen) {
        for (let oi = 0; oi < tierOrder.length && !chosen; oi++) {
          const list = BEASTS_BY_ROLL_TIER[tierOrder[oi]];
          if (!list) continue;
          for (let bi = 0; bi < list.length; bi++) {
            const b = list[bi];
            if (b.unlockRequired && !this.unlockedMonsterIds.has(b.id)) continue;
            if ((this.pool.get(b.id) ?? 0) > 0) {
              chosen = b.id;
              break;
            }
          }
        }
      }

      if (reuseShop) {
        p.shop[i].defId = chosen;
        p.shop[i].bought = false;
      } else {
        p.shop[i] = { defId: chosen, bought: false };
      }
    }
    return true;
  }

  private isEconomyPhase(): boolean {
    return this.phase === 'prep' || this.phase === 'combat';
  }

  /** UNLOCKED in BOTH prep and combat! */
  public rollShop(side: Side): boolean {
    if (!this.isEconomyPhase() || !this.players[side].active) return false;
    return this.refreshShopInternal(side, false);
  }

  public toggleShopLock(side: Side): boolean {
    if (!this.players[side].active) return false;
    this.players[side].shopLocked = !this.players[side].shopLocked;
    return this.players[side].shopLocked;
  }

  /** UNLOCKED in BOTH prep and combat! */
  public buyXp(side: Side): boolean {
    if (!this.isEconomyPhase()) return false;
    const p = this.players[side];
    if (!p.active || p.level >= MAX_LEVEL || p.gold < BUY_XP_COST) return false;
    p.gold -= BUY_XP_COST;
    this.addXp(side, BUY_XP_AMOUNT);
    return true;
  }

  public addXp(side: Side, amount: number): void {
    const p = this.players[side];
    const prevLv = p.level;
    p.xp += amount;
    while (p.level < MAX_LEVEL) {
      const req = LEVEL_XP_REQ[p.level];
      if (p.xp >= req) {
        p.xp -= req;
        p.level++;
      } else break;
    }
    if (p.level >= MAX_LEVEL) p.xp = 0;
    if (p.level > prevLv) this.checkMonsterUnlocks();
  }

  private findFreeBenchSlot(side: Side): number {
    const used = new Set(this.getBenchUnits(side).map((u) => u.benchIndex));
    for (let i = 0; i < BENCH_SIZE; i++) {
      if (!used.has(i)) return i;
    }
    return -1;
  }

  private findFreeBoardHex(side: Side): { col: number; row: number } | null {
    const allBoard = [...this.getBoardUnits(0), ...this.getBoardUnits(1)];
    const used = new Set(allBoard.map((u) => `${u.col},${u.row}`));
    const cols =
      this.mode === 'solo'
        ? [4, 5, 3, 6, 2, 7, 1, 8, 0, 9]
        : side === 0
          ? [2, 3, 4, 1, 0]
          : [7, 6, 5, 8, 9];
    const rows = [5, 6, 7, 8, 9];
    for (const r of rows) {
      for (const c of cols) {
        if (!used.has(`${c},${r}`)) return { col: c, row: r };
      }
    }
    return null;
  }

  public canMergeImmediately(side: Side, defId: string, benchOnly = false): boolean {
    const copies = this.players[side].units.filter(
      (u) => u.defId === defId && u.star === 1 && (!benchOnly || u.location === 'bench')
    );
    return copies.length >= 2;
  }

  /** UNLOCKED in BOTH prep and combat! */
  public buyShopSlot(side: Side, index: number): { ok: boolean; reason?: string } {
    if (!this.isEconomyPhase()) return { ok: false, reason: 'Không thể mua tướng lúc này.' };
    const p = this.players[side];
    if (!p.active) return { ok: false, reason: 'Người chơi không hoạt động.' };
    const slot = p.shop[index];
    if (!slot || slot.bought || !slot.defId) return { ok: false, reason: 'Ô cửa hàng trống.' };
    const def = BEAST_DEFS[slot.defId];
    if (!def) return { ok: false, reason: 'Linh thú không hợp lệ.' };
    if (p.gold < def.cost) return { ok: false, reason: 'Không đủ vàng.' };

    const freeBench = this.findFreeBenchSlot(side);
    const benchOnly = this.phase === 'combat';
    const willMerge = this.canMergeImmediately(side, def.id, benchOnly);
    if (freeBench === -1 && !willMerge) {
      return { ok: false, reason: 'Hàng chờ 12 ô đã đầy.' };
    }

    p.gold -= def.cost;
    this.takeFromPool(def.id);
    slot.bought = true;

    const unit: OwnedUnit = {
      uid: `ow_${this.uidSeq++}`,
      defId: def.id,
      star: 1,
      location: 'bench',
      col: side === 0 ? 0 : 5,
      row: 6,
      benchIndex: freeBench === -1 ? 99 : freeBench,
      items: [],
    };
    p.units.push(unit);
    if ((def.cost === 7 || def.cost === 9) && !this.announcedApexIds.has(`${side}:${def.id}:1`)) {
      this.announcedApexIds.add(`${side}:${def.id}:1`);
      const bp = benchToWorld(unit.benchIndex === 99 ? 0 : unit.benchIndex);
      this.pendingEvents.push({
        type: 'apex_arrival',
        side,
        defId: def.id,
        name: def.name,
        star: 1,
        x: bp.x,
        z: bp.z,
        isTwoSlot: def.slotCost === 2,
        cost: def.cost,
      });
    }
    this.tryAutoMerge(side);
    return { ok: true };
  }

  /**
   * Cascading 3-of-a-kind merge (1★ -> 2★ -> 3★).
   * During 'combat', only merges copies sitting on the Bench; board+bench merges happen immediately on return to 'prep'!
   */
  public tryAutoMerge(side: Side): number {
    const p = this.players[side];
    const benchOnly = this.phase === 'combat';
    let mergedCount = 0;
    let changed = true;

    while (changed) {
      changed = false;
      for (const star of [1, 2] as const) {
        const groups = new Map<string, OwnedUnit[]>();
        for (const u of p.units) {
          if (u.star !== star) continue;
          if (benchOnly && u.location !== 'bench') continue;
          const list = groups.get(u.defId) ?? [];
          list.push(u);
          groups.set(u.defId, list);
        }
        for (const [defId, list] of groups.entries()) {
          if (list.length < 3) continue;
          list.sort((a, b) => (a.location === 'board' ? -1 : b.location === 'board' ? 1 : 0));
          const keep = list[0];
          const consumed = [list[1], list[2]];
          const oldModel = getBeastModel(defId, star);
          const nextStar = (star + 1) as 2 | 3;
          const newModel = getBeastModel(defId, nextStar);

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
          const wp =
            keep.location === 'board'
              ? hexToWorld(keep.col, keep.row)
              : benchToWorld(keep.benchIndex);
          this.pendingEvents.push({
            type: 'star_up',
            side,
            uid: keep.uid,
            defId,
            star: nextStar,
            evolved,
            x: wp.x,
            z: wp.z,
            onBench: keep.location === 'bench',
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
              x: wp.x,
              z: wp.z,
            });
          }

          if (nextStar === 2) p.stats.evolutions2Star++;
          if (nextStar === 3) {
            p.stats.evolutions3Star++;
            this.teamThreeStarsCreated++;
            this.teamMaxedBeastIds.add(defId);
          }

          const keepDef = BEAST_DEFS[defId];
          if (keepDef?.cost === 7 || keepDef?.cost === 9) {
            this.pendingEvents.push({
              type: 'apex_arrival',
              side,
              defId,
              name: keepDef.name,
              star: nextStar,
              x: wp.x,
              z: wp.z,
              isTwoSlot: keepDef.slotCost === 2,
              cost: keepDef.cost,
            });
          }

          mergedCount++;
          changed = true;
          break;
        }
        if (changed) break;
      }
    }
    if (mergedCount > 0) this.checkMonsterUnlocks();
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
    if (!this.isEconomyPhase()) return { ok: false, reason: 'Không thể xếp thú lúc này.' };
    const p = this.players[side];
    const unit = p.units.find((u) => u.uid === uid);
    if (!unit) return { ok: false, reason: 'Không tìm thấy thú.' };

    // During COMBAT: only bench-to-bench swaps are permitted; board units are locked!
    if (this.phase === 'combat') {
      if (unit.location !== 'bench' || toLocation !== 'bench') {
        return { ok: false, reason: 'Không thể di chuyển linh thú đang đánh trên sân.' };
      }
      const targetIdx = Math.max(0, Math.min(BENCH_SIZE - 1, benchIndex ?? this.findFreeBenchSlot(side)));
      const occupant = p.units.find(
        (u) => u.uid !== uid && u.location === 'bench' && u.benchIndex === targetIdx
      );
      if (occupant) occupant.benchIndex = unit.benchIndex;
      unit.benchIndex = targetIdx;
      return { ok: true };
    }

    // PREP phase: full board + bench movement respecting 1-unit-per-hex & slotCost
    if (toLocation === 'board') {
      const targetCol = col ?? (side === 0 ? 2 : 7);
      const targetRow = row ?? 6;
      if (!isAllyPrepHex(targetCol, targetRow, side, this.mode)) {
        return { ok: false, reason: 'Chỉ được đặt thú trong vùng lục giác của bạn!' };
      }

      // Check partner's occupied hex (never stack or steal partner's hex)
      const partnerSide: Side = side === 0 ? 1 : 0;
      if (this.mode === 'coop') {
        const partnerOcc = this.players[partnerSide].units.find(
          (u) => u.location === 'board' && u.col === targetCol && u.row === targetRow
        );
        if (partnerOcc) return { ok: false, reason: 'Ô lục giác này đã có thú đồng đội!' };
      }

      const occupant = p.units.find(
        (u) => u.uid !== uid && u.location === 'board' && u.col === targetCol && u.row === targetRow
      );

      // Validate 2-Slot capacity when moving from bench to board
      if (unit.location === 'bench') {
        const unitCost = BEAST_DEFS[unit.defId]?.slotCost ?? 1;
        const occCost = occupant ? (BEAST_DEFS[occupant.defId]?.slotCost ?? 1) : 0;
        const nextUsed = this.getUsedBoardSlots(side) + unitCost - occCost;
        const maxSlots = this.getMaxBoardSlots(side);
        if (nextUsed > maxSlots) {
          return {
            ok: false,
            reason:
              unitCost === 2
                ? `Cự thú tốn 2 Slot! Cần ${nextUsed}/${maxSlots} Slot trống.`
                : `Đã đạt tối đa ${maxSlots} Slot đội hình.`,
          };
        }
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
      this.checkJointMaxTraitAnnouncement();
      this.checkMonsterUnlocks();
      return { ok: true };
    } else {
      const targetIdx = Math.max(0, Math.min(BENCH_SIZE - 1, benchIndex ?? this.findFreeBenchSlot(side)));
      const occupant = p.units.find(
        (u) => u.uid !== uid && u.location === 'bench' && u.benchIndex === targetIdx
      );
      if (occupant && unit.location === 'board') {
        const unitCost = BEAST_DEFS[unit.defId]?.slotCost ?? 1;
        const occCost = BEAST_DEFS[occupant.defId]?.slotCost ?? 1;
        const nextUsed = this.getUsedBoardSlots(side) + occCost - unitCost;
        const maxSlots = this.getMaxBoardSlots(side);
        if (nextUsed > maxSlots) {
          return { ok: false, reason: `Không đủ Slot để đổi vào Cự Thú 2 Slot (${nextUsed}/${maxSlots})!` };
        }
      }
      if (occupant) {
        occupant.location = unit.location;
        occupant.col = unit.col;
        occupant.row = unit.row;
        occupant.benchIndex = unit.benchIndex;
      }
      unit.location = 'bench';
      unit.benchIndex = targetIdx;
      this.checkMonsterUnlocks();
      return { ok: true };
    }
  }

  /** Selling works on Board+Bench in Prep, and ONLY on Bench in Combat! */
  public sellUnit(side: Side, uid: string): { ok: boolean; goldGained: number; reason?: string } {
    if (!this.isEconomyPhase()) return { ok: false, goldGained: 0, reason: 'Không thể bán lúc này.' };
    const p = this.players[side];
    const idx = p.units.findIndex((u) => u.uid === uid);
    if (idx === -1) return { ok: false, goldGained: 0, reason: 'Không tìm thấy thú.' };
    const unit = p.units[idx];
    if (this.phase === 'combat' && unit.location !== 'bench') {
      return { ok: false, goldGained: 0, reason: 'Không thể bán linh thú đang chiến đấu trên sân.' };
    }

    const def = BEAST_DEFS[unit.defId];
    const refund = SELL_VALUES[def.cost][unit.star];
    const copies = unit.star === 1 ? 1 : unit.star === 2 ? 3 : 9;
    const wp =
      unit.location === 'board'
        ? hexToWorld(unit.col, unit.row)
        : benchToWorld(unit.benchIndex);

    if (unit.items.length > 0) p.items.push(...unit.items);
    this.returnToPool(unit.defId, copies);
    p.gold += refund;
    p.units.splice(idx, 1);

    this.pendingEvents.push({
      type: 'unit_sold',
      side,
      x: wp.x,
      z: wp.z,
      gold: refund,
    });
    this.checkMonsterUnlocks();
    return { ok: true, goldGained: refund };
  }

  public equipItem(side: Side, itemIndex: number, uid: string): { ok: boolean; reason?: string; combined?: ItemId } {
    if (!this.isEconomyPhase()) return { ok: false, reason: 'Không thể lắp trang bị lúc này.' };
    const p = this.players[side];
    const item = p.items[itemIndex];
    const unit = p.units.find((u) => u.uid === uid);
    if (!item || !unit) return { ok: false, reason: 'Trang bị hoặc thú không hợp lệ.' };
    if (this.phase === 'combat' && unit.location !== 'bench') {
      return { ok: false, reason: 'Trong giao tranh chỉ lắp được cho thú trên Hàng Chờ.' };
    }

    if (isSigil(item)) {
      const existingIdx = unit.items.findIndex((i) => isSigil(i));
      if (existingIdx !== -1) {
        const existing = unit.items[existingIdx];
        const combined = combineSigils(existing, item);
        if (combined) {
          unit.items[existingIdx] = combined;
          p.items.splice(itemIndex, 1);
          this.checkMonsterUnlocks();
          return { ok: true, combined };
        }
      }
    }

    if (unit.items.length >= MAX_ITEMS_PER_UNIT) return { ok: false, reason: 'Thú đã đeo tối đa 3 trang bị.' };
    unit.items.push(item);
    p.items.splice(itemIndex, 1);
    this.checkMonsterUnlocks();
    return { ok: true };
  }

  public useRemover(side: Side, uid: string): { ok: boolean; reason?: string } {
    if (!this.isEconomyPhase()) return { ok: false, reason: 'Không thể tháo đồ lúc này.' };
    const p = this.players[side];
    if (p.removers <= 0) return { ok: false, reason: 'Không còn Búa Tách Trang Bị.' };
    const unit = p.units.find((u) => u.uid === uid);
    if (!unit || unit.items.length === 0) return { ok: false, reason: 'Thú không mang trang bị.' };
    if (this.phase === 'combat' && unit.location !== 'bench') {
      return { ok: false, reason: 'Trong giao tranh chỉ tháo đồ trên Hàng Chờ.' };
    }
    p.items.push(...unit.items);
    unit.items = [];
    p.removers--;
    this.checkMonsterUnlocks();
    return { ok: true };
  }

  public sendGold(fromSide: Side, amount: 10 | 25): { ok: boolean; reason?: string } {
    if (this.mode !== 'coop') return { ok: false, reason: 'Chỉ dùng được trong chế độ Co-op 2 người.' };
    if (!this.isEconomyPhase()) return { ok: false, reason: 'Chỉ chuyển vàng trong trận đấu.' };
    const toSide: Side = fromSide === 0 ? 1 : 0;
    const from = this.players[fromSide];
    const to = this.players[toSide];
    if (from.gold < amount) return { ok: false, reason: `Không đủ ${amount}G để chuyển.` };
    from.gold -= amount;
    to.gold += amount;
    from.stats.goldGifted += amount;
    this.pendingEvents.push({ type: 'gold_gift', fromSide, toSide, amount });
    return { ok: true };
  }

  public toggleReady(side: Side): boolean {
    if (!this.players[side].active) return false;
    if (this.phase === 'lobby') {
      this.players[side].ready = !this.players[side].ready;
      return this.players[side].ready;
    }
    if (this.phase === 'prep') {
      this.players[side].ready = !this.players[side].ready;
      const allReady = this.getActiveSides().every((s) => this.players[s].ready);
      if (allReady) this.startCombat();
      return this.players[side].ready;
    }
    return false;
  }

  public autoFillBoardIfUnderCap(side: Side): void {
    const p = this.players[side];
    const maxSlots = this.getMaxBoardSlots(side);
    while (this.getUsedBoardSlots(side) < maxSlots) {
      const bench = this.getBenchUnits(side);
      const fit = bench.find(
        (u) => this.getUsedBoardSlots(side) + (BEAST_DEFS[u.defId]?.slotCost ?? 1) <= maxSlots
      );
      if (!fit) break;
      const hex = this.findFreeBoardHex(side);
      if (!hex) break;
      fit.location = 'board';
      fit.col = hex.col;
      fit.row = hex.row;
      fit.benchIndex = -1;
    }
    // Check trait 6 achievement across combined team
    const traits = this.getCombinedTeamTraits();
    if (traits.some((t) => t.tier >= 3)) p.stats.hitTrait6 = true;
  }

  public startCombat(): void {
    for (const s of this.getActiveSides()) {
      this.autoFillBoardIfUnderCap(s);
    }
    this.checkMonsterUnlocks();

    if (!this.nextEnemyWave || this.nextEnemyWave.level !== this.level) {
      this.generateCurrentWave();
    }

    this.combatKillsCountedThisRound = 0;
    this.phase = 'combat';
    this.phaseDurationSec = COMBAT_MAX_SEC;
    this.phaseEndsAt = Date.now() + COMBAT_MAX_SEC * 1000;

    const allies = this.getActiveSides().map((side) => ({
      side,
      units: this.getBoardUnits(side),
      augments: [...this.players[side].augments],
      emblemTrait: this.players[side].emblemTrait,
      pactBonusRounds: this.players[side].pactBonusRounds,
    }));

    this.combatSim = new CombatSimulator(allies, this.nextEnemyWave!, {
      seed: this.rng.int(1, 999999),
      arenaModifier: this.arenaModifier,
      elementalHexes: this.elementalHexes,
    });
  }

  public stepCombat(): CombatFrameSnapshot | null {
    if (this.phase !== 'combat' || !this.combatSim) return null;

    this.combatSim.step();
    const frame = this.combatSim.getSnapshot();

    // Track enemy non-summon deaths live so 9G kill thresholds unlock immediately mid-fight!
    let roundKillsDelta = 0;
    for (let i = 0; i < frame.events.length; i++) {
      const ev = frame.events[i];
      if (ev.type === 'death' && ev.team === 1 && !ev.isSummon) {
        roundKillsDelta++;
      }
    }
    if (roundKillsDelta > 0) {
      this.teamTotalKills += roundKillsDelta;
      this.combatKillsCountedThisRound += roundKillsDelta;
      this.checkMonsterUnlocks();
    }

    if (this.combatSim.finished) {
      this.resolveCombatEnd();
    }

    const extraEvents = this.drainEvents();
    if (extraEvents.length > 0) frame.events.push(...extraEvents);
    return frame;
  }

  public resolveCombatEnd(): void {
    const res = this.combatSim?.result;
    if (!res) return;

    // Accumulate per-unit & per-player damage totals
    let killsFromMeter = 0;
    for (const entry of res.damageMeter) {
      if (entry.isSummon || entry.team !== 0) continue;
      killsFromMeter += entry.kills;
      const side: Side = entry.ownerSide === 1 ? 1 : 0;
      const p = this.players[side];
      const dmg = entry.physical + entry.magic + entry.trueDmg;
      p.stats.totalDamageDealt += dmg;
      const prev = p.stats.unitDamageTotals[entry.defId] ?? {
        defId: entry.defId,
        star: entry.star,
        physical: 0,
        magic: 0,
        trueDmg: 0,
        kills: 0,
      };
      if (entry.star > prev.star) prev.star = entry.star;
      prev.physical += entry.physical;
      prev.magic += entry.magic;
      prev.trueDmg += entry.trueDmg;
      prev.kills += entry.kills;
      p.stats.unitDamageTotals[entry.defId] = prev;
    }
    if (killsFromMeter > this.combatKillsCountedThisRound) {
      this.teamTotalKills += killsFromMeter - this.combatKillsCountedThisRound;
      this.combatKillsCountedThisRound = killsFromMeter;
    }

    const bossLevel = isBossLevel(this.level);
    let damageTaken = 0;
    let hpHealed = 0;
    let rewardsNote = '';

    if (res.winnerSide === 0) {
      this.maxWaveCleared = Math.max(this.maxWaveCleared, this.level);
      for (const s of this.getActiveSides()) {
        const p = this.players[s];
        p.gold += 1;
        p.streak = p.streak >= 0 ? p.streak + 1 : 1;
        p.stats.levelsWon++;
        if (p.stats.droppedBelow25AtLevel !== null) p.stats.survivedLowHpLevels++;
      }

      if (bossLevel) {
        this.bossesSlain++;
        hpHealed = BOSS_WIN_HEAL_HP;
        this.teamHp = Math.min(this.teamMaxHp, this.teamHp + hpHealed);
        const bonusGold = 4 + Math.floor(this.level / 5) * 2;
        const dropCombined = this.level % 10 === 0;
        for (const s of this.getActiveSides()) {
          const p = this.players[s];
          p.gold += bonusGold;
          p.items.push(this.rng.pick(SIGIL_IDS));
          p.items.push(this.rng.pick(SIGIL_IDS));
          if (dropCombined) {
            p.items.push(this.rng.pick(COMBINED_ITEM_IDS));
          } else {
            p.items.push(this.rng.pick(SIGIL_IDS));
            p.removers += 1;
          }
          p.stats.bossesSlain++;
        }
        rewardsNote = `Hạ Boss! +${hpHealed} HP, +${bonusGold}G & Rương Kho Báu (${dropCombined ? '2 Ấn + 1 Đồ' : '3 Ấn + Búa'})`;
        this.pendingEvents.push({ type: 'loot_drop', x: 0, z: -2, kind: dropCombined ? 'item' : 'sigil' });
      }
    } else {
      damageTaken = calcCoopLossDamage(this.level, Math.max(1, res.survivingEnemies), res.bossAlive);
      this.teamHp = Math.max(0, this.teamHp - damageTaken);
      for (const s of this.getActiveSides()) {
        const p = this.players[s];
        p.streak = p.streak <= 0 ? p.streak - 1 : -1;
        p.stats.levelsLost++;
        if (this.teamHp <= LOW_HP_WARNING && p.stats.droppedBelow25AtLevel === null) {
          p.stats.droppedBelow25AtLevel = this.level;
        }
      }

      // Check Khế Ước Bất Diệt (aug_d_pact)
      if (this.teamHp <= 0) {
        const pactHolder = this.getActiveSides().find(
          (s) => this.players[s].augments.includes('aug_d_pact') && !this.players[s].pactUsed
        );
        if (pactHolder !== undefined) {
          this.players[pactHolder].pactUsed = true;
          this.teamHp = 10;
          hpHealed = 10;
          for (const s of this.getActiveSides()) {
            this.players[s].gold += 20;
            this.players[s].pactBonusRounds = 2;
          }
          rewardsNote = 'Khế Ước Bất Diệt: Sống sót ở 10 HP (+20G, +25% ST)!';
        }
      }
    }

    for (const s of this.getActiveSides()) {
      const p = this.players[s];
      if (p.streak > p.stats.maxStreak) p.stats.maxStreak = p.streak;
      if (p.pactBonusRounds > 0) p.pactBonusRounds--;
    }

    this.lastRoundSummary = {
      level: this.level,
      winnerSide: res.winnerSide,
      endReason: res.endReason,
      survivingAllies: res.survivingAllies,
      survivingEnemies: res.survivingEnemies,
      damageTaken,
      hpHealed,
      isBoss: bossLevel,
      isFinalBoss: this.level === FINAL_BOSS_LEVEL,
      rewardsNote,
    };
    this.roundHistory.push({ ...this.lastRoundSummary });
    if (this.roundHistory.length > 50) this.roundHistory.shift();

    if (this.teamHp <= 0) {
      this.finishMatch(false);
      return;
    }

    // Generous item drop schedule:
    // - Boss loss consolation: +1 Base Sigil
    // - Every even non-boss level (2, 4, 6, 8, 12, 14...): +1 Base Sigil (+30% chance of 2nd Sigil from Lv 11+)
    if (bossLevel && res.winnerSide !== 0) {
      for (const s of this.getActiveSides()) {
        this.players[s].items.push(this.rng.pick(SIGIL_IDS));
      }
      this.pendingEvents.push({ type: 'loot_drop', x: 0, z: 2, kind: 'sigil' });
    } else if (!bossLevel && this.level % 2 === 0) {
      let extraCount = 0;
      for (const s of this.getActiveSides()) {
        const p = this.players[s];
        p.items.push(this.rng.pick(SIGIL_IDS));
        if (this.level >= 11 && this.rng.next() < 0.3) {
          p.items.push(this.rng.pick(SIGIL_IDS));
          extraCount++;
        }
      }
      rewardsNote = rewardsNote
        ? `${rewardsNote} • +${extraCount > 0 ? '2' : '1'} Ấn`
        : `Rơi ${extraCount > 0 ? '1–2' : '1'} Ấn Nguyên Tố!`;
      this.pendingEvents.push({ type: 'loot_drop', x: 0, z: 2, kind: 'sigil' });
    }

    // Payout economy for next level
    const nextLevel = this.level + 1;
    for (const s of this.getActiveSides()) {
      const p = this.players[s];
      p.gold += baseRoundIncome(nextLevel) + this.getInterest(s) + streakBonus(Math.abs(p.streak));
      this.addXp(s, AUTO_ROUND_XP);
    }

    this.checkMonsterUnlocks();

    this.phase = 'round_result';
    this.phaseDurationSec = ROUND_RESULT_SEC;
    this.phaseEndsAt = Date.now() + ROUND_RESULT_SEC * 1000;
  }

  public advanceAfterRoundResult(): void {
    if (this.phase !== 'round_result') return;
    if (
      this.level === FINAL_BOSS_LEVEL &&
      this.lastRoundSummary?.winnerSide === 0 &&
      !this.endlessUnlocked
    ) {
      this.finishMatch(true);
      return;
    }
    this.level++;
    this.generateCurrentWave();
    if (this.isAugmentLevel(this.level)) {
      this.enterAugmentPhase();
    } else {
      this.enterPrepPhase();
    }
  }

  private finishMatch(victoryFinal = false): void {
    this.phase = victoryFinal ? 'victory_final' : 'game_over';
    if (this.combatSim) {
      this.combatSim.dispose();
      this.combatSim = null;
    }
    let mvp: MatchSummary['mvp'] = null;
    const jointTraits = this.getCombinedTeamTraits();

    for (const s of this.getActiveSides()) {
      const p = this.players[s];
      const achs: string[] = [];
      if (p.stats.evolutions3Star > 0) achs.push('ach_first_3star');
      if (p.stats.used2Colossi) achs.push('ach_colossus_king');
      if (victoryFinal || this.level > FINAL_BOSS_LEVEL) achs.push('ach_final_boss_25');
      if (this.level >= 20) achs.push('ach_endless_20');
      if (p.stats.survivedLowHpLevels >= 3) achs.push('ach_comeback');
      if (p.stats.maxStreak >= 6) achs.push('ach_win_streak');
      if (this.bossesSlain >= 3) achs.push('ach_boss_slayer');
      if (p.stats.hitTrait6) achs.push('ach_trait_6');
      p.stats.achievements = achs;

      for (const u of Object.values(p.stats.unitDamageTotals)) {
        const total = u.physical + u.magic + u.trueDmg;
        if (!mvp || total > mvp.totalDamage) {
          mvp = { side: s, defId: u.defId, star: u.star, totalDamage: total, kills: u.kills };
        }
      }
    }

    const toSum = (p: InternalPlayer) => ({
      active: p.active,
      name: p.name,
      avatarId: p.avatarId,
      totalDamage: p.stats.totalDamageDealt,
      finalTraits: this.mode === 'coop' ? jointTraits : countBoardTraits(this.getBoardUnits(p.side), p.emblemTrait),
      finalBoard: this.getBoardUnits(p.side),
      augments: [...p.augments],
      stats: { ...p.stats },
    });

    this.matchSummary = {
      mode: this.mode,
      reachedLevel: this.level,
      bossesSlain: this.bossesSlain,
      durationSec: Math.round((Date.now() - this.startedAt) / 1000),
      arenaModifier: this.arenaModifier,
      victoryFinal,
      jointTraits,
      mvp,
      players: [toSum(this.players[0]), toSum(this.players[1])],
    };
  }

  public getPublicState(mySide: Side): RoomStateSnapshot {
    const toPub = (p: InternalPlayer): PlayerPublicState => {
      const board = p.units.filter((u) => u.location === 'board');
      const bench = p.units.filter((u) => u.location === 'bench');
      const isMe = p.side === mySide;
      return {
        side: p.side,
        active: p.active,
        name: p.name,
        avatarId: p.avatarId,
        connected: p.connected,
        hp: this.teamHp,
        maxHp: this.teamMaxHp,
        gold: p.gold,
        interest: this.getInterest(p.side),
        streak: p.streak,
        level: p.level,
        xp: p.xp,
        xpReq: LEVEL_XP_REQ[p.level] ?? 0,
        usedBoardSlots: this.getUsedBoardSlots(p.side),
        maxBoardSlots: this.getMaxBoardSlots(p.side),
        ready: p.ready,
        shopLocked: p.shopLocked,
        freeRolls: p.freeRolls,
        augments: [...p.augments],
        emblemTrait: p.emblemTrait,
        board,
        bench: isMe ? bench : [],
        items: [...p.items],
        removers: p.removers,
        shop: isMe ? p.shop.map((s) => ({ ...s })) : [],
        augmentChoices: isMe && p.augmentChoices ? [...p.augmentChoices] : null,
        augmentRerollUsed: p.augmentRerollUsed,
        pactUsed: p.pactUsed,
        pactBonusRounds: p.pactBonusRounds,
        lastEmote: p.lastEmote,
        stats: { ...p.stats },
      };
    };

    const previewWave: PreviewEnemyUnit[] = (this.nextEnemyWave?.units ?? []).map((u) => ({
      uid: u.uid,
      defId: u.defId,
      star: u.star,
      col: u.col,
      row: u.row,
      isBoss: u.isBoss,
      items: u.items,
    }));

    return {
      roomId: this.roomId,
      mode: this.mode,
      phase: this.phase,
      level: this.level,
      teamHp: this.teamHp,
      teamMaxHp: this.teamMaxHp,
      isBossLevel: Boolean(this.nextEnemyWave?.isBoss),
      isFinalBoss: Boolean(this.nextEnemyWave?.isFinalBoss),
      endlessUnlocked: this.endlessUnlocked,
      matchEpoch: this.matchEpoch,
      bossTitle: this.nextEnemyWave?.isBoss ? this.nextEnemyWave.title : null,
      bossesSlain: this.bossesSlain,
      arenaModifier: this.arenaModifier,
      elementalHexes: this.elementalHexes.map((h) => ({ ...h })),
      nextEnemyWave: previewWave,
      phaseEndsAt: this.phaseEndsAt,
      phaseDurationSec: this.phaseDurationSec,
      players: [toPub(this.players[0]), toPub(this.players[1])],
      lastRoundSummary: this.lastRoundSummary,
      matchSummary: this.matchSummary,
      monsterUnlocks: this.getMonsterUnlocksSnapshot(),
      poolRemaining: this.getPoolRemaining(),
      mySide,
    };
  }
}
