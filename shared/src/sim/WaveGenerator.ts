import { isBossLevel, type TraitId } from '../constants.js';
import { BEASTS_BY_COST, BEAST_DEFS, PVE_MONSTER_DEFS } from '../defs/beasts.js';
import { COMBINED_ITEM_IDS, SIGIL_IDS, type ItemId } from '../defs/items.js';
import { ALL_ELEMENTS, ALL_ORIGINS } from '../defs/traits.js';
import type { SeededRng } from './rng.js';

export interface EnemyWaveUnit {
  uid: string;
  defId: string;
  star: 1 | 2 | 3;
  col: number; // 0..7
  row: number; // 0..3 (upper enemy half)
  isBoss: boolean;
  hpMult: number;
  adMult: number;
  items: ItemId[];
}

export interface EnemyWaveSpec {
  level: number;
  playerCount: 1 | 2;
  isBoss: boolean;
  title: string;
  themeTraits: TraitId[];
  hpMult: number;
  adMult: number;
  units: EnemyWaveUnit[];
}

const BOSS_ROTATION: Array<{ defId: string; title: string }> = [
  { defId: 'pve_giga', title: 'Bạo Chúa Giganotosaurus' },
  { defId: 'pve_livyatan', title: 'Cự Kình Livyatan' },
  { defId: 'pve_woolly_rhino', title: 'Tê Giác Thái Cổ' },
  { defId: 'dino_trex', title: 'Hỏa Long T-Rex' },
  { defId: 'ocean_megalodon', title: 'Cự Sa Megalodon' },
  { defId: 'plains_mammoth', title: 'Băng Ma Mút Chúa' },
];

// Ordered enemy placement hexes (rows 0..3, centered outward)
const FRONT_HEXES: Array<[number, number]> = [
  [3, 3], [4, 3], [2, 3], [5, 3], [1, 3], [6, 3], [0, 3], [7, 3],
  [3, 2], [4, 2], [2, 2], [5, 2], [1, 2], [6, 2], [0, 2], [7, 2],
];
const BACK_HEXES: Array<[number, number]> = [
  [3, 0], [4, 0], [2, 0], [5, 0], [1, 0], [6, 0], [0, 0], [7, 0],
  [3, 1], [4, 1], [2, 1], [5, 1], [1, 1], [6, 1], [0, 1], [7, 1],
];

/**
 * Generates an endless enemy wave on the upper half (row 0..3) of the 8x8 Hex Grid.
 * Automatically scales count and HP for Solo (~60%) vs Co-op (100%).
 */
