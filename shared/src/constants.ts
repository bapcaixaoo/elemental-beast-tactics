export {
  HEX_COLS,
  HEX_ROWS,
  HEX_RADIUS,
  HEX_WIDTH,
  HEX_ROW_STEP,
  BENCH_SIZE,
  BENCH_STEP,
  BENCH_Z,
} from './hexMath.js';

export const BOARD_COLS = 10;
export const BOARD_ROWS = 10;

export const START_HP = 100;
export const LOW_HP_WARNING = 25;
export const START_GOLD = 8;
export const START_LEVEL = 3;
export const MAX_LEVEL = 14;
export const MAX_ITEMS_PER_UNIT = 3;
export const SHOP_SIZE = 5;
export const ROLL_COST = 2;
export const BUY_XP_COST = 4;
export const BUY_XP_AMOUNT = 4;
export const AUTO_ROUND_XP = 2;

export const TICK_HZ = 10;
export const TICK_MS = 1000 / TICK_HZ;
export const TICK_DT = 1 / TICK_HZ;

export const AUGMENT_DURATION_SEC = 20;
export const PREP_DURATION_SEC = 25;
export const COMBAT_MAX_SEC = 65;
export const OVERTIME_START_SEC = 42;
export const ROUND_RESULT_SEC = 2.2;

export const FINAL_BOSS_LEVEL = 25;
export const ENEMY_MAX_SLOTS_COOP = 28;
export const ENEMY_MAX_SLOTS_SOLO = 16;

/** Tactical slower combat pacing multipliers for readable 18-32s fights */
export const COMBAT_HP_PACE_MULT = 1.28;
export const COMBAT_AS_PACE_MULT = 0.70;
export const COMBAT_SKILL_PACE_MULT = 0.82;

export const MAX_ROOMS = 20;
export const RECONNECT_GRACE_MS = 45_000;
export const EMPTY_ROOM_GC_MS = 60_000;
export const FINISHED_ROOM_GC_MS = 5 * 60_000;
export const STALE_ROOM_GC_MS = 20 * 60_000;
export const MAX_CHAT_HISTORY = 30;

export const AUGMENT_LEVELS = [1, 5, 10, 15, 20] as const;
export const BOSS_INTERVAL = 5;
export const BOSS_WIN_HEAL_HP = 3;

export function isBossLevel(level: number): boolean {
  return level > 0 && level % BOSS_INTERVAL === 0;
}

/** Light HP loss formula with strict caps so endless Co-op games last longer */
export function calcCoopLossDamage(level: number, survivingEnemies: number, bossAlive: boolean): number {
  const raw = 1 + Math.max(0, survivingEnemies) + (bossAlive ? 2 : 0);
  const cap = level <= 10 ? 5 : level <= 20 ? 7 : 9;
  return Math.min(cap, raw);
}

/** Global 0.7x beast scale & dramatic 1★ / 2★ / 3★ scaling */
export const BEAST_SCALE_GLOBAL = 0.7;
export const STAR_SCALE_MULT: Record<1 | 2 | 3, number> = {
  1: 1.0,
  2: 1.18,
  3: 1.42,
};
export const STAR_HP_MULT: Record<1 | 2 | 3, number> = {
  1: 1.0,
  2: 2.0,
  3: 3.8,
};
export const STAR_AD_MULT: Record<1 | 2 | 3, number> = {
  1: 1.0,
  2: 1.85,
  3: 3.5,
};
export const STAR_SKILL_MULT: Record<1 | 2 | 3, number> = {
  1: 1.0,
  2: 1.9,
  3: 3.8,
};
export const STAR3_MANA_DISCOUNT = 0.85; // -15% maxMana for 3★

/** Per-model Y-axis facing correction so 100% of models face local +Z */
export const MODEL_FACING_OFFSET_Y: Record<string, number> = {
  'monster/stone-golem.glb': 0,
  'monster/werewolf-creature.glb': 0,
  'monster/insectoid-alien.glb': 0,
};

export function getModelFacingOffsetY(url: string): number {
  for (const [k, v] of Object.entries(MODEL_FACING_OFFSET_Y)) {
    if (url.endsWith(k)) return v;
  }
  return 0;
}

export const POOL_COUNTS: Record<number, number> = {
  1: 12,
  2: 12,
  3: 12,
  4: 12,
  5: 10,
  7: 9,
  9: 9,
};
export const SHARED_POOL_SIZES = POOL_COUNTS;

export const LEVEL_XP_REQ: Record<number, number> = {
  1: 2,
  2: 2,
  3: 4,
  4: 8,
  5: 12,
  6: 18,
  7: 26,
  8: 34,
  9: 44,
  10: 56,
  11: 68,
  12: 80,
  13: 92,
  14: 0,
};

export const SHOP_TIERS = [1, 2, 3, 4, 5] as const;
export type RollTier = (typeof SHOP_TIERS)[number];

/** Shop rollTier odds [Tier 1, Tier 2, Tier 3, Tier 4, Tier 5 (5G + 7G + unlocked 9G)] summing to 100 for Lv 1..14 */
export const SHOP_ODDS: Record<number, [number, number, number, number, number]> = {
  1:  [100,  0,  0,  0,  0],
  2:  [100,  0,  0,  0,  0],
  3:  [ 75, 25,  0,  0,  0],
  4:  [ 55, 30, 15,  0,  0],
  5:  [ 42, 33, 20,  5,  0],
  6:  [ 28, 32, 27, 11,  2],
  7:  [ 19, 26, 29, 19,  7],
  8:  [ 14, 20, 26, 24, 16],
  9:  [ 10, 15, 22, 25, 28],
  10: [  6, 11, 16, 22, 45],
  11: [  4,  7, 12, 19, 58],
  12: [  2,  5,  9, 15, 69],
  13: [  1,  4,  7, 13, 75],
  14: [  1,  2,  5, 10, 82],
};

