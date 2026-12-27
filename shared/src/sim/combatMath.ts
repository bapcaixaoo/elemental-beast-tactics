import {
  getElementCounterMultiplier,
  type ElementId,
  type OriginId,
  type TraitId,
} from '../constants.js';
import { BEAST_DEFS } from '../defs/beasts.js';
import { ALL_ELEMENTS, ALL_ORIGINS, getTraitTier } from '../defs/traits.js';
import type { OwnedUnit } from '../protocol.js';

export interface ActiveTraitCount {
  id: TraitId;
  kind: 'origin' | 'element';
  count: number;
  tier: 0 | 1 | 2 | 3;
}

/** Counts unique beast species on board for trait breakpoints + optional emblem bonus(es) */
export function countBoardTraits(
  board: OwnedUnit[],
  emblemTrait: TraitId | ReadonlyArray<TraitId | null | undefined> | null = null
): ActiveTraitCount[] {
  const uniqueIds = new Set<string>();
  const counts = new Map<TraitId, number>();

  for (const unit of board) {
    if (uniqueIds.has(unit.defId)) continue;
    uniqueIds.add(unit.defId);
    const def = BEAST_DEFS[unit.defId];
    if (!def) continue;
    counts.set(def.origin, (counts.get(def.origin) ?? 0) + 1);
    counts.set(def.element, (counts.get(def.element) ?? 0) + 1);
  }

  if (Array.isArray(emblemTrait)) {
    for (const em of emblemTrait) {
      if (em) counts.set(em, (counts.get(em) ?? 0) + 1);
    }
  } else if (typeof emblemTrait === 'string') {
    counts.set(emblemTrait, (counts.get(emblemTrait) ?? 0) + 1);
  }

  const results: ActiveTraitCount[] = [];
  for (const id of ALL_ORIGINS) {
    const count = counts.get(id) ?? 0;
    if (count > 0) results.push({ id, kind: 'origin', count, tier: getTraitTier(count) });
  }
  for (const id of ALL_ELEMENTS) {
    const count = counts.get(id) ?? 0;
    if (count > 0) results.push({ id, kind: 'element', count, tier: getTraitTier(count) });
  }

  results.sort((a, b) => {
    if (b.tier !== a.tier) return b.tier - a.tier;
    if (b.count !== a.count) return b.count - a.count;
    return a.id.localeCompare(b.id);
  });
  return results;
}

export function getTraitMap(
  board: OwnedUnit[],
  emblemTrait: TraitId | ReadonlyArray<TraitId | null | undefined> | null = null
): Map<TraitId, { count: number; tier: 0 | 1 | 2 | 3 }> {
  const map = new Map<TraitId, { count: number; tier: 0 | 1 | 2 | 3 }>();
  for (const t of countBoardTraits(board, emblemTrait)) {
    map.set(t.id, { count: t.count, tier: t.tier });
  }
  return map;
}

/** Standard resistance mitigation formula: Resist / (100 + Resist) */
export function calcMitigation(resist: number, shredPct: number = 0, penPct: number = 0): number {
  const effective = Math.max(0, resist * (1 - Math.min(0.85, shredPct)) * (1 - Math.min(0.85, penPct)));
  return effective / (100 + effective);
}

export function computeDamage(params: {
  raw: number;
  kind: 'physical' | 'magic' | 'true';
  targetArmor: number;
  targetMr: number;
  armorShredPct?: number;
  mrShredPct?: number;
  penPct?: number;
  attackerElement?: ElementId;
  defenderElement?: ElementId;
  isCrit?: boolean;
  critMult?: number;
  dmgAmp?: number;
  dmgTakenMult?: number;
  targetHasGlacierPlate?: boolean;
  fromTamerSpell?: boolean;
}): { finalDamage: number; counterApplied: boolean } {
  let dmg = Math.max(0, params.raw);

  if (params.isCrit) {
    let cm = params.critMult ?? 1.5;
    if (params.targetHasGlacierPlate) {
      cm = 1 + (cm - 1) * 0.8;
    }
    dmg *= cm;
  }

  if (params.dmgAmp) dmg *= 1 + params.dmgAmp;
  if (params.dmgTakenMult !== undefined) dmg *= params.dmgTakenMult;

  let counterApplied = false;
  if (!params.fromTamerSpell && params.attackerElement && params.defenderElement) {
    const mult = getElementCounterMultiplier(params.attackerElement, params.defenderElement);
    if (mult > 1) {
      dmg *= mult;
      counterApplied = true;
    }
  }

  if (params.kind === 'physical') {
    const red = calcMitigation(params.targetArmor, params.armorShredPct ?? 0, params.penPct ?? 0);
    dmg *= 1 - red;
  } else if (params.kind === 'magic') {
    const red = calcMitigation(params.targetMr, params.mrShredPct ?? 0, params.penPct ?? 0);
    dmg *= 1 - red;
  }
  // true damage bypasses armor & mr

  return {
    finalDamage: Math.max(1, Math.round(dmg)),
    counterApplied,
  };
}

export function calcManaOnAttack(): number {
  return 9;
}

export function calcManaOnDamage(rawTaken: number, maxHp: number): number {
  const pct = Math.min(1, rawTaken / Math.max(1, maxHp));
  return Math.min(18, Math.max(1, Math.round(rawTaken * 0.04 + pct * 8)));
}

export function findMostFrequentTrait(board: OwnedUnit[]): OriginId | ElementId {
  const counts = countBoardTraits(board, null);
  return counts.length > 0 ? counts[0].id : 'dino';
}