export function generateEnemyWave(
  level: number,
  playerCount: 1 | 2,
  rng: SeededRng
): EnemyWaveSpec {
  const safeLevel = Math.max(1, Math.floor(level));
  const isBoss = isBossLevel(safeLevel);
  const soloScale = playerCount === 1 ? 0.6 : 1.0;

  // Theme origin + element so enemies form cohesive synergies
  const origin = ALL_ORIGINS[(safeLevel + rng.int(0, 6)) % ALL_ORIGINS.length];
  const element = ALL_ELEMENTS[(safeLevel + rng.int(0, 5)) % ALL_ELEMENTS.length];

  // Smooth endless scaling curve tuned so casual teams reach Lv 12-16, optimized 3★+2-Slot reach Lv 25-35+
  let baseCount: number;
  if (safeLevel <= 2) baseCount = 3;
  else if (safeLevel <= 4) baseCount = 4;
  else if (safeLevel <= 7) baseCount = 5;
  else if (safeLevel <= 11) baseCount = 6;
  else if (safeLevel <= 15) baseCount = 7;
  else if (safeLevel <= 20) baseCount = 8;
  else if (safeLevel <= 25) baseCount = 9;
  else baseCount = Math.min(12, 9 + Math.floor((safeLevel - 24) / 3));

  const targetCount = Math.max(
    isBoss ? 2 : 2,
    Math.min(14, Math.round(baseCount * (playerCount === 1 ? 0.62 : 1.0)))
  );

  // Smooth endless curve: enemy power already grows via cost tier, count, star level, and items,
  // so hpMult/adMult scale gently Lv 1-15 (allowing strong 3★+2-Slot teams to shine!) before ramping Lv 16+
  let hpMult = (0.62 + safeLevel * 0.032) * (playerCount === 1 ? 0.88 : 1.0);
  let adMult = (0.60 + safeLevel * 0.028) * (playerCount === 1 ? 0.88 : 1.0);

  if (safeLevel > 5) {
    hpMult *= 1 + (safeLevel - 5) * 0.042;
    adMult *= 1 + (safeLevel - 5) * 0.032;
  }
  if (safeLevel > 15) {
    const mid = safeLevel - 15;
    hpMult *= Math.pow(1.055, mid);
    adMult *= Math.pow(1.045, mid);
  }
  if (safeLevel > 25) {
    const deep = safeLevel - 25;
    hpMult *= Math.pow(1.11, deep);
    adMult *= Math.pow(1.08, deep);
  }

  const used = new Set<string>();
  const units: EnemyWaveUnit[] = [];
  let seq = 1;

  const takeHex = (preferred: Array<[number, number]>): { col: number; row: number } => {
    for (const [c, r] of preferred) {
      const k = `${c},${r}`;
      if (!used.has(k)) {
        used.add(k);
        return { col: c, row: r };
      }
    }
    for (let r = 0; r <= 3; r++) {
      for (let c = 0; c < 8; c++) {
        const k = `${c},${r}`;
        if (!used.has(k)) {
          used.add(k);
          return { col: c, row: r };
        }
      }
    }
    return { col: 3, row: 1 };
  };

  let title = `Đợt Quái Level ${safeLevel}`;

  // Spawn Boss on every 5th Level (5, 10, 15, 20, ...)
  if (isBoss) {
    const rot = BOSS_ROTATION[(Math.floor(safeLevel / 5) - 1) % BOSS_ROTATION.length];
    title = `BOSS Lv.${safeLevel}: ${rot.title}`;
    const pos = takeHex([[3, 2], [4, 2], [3, 3]]);
    const bossStar: 1 | 2 | 3 = safeLevel >= 20 ? 3 : safeLevel >= 10 ? 2 : 1;
    const isPlayableBoss = Boolean(BEAST_DEFS[rot.defId]);
    const bossHpMult = hpMult * (isPlayableBoss ? 1.55 : 1.15) * (playerCount === 1 ? 0.85 : 1.15);
    const bossAdMult = adMult * 1.18 * (playerCount === 1 ? 0.9 : 1.05);
    const bossItems: ItemId[] = [];
    if (safeLevel >= 10) bossItems.push(rng.pick(COMBINED_ITEM_IDS));
    if (safeLevel >= 20) bossItems.push(rng.pick(COMBINED_ITEM_IDS));

    units.push({
      uid: `ew_${safeLevel}_boss`,
      defId: rot.defId,
      star: bossStar,
      col: pos.col,
      row: pos.row,
      isBoss: true,
      hpMult: +bossHpMult.toFixed(3),
      adMult: +bossAdMult.toFixed(3),
      items: bossItems,
    });
  }

  // Fill escort / regular squad
  const remainingSlots = Math.max(1, targetCount - units.length);
  const maxTier = safeLevel <= 2 ? 1 : safeLevel <= 5 ? 2 : safeLevel <= 9 ? 3 : safeLevel <= 13 ? 4 : 5;
  const minTier = safeLevel <= 6 ? 1 : safeLevel <= 12 ? 2 : safeLevel <= 20 ? 3 : 4;

  // Cohesive candidates preferring wave theme
  const allCandidates = (tier: number) => BEASTS_BY_COST[tier] ?? BEASTS_BY_COST[1];

  for (let i = 0; i < remainingSlots; i++) {
    let defId: string;
    let isRanged = false;

    // Mix occasional classic PvE monsters in non-boss waves for visual variety
    if (!isBoss && safeLevel <= 8 && i === remainingSlots - 1 && rng.next() < 0.35) {
      const mId = safeLevel <= 4 ? (rng.next() < 0.5 ? 'pve_yak' : 'pve_barracuda') : 'pve_cavebear';
      defId = mId;
      isRanged = (PVE_MONSTER_DEFS[mId]?.range ?? 1) >= 2;
    } else {
      const tier = rng.int(minTier, maxTier);
      const pool = allCandidates(tier);
      const themed = pool.filter((b) => b.origin === origin || b.element === element);
      const pick = themed.length > 0 && rng.next() < 0.65 ? rng.pick(themed) : rng.pick(pool);
      defId = pick.id;
      isRanged = pick.range >= 2;
    }

    // Star level progression
    let star: 1 | 2 | 3 = 1;
    if (safeLevel >= 24 && i < Math.ceil(remainingSlots * 0.45)) star = 3;
    else if (safeLevel >= 19 && rng.next() < 0.22) star = 3;
    else if (safeLevel >= 13 && i < Math.ceil(remainingSlots * 0.65)) star = 2;
    else if (safeLevel >= 8 && rng.next() < 0.35) star = 2;

    // Enemy items on higher waves
    const items: ItemId[] = [];
    if (safeLevel >= 14 && i === 0) items.push(rng.pick(COMBINED_ITEM_IDS));
    else if (safeLevel >= 8 && i === 0 && rng.next() < 0.5) items.push(rng.pick(SIGIL_IDS));
    if (safeLevel >= 24 && i <= 1) items.push(rng.pick(COMBINED_ITEM_IDS));

    const pos = takeHex(isRanged ? BACK_HEXES : FRONT_HEXES);
    units.push({
      uid: `ew_${safeLevel}_${seq++}`,
      defId,
      star,
      col: pos.col,
      row: pos.row,
      isBoss: false,
      hpMult: +hpMult.toFixed(3),
      adMult: +adMult.toFixed(3),
      items,
    });
  }

  // Silence unused variable warning while keeping intent clear
  void soloScale;

  return {
    level: safeLevel,
    playerCount,
    isBoss,
    title,
    themeTraits: [origin, element],
    hpMult: +hpMult.toFixed(3),
    adMult: +adMult.toFixed(3),
    units,
  };
}