/** Sell value by [cost][star] */
export const SELL_VALUES: Record<number, Record<1 | 2 | 3, number>> = {
  1: { 1: 1, 2: 3, 3: 9 },
  2: { 1: 2, 2: 5, 3: 17 },
  3: { 1: 3, 2: 8, 3: 26 },
  4: { 1: 4, 2: 11, 3: 35 },
  5: { 1: 5, 2: 14, 3: 44 },
  7: { 1: 7, 2: 20, 3: 62 },
  9: { 1: 9, 2: 26, 3: 80 },
};

export function baseRoundIncome(level: number): number {
  if (level <= 2) return 6;
  if (level <= 5) return 7;
  if (level <= 10) return 8;
  return 9;
}

export function streakBonus(absStreak: number): number {
  if (absStreak >= 6) return 3;
  if (absStreak >= 4) return 2;
  if (absStreak >= 2) return 1;
  return 0;
}

export type OriginId = 'dino' | 'ocean' | 'jungle' | 'butterfly' | 'sky' | 'plains' | 'cartoon';
export type ElementId = 'fire' | 'ice' | 'lightning' | 'poison' | 'shadow' | 'holy';
export type TraitId = OriginId | ElementId;
export type DamageType = 'physical' | 'magic';

export const DAMAGE_TYPE_META: Record<
  DamageType,
  { short: 'STVL' | 'STPT'; full: string; color: string; bg: string; buildHint: string }
> = {
  physical: {
    short: 'STVL',
    full: 'Sát Thương Vật Lý',
    color: '#ea580c',
    bg: 'rgba(251, 146, 60, 0.2)',
    buildHint: 'Ưu tiên trang bị STVL (ATK), Tốc Đánh & Chí Mạng',
  },
  magic: {
    short: 'STPT',
    full: 'Sát Thương Phép Thuật',
    color: '#0284c7',
    bg: 'rgba(56, 189, 248, 0.2)',
    buildHint: 'Ưu tiên trang bị STPT (AP), Mana & Kháng/Giáp',
  },
};

/** Elemental counter bonus: attacker -> defender => multiplier bonus */
export const ELEMENT_COUNTER_BONUS: Partial<Record<ElementId, Partial<Record<ElementId, number>>>> = {
  fire: { poison: 0.12 },
  poison: { lightning: 0.12 },
  lightning: { ice: 0.12 },
  ice: { fire: 0.12 },
  holy: { shadow: 0.10 },
  shadow: { holy: 0.10 },
};

export function getElementCounterMultiplier(attacker: ElementId, defender: ElementId): number {
  const bonus = ELEMENT_COUNTER_BONUS[attacker]?.[defender] ?? 0;
  return 1 + bonus;
}

/** Special Elemental Hex Tiles (creative hex-board tactical mechanic) */
export type ElementalHexKind = 'ember' | 'mana_well' | 'bastion' | 'fury_spire';

export interface ElementalHexTile {
  col: number;
  row: number;
  kind: ElementalHexKind;
}

export interface ElementalHexDef {
  kind: ElementalHexKind;
  name: string;
  color: string;
  shortTag: string;
  desc: string;
}

export const ELEMENTAL_HEX_DEFS: Record<ElementalHexKind, ElementalHexDef> = {
  ember: {
    kind: 'ember',
    name: 'Ô Hỏa Diệm',
    color: '#f97316',
    shortTag: '+TĐ',
    desc: 'Linh thú đứng tại đây đầu trận nhận +25% Tốc Đánh & +10% Hút Máu.',
  },
  mana_well: {
    kind: 'mana_well',
    name: 'Ô Suối Năng Lượng',
    color: '#22d3ee',
    shortTag: '+MP',
    desc: 'Linh thú đứng tại đây đầu trận nhận +30 Mana khởi đầu & +4 Mana/s.',
  },
  bastion: {
    kind: 'bastion',
    name: 'Ô Pháo Đài',
    color: '#facc15',
    shortTag: '+GIÁP',
    desc: 'Linh thú đứng tại đây đầu trận nhận Khiên 22% MaxHP & +25 Giáp/KP.',
  },
  fury_spire: {
    kind: 'fury_spire',
    name: 'Ô Chiến Ý',
    color: '#e879f9',
    shortTag: '+ST',
    desc: 'Linh thú đứng tại đây đầu trận nhận +18% Sát Thương & +20% Chí Mạng.',
  },
};

export const TIER_COLORS: Record<number, string> = {
  1: '#94a3b8',
  2: '#22c55e',
  3: '#38bdf8',
  4: '#c084fc',
  5: '#f59e0b',
  7: '#e879f9',
  9: '#f43f5e',
};

export const ELEMENT_COLORS: Record<ElementId, string> = {
  fire: '#f97316',
  ice: '#38bdf8',
  lightning: '#eab308',
  poison: '#22c55e',
  shadow: '#a855f7',
  holy: '#fde047',
};
