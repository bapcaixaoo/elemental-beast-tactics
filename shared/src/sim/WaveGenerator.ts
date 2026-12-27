import {
  ENEMY_MAX_SLOTS_COOP,
  ENEMY_MAX_SLOTS_SOLO,
  FINAL_BOSS_LEVEL,
  isBossLevel,
  type TraitId,
} from '../constants.js';
import { BEASTS_BY_COST, BEAST_DEFS, BEAST_LIST, MYTHIC_MONSTER_IDS, PVE_MONSTER_DEFS } from '../defs/beasts.js';
import { COMBINED_ITEM_IDS, SIGIL_IDS, type ItemId } from '../defs/items.js';
import { ALL_ELEMENTS, ALL_ORIGINS } from '../defs/traits.js';
import type { SeededRng } from './rng.js';

export interface EnemyWaveUnit {
  uid: string;
  defId: string;
  star: 1 | 2 | 3;
  col: number; // 0..9
  row: number; // 0..4 (upper enemy half)
  isBoss: boolean;
  hpMult: number;
  adMult: number;
  items: ItemId[];
}

export interface EnemyWaveSpec {
  level: number;
  playerCount: 1 | 2;
  isBoss: boolean;
  isFinalBoss: boolean;
  title: string;
  themeTraits: TraitId[];
  hpMult: number;
  adMult: number;
  units: EnemyWaveUnit[];
}

const BOSS_ROTATION: Array<{ defId: string; title: string }> = [
  { defId: 'pve_giga', title: 'Bạo Chúa Giganotosaurus' },
  { defId: 'apex_livyatan', title: 'Thái Cổ Cự Kình Livyatan' },
  { defId: 'apex_woolly_rhino', title: 'Thánh Giáp Tê Giác Thái Cổ' },
  { defId: 'dino_trex', title: 'Hỏa Long T-Rex' },
  { defId: 'ocean_megalodon', title: 'Cự Sa Megalodon' },
  { defId: 'plains_mammoth', title: 'Băng Ma Mút Chúa' },
];

const ENDLESS_MYTHIC_BOSSES: Array<{ defId: string; title: string }> = [
  { defId: 'monster_stone_golem', title: 'Thần Quái Cự Thạch Golem' },
  { defId: 'monster_werewolf', title: 'Lang Vương Huyết Nguyệt' },
  { defId: 'monster_insectoid', title: 'Trùng Đế Ngoại Tinh' },
];

// Ordered enemy placement hexes across upper half (row 0..4, col 0..9, 50 hexes), centered outward
const COL_ORDER = [4, 5, 3, 6, 2, 7, 1, 8, 0, 9] as const;

const FRONT_HEXES: Array<[number, number]> = [
  ...COL_ORDER.map((c): [number, number] => [c, 4]),
  ...COL_ORDER.map((c): [number, number] => [c, 3]),
  ...COL_ORDER.map((c): [number, number] => [c, 2]),
];

const BACK_HEXES: Array<[number, number]> = [
  ...COL_ORDER.map((c): [number, number] => [c, 0]),
  ...COL_ORDER.map((c): [number, number] => [c, 1]),
  ...COL_ORDER.map((c): [number, number] => [c, 2]),
];

export function getEnemySlotCost(defId: string): number {
  return BEAST_DEFS[defId]?.slotCost ?? PVE_MONSTER_DEFS[defId]?.slotCost ?? 1;
}

export function calcWaveTotalSlots(units: ReadonlyArray<{ defId: string }>): number {
  let total = 0;
  for (const u of units) {
    total += getEnemySlotCost(u.defId);
  }
  return total;
}

/**
 * Generates an enemy wave on the upper half (row 0..4, col 0..9) of the 10x10 Hex Grid.
 * Hard invariants:
 * - Total enemy slotCost <= 24 (Co-op) / <= 14 (Solo) at EVERY level (1..100+).
 * - At most 1 unit at 3★ per unique beastId in any wave.
 * - Level 25 is the hand-crafted Super-Hard Final Boss ("Đại Chiến Thần Thú Tối Thượng").
 */
