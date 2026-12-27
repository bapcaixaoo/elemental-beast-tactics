export const BOARD_COLS = 8; // x = 0..7 (P1: 0..3, P2: 4..7)
export const BOARD_ROWS = 6; // z = 0..5
export const TILE_SIZE = 1.6;
export const BENCH_SIZE = 8;
export const HALF_COLS = 4;

export const START_HP = 80;
export const SUDDEN_DEATH_HP = 25;
export const START_GOLD = 6;
export const START_LEVEL = 3;
export const MAX_LEVEL = 9;
export const MAX_ITEMS_PER_UNIT = 3;
export const SHOP_SIZE = 5;
export const ROLL_COST = 2;
export const BUY_XP_COST = 4;
export const BUY_XP_AMOUNT = 4;
export const AUTO_ROUND_XP = 2;

export const START_SPIRIT = 30;
export const MAX_SPIRIT = 100;
export const SPIRIT_PER_SEC = 7;
export const SPIRIT_PER_SEC_OVERTIME = 12;
export const SPIRIT_ON_SKILL = 2;
export const SPIRIT_ON_ALLY_DEATH = 6;
export const PERFECT_PARRY_SPIRIT = 15;

export const TICK_HZ = 10;
export const TICK_MS = 1000 / TICK_HZ;
export const TICK_DT = 1 / TICK_HZ;

export const AUGMENT_DURATION_SEC = 18;
export const PREP_DURATION_SEC = 22;
export const COMBAT_MAX_SEC = 35;
export const OVERTIME_START_SEC = 22;
export const ROUND_RESULT_SEC = 3;
export const EARLY_START_COUNTDOWN_SEC = 1.5;

export const MAX_ROOMS = 20;
export const RECONNECT_GRACE_MS = 45_000;
export const EMPTY_ROOM_GC_MS = 60_000;
export const FINISHED_ROOM_GC_MS = 5 * 60_000;
export const STALE_ROOM_GC_MS = 20 * 60_000;
export const MAX_CHAT_HISTORY = 50;

export const PVE_ROUNDS = [3, 7, 11] as const;
export const AUGMENT_ROUNDS = [1, 5, 9] as const;

export const POOL_COUNTS: Record<number, number> = {
  1: 14,
  2: 12,
  3: 11,
  4: 10,
  5: 9,
};

export const LEVEL_XP_REQ: Record<number, number> = {
  3: 4,
  4: 8,
  5: 16,
  6: 24,
  7: 36,
  8: 52,
  9: 0,
};

/** Shop tier odds [1G, 2G, 3G, 4G, 5G] summing to 100 */
export const SHOP_ODDS: Record<number, [number, number, number, number, number]> = {
  3: [75, 25, 0, 0, 0],
  4: [55, 30, 15, 0, 0],
  5: [40, 35, 20, 5, 0],
  6: [25, 35, 28, 12, 0],
  7: [18, 28, 30, 20, 4],
  8: [12, 20, 28, 28, 12],
  9: [8, 14, 22, 31, 25],
};

/** Sell value by [cost][star] */
export const SELL_VALUES: Record<number, Record<1 | 2 | 3, number>> = {
  1: { 1: 1, 2: 3, 3: 9 },
  2: { 1: 2, 2: 5, 3: 17 },
  3: { 1: 3, 2: 8, 3: 26 },
  4: { 1: 4, 2: 11, 3: 35 },
  5: { 1: 5, 2: 14, 3: 44 },
};

export function baseRoundIncome(round: number): number {
  if (round <= 2) return 5;
  if (round === 3) return 6;
  return 7;
}

export function streakBonus(absStreak: number): number {
  if (absStreak >= 6) return 3;
  if (absStreak >= 4) return 2;
  if (absStreak >= 2) return 1;
  return 0;
}

export function baseRoundDamage(round: number): number {
  if (round <= 2) return 3;
  if (round <= 6) return 5;
  if (round <= 10) return 8;
  if (round <= 14) return 11;
  return 15;
}

export function unitSurvivorDamage(cost: number, star: 1 | 2 | 3, isSummon: boolean): number {
  if (isSummon) return 0;
  const high = cost >= 4;
  if (star === 1) return high ? 2 : 1;
  if (star === 2) return high ? 3 : 2;
  return high ? 5 : 3;
}

export function pveLossDamage(round: number): number {
  if (round <= 3) return 4;
  if (round <= 7) return 6;
  return 8;
}

export type OriginId = 'dino' | 'ocean' | 'jungle' | 'butterfly' | 'sky' | 'plains' | 'cartoon';
export type ElementId = 'fire' | 'ice' | 'lightning' | 'poison' | 'shadow' | 'holy';
export type TraitId = OriginId | ElementId;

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

/** World coordinate mapping for board cells */
export function boardToWorld(col: number, row: number): { x: number; z: number } {
  return {
    x: (col - (BOARD_COLS - 1) / 2) * TILE_SIZE,
    z: (row - (BOARD_ROWS - 1) / 2) * TILE_SIZE,
  };
}

export function worldToBoard(x: number, z: number): { col: number; row: number } | null {
  const col = Math.floor(x / TILE_SIZE + BOARD_COLS / 2);
  const row = Math.floor(z / TILE_SIZE + BOARD_ROWS / 2);
  if (col < 0 || col >= BOARD_COLS || row < 0 || row >= BOARD_ROWS) return null;
  return { col, row };
}

/** Bench coordinate mapping: 2 columns x 4 rows per side */
export function benchToWorld(side: 0 | 1, index: number): { x: number; z: number } {
  const bCol = index % 2;
  const bRow = Math.floor(index / 2);
  const baseSideX = side === 0 ? -9.1 : 7.5;
  const x = baseSideX + bCol * TILE_SIZE;
  const z = (bRow - 1.5) * TILE_SIZE + 0.9;
  return { x, z };
}

export function worldToBench(x: number, z: number, side: 0 | 1): number | null {
  const baseSideX = side === 0 ? -9.1 : 7.5;
  const bCol = Math.floor((x - baseSideX + TILE_SIZE / 2) / TILE_SIZE);
  const bRow = Math.floor((z - 0.9) / TILE_SIZE + 2);
  if (bCol < 0 || bCol >= 2 || bRow < 0 || bRow >= 4) return null;
  const idx = bRow * 2 + bCol;
  return idx >= 0 && idx < BENCH_SIZE ? idx : null;
}

export const TIER_COLORS: Record<number, string> = {
  1: '#94a3b8',
  2: '#22c55e',
  3: '#38bdf8',
  4: '#c084fc',
  5: '#f59e0b',
};

export const ELEMENT_COLORS: Record<ElementId, string> = {
  fire: '#f97316',
  ice: '#38bdf8',
  lightning: '#eab308',
  poison: '#22c55e',
  shadow: '#a855f7',
  holy: '#fde047',
};