export function generateEnemyWave(
  level: number,
  playerCount: 1 | 2,
  rng: SeededRng
): EnemyWaveSpec {
  const safeLevel = Math.max(1, Math.floor(level));
  const isFinalBoss = safeLevel === FINAL_BOSS_LEVEL;
  const isBoss = isBossLevel(safeLevel);
  const maxEnemySlots = playerCount === 2 ? ENEMY_MAX_SLOTS_COOP : ENEMY_MAX_SLOTS_SOLO;

  const usedHex = new Set<string>();
  const usedStar3Ids = new Set<string>();
  const units: EnemyWaveUnit[] = [];
  let usedSlots = 0;
  let seq = 1;

  const takeHex = (preferred: Array<[number, number]>): { col: number; row: number } => {
    for (const [c, r] of preferred) {
      const k = `${c},${r}`;
      if (!usedHex.has(k)) {
        usedHex.add(k);
        return { col: c, row: r };
      }
    }
    for (let r = 0; r <= 4; r++) {
      for (const c of COL_ORDER) {
        const k = `${c},${r}`;
        if (!usedHex.has(k)) {
          usedHex.add(k);
          return { col: c, row: r };
        }
      }
    }
    return { col: 4, row: 2 };
  };

  const tryPushUnit = (
    defId: string,
    desiredStar: 1 | 2 | 3,
    preferredHexes: Array<[number, number]>,
    isBossUnit: boolean,
    uHpMult: number,
    uAdMult: number,
    items: ItemId[],
    uidOverride?: string
  ): boolean => {
    const sc = getEnemySlotCost(defId);
    if (usedSlots + sc > maxEnemySlots) return false;
    let star = desiredStar;
    if (star === 3) {
      if (usedStar3Ids.has(defId)) {
        star = 2;
      } else {
        usedStar3Ids.add(defId);
      }
    }
    const pos = takeHex(preferredHexes);
    units.push({
      uid: uidOverride ?? `ew_${safeLevel}_${seq++}`,
      defId,
      star,
      col: pos.col,
      row: pos.row,
      isBoss: isBossUnit,
      hpMult: +uHpMult.toFixed(3),
      adMult: +uAdMult.toFixed(3),
      items,
    });
    usedSlots += sc;
    return true;
  };

  // ============ LEVEL 25: VÒNG CUỐI SIÊU KHÓ — ĐẠI CHIẾN THẦN THÚ TỐI THƯỢNG ============
  if (isFinalBoss) {
    const title = 'VÒNG CUỐI Lv.25: ĐẠI CHIẾN THẦN THÚ TỐI THƯỢNG';

    if (playerCount === 2) {
      // 1) Siêu Raid Boss 3★ bậc 7G (2 Slot, đủ 3 Trang Bị Hoàn Chỉnh)
      tryPushUnit(
        'apex_giganoto',
        3,
        [[4, 2], [5, 2], [4, 3]],
        true,
        1.20,
        0.82,
        ['item_inferno_greatsword', 'item_eternal_glacier_armor', 'item_tyrant_bloodblade'],
        `ew_${safeLevel}_boss`
      );

      // 2) 2 Cận Vệ Tối Thượng 7G (2★, 1 Slot mỗi con, 2 Trang Bị Hoàn Chỉnh)
      tryPushUnit(
        'apex_livyatan',
        2,
        BACK_HEXES,
        false,
        0.82,
        0.74,
        ['item_soulbane_orb', 'item_tempest_scepter']
      );
      tryPushUnit(
        'apex_woolly_rhino',
        2,
        FRONT_HEXES,
        false,
        0.82,
        0.74,
        ['item_celestial_sanctuary_shield', 'item_sunfire_aegis']
      );

      // 3) 3 Tướng Tinh Nhuệ 3★ KHÁC LOÀI HOÀN TOÀN (1 Slot mỗi con, 1 Trang Bị Hoàn Chỉnh)
      const elites3Star: Array<{ id: string; item: ItemId; ranged?: boolean }> = [
        { id: 'dino_trex', item: 'item_frostfire_blades' },
        { id: 'plains_mammoth', item: 'item_holy_glacier_plate' },
        { id: 'jungle_saber', item: 'item_shadowvolt_daggers' },
      ];
      for (const el of elites3Star) {
        tryPushUnit(
          el.id,
          3,
          el.ranged ? BACK_HEXES : FRONT_HEXES,
          false,
          0.78,
          0.70,
          [el.item]
        );
      }

      // 4) 1 Đại Tướng Thần Quái 9G (2★, 1 Slot) + 20 Cận Vệ 2★/1★ Đồng Bộ Tộc/Hệ -> tổng ĐÚNG 28 slot!
      const lv25MythicId = rng.pick([...MYTHIC_MONSTER_IDS]);
      const lv25MythicRanged = (BEAST_DEFS[lv25MythicId]?.range ?? 1) >= 2;
      tryPushUnit(
        lv25MythicId,
        2,
        lv25MythicRanged ? BACK_HEXES : FRONT_HEXES,
        false,
        0.76,
        0.66,
        [lv25MythicId === 'monster_stone_golem' ? 'item_holy_glacier_plate' : lv25MythicId === 'monster_werewolf' ? 'item_abyssal_reaper_scythe' : 'item_emerald_overlord_staff']
      );

      const escorts2Star: Array<{ id: string; star: 1 | 2; ranged?: boolean; items?: ItemId[] }> = [
        { id: 'sky_phoenix', star: 2, ranged: true, items: ['item_magma_venom_staff'] },
        { id: 'ocean_megalodon', star: 2 },
        { id: 'dino_spino', star: 2 },
        { id: 'dino_trike', star: 2 },
        { id: 'dino_ptera', star: 2, ranged: true },
        { id: 'dino_dilo', star: 2, ranged: true },
        { id: 'ocean_orca', star: 2 },
        { id: 'ocean_plesio', star: 2, ranged: true },
        { id: 'ocean_turtle', star: 2 },
        { id: 'plains_hippo', star: 2 },
        { id: 'plains_deer', star: 2, ranged: true },
        { id: 'plains_rhino', star: 2 },
        { id: 'plains_goat', star: 2 },
        { id: 'jungle_ape', star: 2 },
        { id: 'jungle_bear', star: 2 },
        { id: 'sky_condor', star: 2, ranged: true },
        { id: 'bfly_atlas', star: 2, ranged: true },
        { id: 'bfly_morpho', star: 2, ranged: true },
        { id: 'dino_raptor', star: 1 },
        { id: 'ocean_piranha', star: 1 },
      ];
      for (const esc of escorts2Star) {
        if (usedSlots >= maxEnemySlots) break;
        tryPushUnit(
          esc.id,
          esc.star,
          esc.ranged ? BACK_HEXES : FRONT_HEXES,
          false,
          0.76,
          0.68,
          esc.items ?? []
        );
      }
    } else {
      // Solo Level 25 Final Boss (strictly <= 14 slots)
      tryPushUnit(
        'apex_giganoto',
        3,
        [[4, 2], [5, 2], [4, 3]],
        true,
        0.9,
        0.82,
        ['item_inferno_greatsword', 'item_eternal_glacier_armor', 'item_tyrant_bloodblade'],
        `ew_${safeLevel}_boss`
      );
      tryPushUnit(
        'apex_livyatan',
        2,
        BACK_HEXES,
        false,
        0.76,
        0.75,
        ['item_soulbane_orb', 'item_tempest_scepter']
      );
      tryPushUnit('dino_trex', 3, FRONT_HEXES, false, 0.72, 0.73, ['item_frostfire_blades']);
      tryPushUnit('plains_mammoth', 3, FRONT_HEXES, false, 0.72, 0.73, ['item_holy_glacier_plate']);

      const soloMythicId = rng.pick([...MYTHIC_MONSTER_IDS]);
      tryPushUnit(
        soloMythicId,
        1,
        (BEAST_DEFS[soloMythicId]?.range ?? 1) >= 2 ? BACK_HEXES : FRONT_HEXES,
        false,
        0.68,
        0.68,
        []
      );

      const soloEscorts: Array<{ id: string; ranged?: boolean }> = [
        { id: 'dino_spino' },
        { id: 'dino_trike' },
        { id: 'dino_ptera', ranged: true },
        { id: 'ocean_orca' },
        { id: 'ocean_plesio', ranged: true },
        { id: 'plains_hippo' },
        { id: 'plains_deer', ranged: true },
        { id: 'sky_phoenix', ranged: true },
        { id: 'jungle_saber' },
        { id: 'bfly_atlas', ranged: true },
      ];
      for (const esc of soloEscorts) {
        if (usedSlots >= maxEnemySlots) break;
        tryPushUnit(esc.id, 2, esc.ranged ? BACK_HEXES : FRONT_HEXES, false, 0.7, 0.7, []);
      }
    }

    return {
      level: safeLevel,
      playerCount,
      isBoss: true,
      isFinalBoss: true,
      title,
      themeTraits: ['dino', 'fire'],
      hpMult: 1.0,
      adMult: 1.0,
      units,
    };
  }

  // ============ REGULAR, BOSS (5/10/15/20) & ENDLESS (26+) WAVES ============
  const origin = ALL_ORIGINS[(safeLevel + rng.int(0, 6)) % ALL_ORIGINS.length];
  const element = ALL_ELEMENTS[(safeLevel + rng.int(0, 5)) % ALL_ELEMENTS.length];

  // Smooth enemy slot progression scaling cleanly up to 28 (Co-op) / 16 (Solo)
  let baseSlots: number;
  if (safeLevel <= 2) baseSlots = 3;
  else if (safeLevel <= 4) baseSlots = 5;
  else if (safeLevel <= 6) baseSlots = 7;
  else if (safeLevel <= 9) baseSlots = 9;
  else if (safeLevel <= 12) baseSlots = 12;
  else if (safeLevel <= 15) baseSlots = 15;
  else if (safeLevel <= 18) baseSlots = 19;
  else if (safeLevel <= 21) baseSlots = 22;
  else if (safeLevel <= 24) baseSlots = 25;
  else baseSlots = 28;

  const targetSlots = Math.max(
    isBoss ? 3 : 2,
    Math.min(maxEnemySlots, Math.round(baseSlots * (playerCount === 1 ? 0.58 : 1.0)))
  );

  // Smooth power curve tuned for 10x10 & Lv 12 progression
  let hpMult = 0.64 + safeLevel * 0.024;
  let adMult = 0.62 + safeLevel * 0.022;

  if (safeLevel > 5) {
    hpMult *= 1 + (safeLevel - 5) * 0.026;
    adMult *= 1 + (safeLevel - 5) * 0.022;
  }
  if (safeLevel > 15) {
    const mid = Math.min(10, safeLevel - 15);
    hpMult *= Math.pow(1.028, mid);
    adMult *= Math.pow(1.024, mid);
  }
  if (safeLevel > 25) {
    const deep = safeLevel - 25;
    hpMult *= Math.pow(1.09, deep);
    adMult *= Math.pow(1.07, deep);
  }

  let title = safeLevel > FINAL_BOSS_LEVEL ? `Vô Tận Level ${safeLevel}` : `Đợt Quái Level ${safeLevel}`;

  // Spawn Boss on every 5th Level (5, 10, 15, 20, 30, 35, ...)
  if (isBoss) {
    const rot =
      safeLevel > FINAL_BOSS_LEVEL
        ? ENDLESS_MYTHIC_BOSSES[Math.floor((safeLevel - 26) / 5) % ENDLESS_MYTHIC_BOSSES.length]
        : BOSS_ROTATION[(Math.floor(safeLevel / 5) - 1) % BOSS_ROTATION.length];
    const bossDefId = safeLevel >= 30 && safeLevel % 10 === 0 ? 'apex_giganoto' : rot.defId;
    title =
      safeLevel > FINAL_BOSS_LEVEL
        ? `SIÊU BOSS VÔ TẬN Lv.${safeLevel}: ${BEAST_DEFS[bossDefId]?.name ?? rot.title}`
        : `BOSS Lv.${safeLevel}: ${rot.title}`;

    const bossStar: 1 | 2 | 3 = safeLevel >= 20 ? 3 : safeLevel >= 10 ? 2 : 1;
    const isPlayableBoss = Boolean(BEAST_DEFS[bossDefId]);
    const bossHpMult = hpMult * (isPlayableBoss ? 1.4 : 1.15) * (playerCount === 1 ? 0.85 : 1.08);
    const bossAdMult = adMult * 1.12 * (playerCount === 1 ? 0.9 : 1.02);
    const bossItems: ItemId[] = [];
    if (safeLevel >= 10) bossItems.push(rng.pick(COMBINED_ITEM_IDS));
    if (safeLevel >= 20) bossItems.push(rng.pick(COMBINED_ITEM_IDS));
    if (safeLevel >= 30) bossItems.push(rng.pick(COMBINED_ITEM_IDS));

    tryPushUnit(
      bossDefId,
      bossStar,
      [[4, 2], [5, 2], [4, 3], [5, 3]],
      true,
      bossHpMult,
      bossAdMult,
      bossItems,
      `ew_${safeLevel}_boss`
    );
  } else if (safeLevel > FINAL_BOSS_LEVEL && usedSlots < targetSlots) {
    // Endless 26+: 1 Mythic Monster 9G lieutenant joins as elite vanguard (strictly <= 24/14 slots!)
    const ltId = rng.pick([...MYTHIC_MONSTER_IDS]);
    const ltRanged = (BEAST_DEFS[ltId]?.range ?? 1) >= 2;
    tryPushUnit(
      ltId,
      2,
      ltRanged ? BACK_HEXES : FRONT_HEXES,
      false,
      hpMult * 0.85,
      adMult * 0.85,
      [rng.pick(COMBINED_ITEM_IDS)]
    );
  }

  // Allowed cost tiers for escorts (7G only appears from Lv 22+ / Endless)
  const allowedTiers: number[] =
    safeLevel <= 2
      ? [1]
      : safeLevel <= 5
        ? [1, 2]
        : safeLevel <= 9
          ? [1, 2, 3]
          : safeLevel <= 13
            ? [2, 3, 4]
            : safeLevel <= 19
              ? [2, 3, 4, 5]
              : safeLevel <= 24
                ? [3, 4, 5]
                : [3, 4, 5, 7];

  const pickBeast = (preferStar3Unique: boolean, remainingSlotBudget: number) => {
    const tier = rng.pick(allowedTiers);
    const tierList = (BEASTS_BY_COST[tier] ?? BEASTS_BY_COST[1]).filter(
      (b) => b.slotCost <= remainingSlotBudget && (!preferStar3Unique || !usedStar3Ids.has(b.id))
    );
    if (tierList.length > 0) {
      const themed = tierList.filter((b) => b.origin === origin || b.element === element);
      return themed.length > 0 && rng.next() < 0.65 ? rng.pick(themed) : rng.pick(tierList);
    }
    // Expand across all beasts fitting budget & uniqueness
    const fallback = BEAST_LIST.filter(
      (b) => b.slotCost <= remainingSlotBudget && (!preferStar3Unique || !usedStar3Ids.has(b.id))
    );
    if (fallback.length > 0) {
      const themed = fallback.filter((b) => b.origin === origin || b.element === element);
      return themed.length > 0 && rng.next() < 0.55 ? rng.pick(themed) : rng.pick(fallback);
    }
    return BEASTS_BY_COST[1][0];
  };

  let guard = 0;
  let escortIndex = 0;
  while (usedSlots < targetSlots && guard++ < 48) {
    const budget = targetSlots - usedSlots;
    let defId: string;
    let isRanged = false;

    // Determine star progression first so 3★ uniqueness guides species selection
    let star: 1 | 2 | 3 = 1;
    if (safeLevel >= 26 && escortIndex < Math.min(8, Math.ceil(targetSlots * 0.42))) star = 3;
    else if (safeLevel >= 21 && escortIndex < Math.ceil(targetSlots * 0.25)) star = 3;
    else if (safeLevel >= 17 && rng.next() < 0.16) star = 3;
    else if (safeLevel >= 12 && escortIndex < Math.ceil(targetSlots * 0.58)) star = 2;
    else if (safeLevel >= 7 && rng.next() < 0.35) star = 2;

    if (!isBoss && safeLevel <= 7 && usedSlots === targetSlots - 1 && rng.next() < 0.35) {
      const mId = safeLevel <= 4 ? (rng.next() < 0.5 ? 'pve_yak' : 'pve_barracuda') : 'pve_cavebear';
      defId = mId;
      star = 1;
      isRanged = (PVE_MONSTER_DEFS[mId]?.range ?? 1) >= 2;
    } else {
      const pick = pickBeast(star === 3, budget);
      defId = pick.id;
      isRanged = pick.range >= 2;
    }

    const items: ItemId[] = [];
    if (safeLevel >= 26 && escortIndex < 4) items.push(rng.pick(COMBINED_ITEM_IDS));
    else if (safeLevel >= 15 && escortIndex === 0) items.push(rng.pick(COMBINED_ITEM_IDS));
    else if (safeLevel >= 8 && escortIndex === 0 && rng.next() < 0.5) items.push(rng.pick(SIGIL_IDS));

    const pushed = tryPushUnit(
      defId,
      star,
      isRanged ? BACK_HEXES : FRONT_HEXES,
      false,
      hpMult,
      adMult,
      items
    );
    if (!pushed) break;
    escortIndex++;
  }

  return {
    level: safeLevel,
    playerCount,
    isBoss,
    isFinalBoss: false,
    title,
    themeTraits: [origin, element],
    hpMult: +hpMult.toFixed(3),
    adMult: +adMult.toFixed(3),
    units,
  };
}
