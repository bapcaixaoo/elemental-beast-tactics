import {
  COMBAT_AS_PACE_MULT,
  COMBAT_HP_PACE_MULT,
  COMBAT_MAX_SEC,
  COMBAT_SKILL_PACE_MULT,
  OVERTIME_START_SEC,
  STAR3_MANA_DISCOUNT,
  STAR_SKILL_MULT,
  TICK_DT,
  type ElementalHexTile,
  type ElementId,
  type OriginId,
  type TraitId,
} from '../constants.js';
import type { ArenaModifierId } from '../defs/arenaModifiers.js';
import type { AugmentId } from '../defs/augments.js';
import { BEAST_DEFS, PVE_MONSTER_DEFS, SUMMON_DEFS } from '../defs/beasts.js';
import { ITEM_DEFS, type ItemId } from '../defs/items.js';
import {
  HEX_COLS,
  HEX_RADIUS,
  HEX_ROWS,
  PREP_YAW_ALLY,
  PREP_YAW_ENEMY,
  computeFacingYaw,
  findHexPathNextStep,
  findNearestFreeHex,
  getHexNeighbors,
  hexDistance,
  hexToWorld,
  isValidHex,
} from '../hexMath.js';
import {
  UNIT_FLAG,
  type CombatEndReason,
  type CombatEvent,
  type CombatFrameSnapshot,
  type DamageMeterEntry,
  type OwnedUnit,
  type Side,
  type UnitTuple,
} from '../protocol.js';
import type { EnemyWaveSpec } from './WaveGenerator.js';
import { calcManaOnAttack, calcManaOnDamage, computeDamage, getTraitMap } from './combatMath.js';
import { SeededRng } from './rng.js';

export interface AllyArmyInput {
  side: Side;
  units: OwnedUnit[];
  augments: AugmentId[];
  emblemTrait: TraitId | null;
  pactBonusRounds: number;
}

interface ShieldInstance {
  amount: number;
  remaining: number;
}

interface StatusState {
  stun: number;
  freeze: number;
  silence: number;
  blind: number;
  tauntTimer: number;
  tauntByUid: string | null;
  burnTimer: number;
  burnDpsPct: number;
  poisonTimer: number;
  poisonStacks: number;
  poisonDpsPerStack: number;
  chillTimer: number;
  chillPct: number;
  freezeStacks: number;
  shredTimer: number;
  shredPct: number;
  grievousTimer: number;
  grievousPct: number;
  weakenTimer: number;
  weakenPct: number;
  hasteTimer: number;
  hastePct: number;
  powerUpTimer: number;
  powerUpPct: number;
  polymorphTimer: number;
  untargetableTimer: number;
  lifestealBuffTimer: number;
  lifestealBuffPct: number;
  stoneReflectTimer: number;
  stoneReflectDmg: number;
  dodgeOnceUsed: boolean;
}

interface AcidZone {
  col: number;
  row: number;
  x: number;
  z: number;
  radiusHex: number;
  remaining: number;
  tickAccum: number;
  dmgPerTick: number;
  sourceUid: string;
  team: 0 | 1;
}

interface BossStomp {
  x: number;
  z: number;
  col: number;
  row: number;
  radiusHex: number;
  remaining: number;
  damage: number;
  sourceUid: string;
}

interface SimUnit {
  uid: string;
  team: 0 | 1; // 0 = Ally (P1 + P2), 1 = Enemy wave
  ownerSide: 0 | 1 | 2; // 0 = P1, 1 = P2, 2 = Enemy
  defId: string;
  star: 1 | 2 | 3;
  cost: number;
  slotCost: 1 | 2;
  origin: OriginId | null;
  element: ElementId;
  role: string;
  isSummon: boolean;
  isBoss: boolean;
  // Discrete Hex coordinates locked in occupancy[8][8]
  col: number;
  row: number;
  // Smooth world interpolation
  x: number;
  z: number;
  fromX: number;
  fromZ: number;
  toX: number;
  toZ: number;
  moveProgress: number; // 0..1 (1 = arrived at hex center)
  stepDuration: number; // sec to traverse 1 hex
  yaw: number;
  hp: number;
  maxHp: number;
  baseAd: number;
  ad: number;
  ap: number;
  armor: number;
  mr: number;
  rangeHex: number;
  baseAs: number;
  as: number;
  crit: number;
  lifesteal: number;
  dodge: number;
  mana: number;
  maxMana: number;
  bonusManaPerSec: number;
  dmgAmp: number;
  items: ItemId[];
  shields: ShieldInstance[];
  status: StatusState;
  attackCooldown: number;
  attackCount: number;
  hitsTaken: number;
  animState: 0 | 1 | 2 | 3 | 4 | 5;
  animTimer: number;
  alive: boolean;
  phoenixUsed: boolean;
  phoenixReviveTimer: number;
  cartoonReviveUsed: boolean;
  cartoonReviveTimer: number;
  holyUsed: boolean;
  bloodbladeShieldUsed: boolean;
  frostveilCcImmune: boolean;
  frostveilFreezeUsed: boolean;
  ragebladeStacks: number;
  hasGlacierPlate: boolean;
  hasSoulbane: boolean;
  hasSunfire: boolean;
  hasElderwood: boolean;
  hasMagmaVenom: boolean;
  hasTempest: boolean;
  hasShadowvolt: boolean;
  hasRevivalChalice: boolean;
  hasStaticBuckler: boolean;
  hasFrostfire: boolean;
  hasRageblade: boolean;
  hasYinYang: boolean;
  hasInfernoGreatsword: boolean;
  hasGlacierArmor: boolean;
  hasThunderTwinblades: boolean;
  hasEmeraldStaff: boolean;
  hasReaperScythe: boolean;
  hasSanctuaryShield: boolean;
  glacierArmorShieldUsed: boolean;
  sanctuaryTick: number;
  sunfireTick: number;
  elderwoodTick: number;
  bossStompTimer: number;
  meter: DamageMeterEntry;
  targetUid: string | null;
}

function emptyStatus(): StatusState {
  return {
    stun: 0,
    freeze: 0,
    silence: 0,
    blind: 0,
    tauntTimer: 0,
    tauntByUid: null,
    burnTimer: 0,
    burnDpsPct: 0,
    poisonTimer: 0,
    poisonStacks: 0,
    poisonDpsPerStack: 0,
    chillTimer: 0,
    chillPct: 0,
    freezeStacks: 0,
    shredTimer: 0,
    shredPct: 0,
    grievousTimer: 0,
    grievousPct: 0,
    weakenTimer: 0,
    weakenPct: 0,
    hasteTimer: 0,
    hastePct: 0,
    powerUpTimer: 0,
    powerUpPct: 0,
    polymorphTimer: 0,
    untargetableTimer: 0,
    lifestealBuffTimer: 0,
    lifestealBuffPct: 0,
    stoneReflectTimer: 0,
    stoneReflectDmg: 0,
    dodgeOnceUsed: false,
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export interface CombatResult {
  winnerSide: 0 | 1 | 'draw'; // 0 = Ally win, 1 = Enemy win
  endReason: CombatEndReason;
  durationSec: number;
  survivingAllies: number;
  survivingEnemies: number;
  bossAlive: boolean;
  bossSlain: boolean;
  damageMeter: DamageMeterEntry[];
}

export interface PendingSpawn {
  team: 0 | 1;
  ownerSide: 0 | 1 | 2;
  summonId: string;
  col: number;
  row: number;
  delay: number;
  statScale?: number;
}

export class CombatSimulator {
  private rng: SeededRng;
  public readonly level: number;
  public readonly isBossLevel: boolean;
  public readonly arenaModifier: ArenaModifierId;
  public readonly elementalHexes: ElementalHexTile[];
  public readonly overtimeStartSec: number;

  public t = 0;
  public tickCount = 0;
  public overtime = false;
  public finished = false;
  public result: CombatResult | null = null;

  /** Strict 10x10 occupancy lock: at every tick, each hex holds at most 1 alive unit */
  private occupancy: (SimUnit | null)[][] = Array.from({ length: HEX_ROWS }, () =>
    Array.from({ length: HEX_COLS }, () => null)
  );

  private allies: AllyArmyInput[];
  private teamTraitMap: Map<TraitId, { count: number; tier: 0 | 1 | 2 | 3 }>;
  private enemyTraitMap: Map<TraitId, { count: number; tier: 0 | 1 | 2 | 3 }>;
  private units: SimUnit[] = [];
  private bossStomps: BossStomp[] = [];
  private acidZones: AcidZone[] = [];
  private events: CombatEvent[] = [];
  public pendingSpawns: PendingSpawn[] = [];
  private uidSeq = 1;
  private dinoRoar4Done = false;
  private dinoRoar12Done = false;
  private oceanTick = 0;
  private poisonRegenTick = 0;
  private cartoonPumpTick = 0;

  constructor(
    allies: AllyArmyInput[],
    enemyWave: EnemyWaveSpec,
    options: {
      seed?: number;
      arenaModifier?: ArenaModifierId;
      elementalHexes?: ElementalHexTile[];
    } = {}
  ) {
    this.rng = new SeededRng(options.seed ?? 1337);
    this.level = enemyWave.level;
    this.isBossLevel = enemyWave.isBoss;
    this.arenaModifier = options.arenaModifier ?? 'mod_balanced';
    this.elementalHexes = options.elementalHexes ?? [];
    this.overtimeStartSec = this.arenaModifier === 'mod_blazing_arena' ? 32 : OVERTIME_START_SEC;

    this.allies = allies;

    // Combined Co-op team trait map (all ally units & emblems from P1 + P2 share synergies!)
    const combinedUnits: OwnedUnit[] = [];
    const allyEmblems: TraitId[] = [];
    for (const a of allies) {
      combinedUnits.push(...a.units);
      if (a.emblemTrait) allyEmblems.push(a.emblemTrait);
    }
    this.teamTraitMap = getTraitMap(combinedUnits, allyEmblems);

    const enemyAsOwned: OwnedUnit[] = enemyWave.units
      .filter((u) => BEAST_DEFS[u.defId])
      .map((u) => ({
        uid: u.uid,
        defId: u.defId,
        star: u.star,
        location: 'board',
        col: u.col,
        row: u.row,
        benchIndex: -1,
        items: u.items,
      }));
    this.enemyTraitMap = getTraitMap(enemyAsOwned, null);

    // Spawn all ally units on lower half (row 5..9, facing UP -Z => Math.PI)
    for (const a of allies) {
      for (const u of a.units) {
        this.spawnAllyUnit(u, a);
      }
    }

    // Spawn all enemy wave units on upper half (row 0..4, facing DOWN +Z => 0)
    for (const eu of enemyWave.units) {
      this.spawnEnemyUnit(eu);
    }

    // Apply combat-start trait summons & effects
    this.applyCombatStartTraits(0);
    if (enemyWave.level >= 8) {
      this.applyCombatStartTraits(1);
    }
  }

  public queuePendingSpawn(spawn: PendingSpawn): void {
    this.pendingSpawns.push(spawn);
  }

  public dispose(): void {
    this.finished = true;
    this.units.length = 0;
    this.bossStomps.length = 0;
    this.acidZones.length = 0;
    this.events.length = 0;
    this.pendingSpawns.length = 0;
    this.allies.length = 0;
    this.elementalHexes.length = 0;
    this.teamTraitMap.clear();
    this.enemyTraitMap.clear();
    for (let r = 0; r < this.occupancy.length; r++) {
      this.occupancy[r].fill(null);
    }
    this.result = null;
  }

  private hasTeamAug(id: AugmentId): boolean {
    return this.allies.some((a) => a.augments.includes(id));
  }

  private hasSideAug(side: Side, id: AugmentId): boolean {
    return this.allies.find((a) => a.side === side)?.augments.includes(id) ?? false;
  }

  private traitTier(team: 0 | 1, id: TraitId): 0 | 1 | 2 | 3 {
    return (team === 0 ? this.teamTraitMap : this.enemyTraitMap).get(id)?.tier ?? 0;
  }

  private isOccupied = (col: number, row: number): boolean => {
    if (!isValidHex(col, row)) return true;
    return this.occupancy[row][col] !== null;
  };

  private claimHex(u: SimUnit, col: number, row: number): boolean {
    if (!isValidHex(col, row)) return false;
    if (this.occupancy[row][col] !== null && this.occupancy[row][col] !== u) return false;
    if (isValidHex(u.col, u.row) && this.occupancy[u.row][u.col] === u) {
      this.occupancy[u.row][u.col] = null;
    }
    u.col = col;
    u.row = row;
    this.occupancy[row][col] = u;
    return true;
  }

  private releaseHex(u: SimUnit): void {
    if (isValidHex(u.col, u.row) && this.occupancy[u.row][u.col] === u) {
      this.occupancy[u.row][u.col] = null;
    }
  }

  /** Test helper verifying strict 1-unit-per-hex invariant across all alive units */
  public verifySingleUnitPerHex(): boolean {
    const seen = new Set<string>();
    for (const u of this.units) {
      if (!u.alive) continue;
      if (!isValidHex(u.col, u.row)) return false;
      const key = `${u.col},${u.row}`;
      if (seen.has(key)) return false;
      seen.add(key);
      if (this.occupancy[u.row][u.col] !== u) return false;
    }
    return true;
  }

  private spawnAllyUnit(owned: OwnedUnit, army: AllyArmyInput): void {
    const def = BEAST_DEFS[owned.defId];
    if (!def) return;
    const free = findNearestFreeHex({ col: owned.col, row: Math.max(5, Math.min(9, owned.row)) }, this.isOccupied);
    if (!free) return;

    const starIdx = owned.star - 1;
    let maxHp = def.hp[starIdx] * COMBAT_HP_PACE_MULT;
    let ad = def.ad[starIdx];
    let ap = 100;
    let armor = def.armor;
    let mr = def.mr;
    let as = def.as * COMBAT_AS_PACE_MULT;
    let crit = 0.15;
    let lifesteal = 0;
    let dodge = 0;
    let dmgAmp = army.pactBonusRounds > 0 ? 0.25 : 0;
    let startMana = def.startMana;
    let maxMana = owned.star === 3 ? Math.round(def.maxMana * STAR3_MANA_DISCOUNT) : def.maxMana;
    let bonusManaPerSec = 0;
    let rangeHex = def.range;

    // Shared team trait passives
    const jungleT = this.traitTier(0, 'jungle');
    if (jungleT === 1) { as *= 1.12; lifesteal += 0.06; }
    else if (jungleT === 2) { as *= 1.22; lifesteal += 0.12; }
    else if (jungleT === 3) { as *= 1.38; lifesteal += 0.2; }

    const bflyT = this.traitTier(0, 'butterfly');
    if (bflyT === 1) { dodge += 0.09; ap += 12; }
    else if (bflyT === 2) { dodge += 0.15; ap += 22; }
    else if (bflyT === 3) { dodge += 0.24; ap += 40; }

    const oceanT = this.traitTier(0, 'ocean');
    if (oceanT >= 2) ap += oceanT >= 3 ? 34 : 22;

    const skyT = this.traitTier(0, 'sky');
    if (def.range >= 2 && skyT > 0) rangeHex += skyT >= 3 ? 2 : 1;

    const plainsT = this.traitTier(0, 'plains');
    if (plainsT === 1) { armor += 15; mr += 15; }
    else if (plainsT === 2) { armor += 30; mr += 30; }
    else if (plainsT === 3) { armor += 50; mr += 50; }

    const fireT = this.traitTier(0, 'fire');
    if (fireT === 1) { ad *= 1.08; ap += 10; }
    else if (fireT >= 2) { ad *= 1.22; ap += 22; }

    const lightT = this.traitTier(0, 'lightning');
    if (lightT === 1) crit += 0.22;
    else if (lightT === 2) crit += 0.38;
    else if (lightT === 3) crit += 0.56;

    if (this.arenaModifier === 'mod_blazing_arena') as *= 1.1;

    // Augments
    if (this.hasSideAug(army.side, 'aug_s_sprout') && owned.star === 2) {
      maxHp += 180;
      ad += 16;
    }
    if (this.hasSideAug(army.side, 'aug_g_evolution') && def.hasEvolution && owned.star >= 2) {
      as *= 1.18;
      ap += 18;
    }
    if (this.hasSideAug(army.side, 'aug_g_colossus') && (def.slotCost === 2 || def.cost >= 5)) {
      maxHp *= 1.22;
      ad *= 1.18;
      maxMana = Math.round(maxMana * 0.85);
    }
    if (this.hasSideAug(army.side, 'aug_d_legend') && def.cost >= 4) {
      maxHp += 280;
      ap += 25;
      ad *= 1.2;
    }
    if (this.hasSideAug(army.side, 'aug_d_star_forge') && owned.star === 3) {
      dmgAmp += 0.2;
      as *= 1.2;
    }

    // Items
    let adPct = 0;
    const itemFlags = this.applyItems(owned.items, (s) => {
      if (s.ad) ad += s.ad;
      if (s.hp) maxHp += s.hp;
      if (s.as) as *= 1 + s.as;
      if (s.ap) ap += s.ap;
      if (s.crit) crit += s.crit;
      if (s.armor) armor += s.armor;
      if (s.mr) mr += s.mr;
      if (s.lifesteal) lifesteal += s.lifesteal;
      if (s.startMana) startMana += s.startMana;
      if (s.adPct) adPct += s.adPct;
      if (s.dmgAmp) dmgAmp += s.dmgAmp;
    });
    if (adPct > 0) ad *= 1 + adPct;

    const shields: ShieldInstance[] = [];
    if (plainsT > 0) {
      const pct = plainsT === 1 ? 0.18 : plainsT === 2 ? 0.3 : 0.46;
      shields.push({ amount: Math.round(maxHp * pct), remaining: 99 });
    }
    if (itemFlags.hasGlacierPlate) {
      shields.push({ amount: Math.round(maxHp * 0.18), remaining: 8 });
    }
    // Vanguard frontline: rows 5..6 on 10x10
    if (this.hasSideAug(army.side, 'aug_s_vanguard') && free.row <= 6) {
      armor += 25;
      mr += 25;
      shields.push({ amount: Math.round(maxHp * 0.12), remaining: 10 });
    }

    // Special Elemental Hex tile buffs!
    const eHex = this.elementalHexes.find((h) => h.col === free.col && h.row === free.row);
    if (eHex) {
      const boost = this.hasTeamAug('aug_s_hex_blessing') ? 1.25 : 1.0;
      if (eHex.kind === 'ember') {
        as *= 1 + 0.25 * boost;
        lifesteal += 0.1 * boost;
      } else if (eHex.kind === 'mana_well') {
        startMana += Math.round(30 * boost);
        bonusManaPerSec += 4 * boost;
      } else if (eHex.kind === 'bastion') {
        shields.push({ amount: Math.round(maxHp * 0.22 * boost), remaining: 16 });
        armor += Math.round(25 * boost);
        mr += Math.round(25 * boost);
      } else if (eHex.kind === 'fury_spire') {
        dmgAmp += 0.18 * boost;
        crit += 0.2 * boost;
      }
    }

    const wp = hexToWorld(free.col, free.row);
    const uid = `u_${army.side}_${owned.uid}`;
    const finalMaxHp = Math.round(maxHp);
    const finalAd = Math.round(ad);

    const unit: SimUnit = {
      uid,
      team: 0,
      ownerSide: army.side,
      defId: def.id,
      star: owned.star,
      cost: def.cost,
      slotCost: def.slotCost,
      origin: def.origin,
      element: def.element,
      role: def.role,
      isSummon: false,
      isBoss: false,
      col: free.col,
      row: free.row,
      x: wp.x,
      z: wp.z,
      fromX: wp.x,
      fromZ: wp.z,
      toX: wp.x,
      toZ: wp.z,
      moveProgress: 1,
      stepDuration: def.role === 'assassin' ? 0.46 : 0.64,
      yaw: PREP_YAW_ALLY,
      hp: finalMaxHp,
      maxHp: finalMaxHp,
      baseAd: finalAd,
      ad: finalAd,
      ap,
      armor,
      mr,
      rangeHex,
      baseAs: as,
      as,
      crit: Math.min(1, crit),
      lifesteal,
      dodge: Math.min(0.65, dodge),
      mana: Math.min(maxMana, startMana),
      maxMana,
      bonusManaPerSec,
      dmgAmp,
      items: [...owned.items],
      shields,
      status: {
        ...emptyStatus(),
        hasteTimer: owned.items.includes('item_seraph_wings') ? 5 : 0,
        hastePct: owned.items.includes('item_seraph_wings') ? 0.25 : 0,
      },
      attackCooldown: this.rng.next() * 0.2,
      attackCount: 0,
      hitsTaken: 0,
      animState: 0,
      animTimer: 0,
      alive: true,
      phoenixUsed: false,
      phoenixReviveTimer: 0,
      cartoonReviveUsed: false,
      cartoonReviveTimer: 0,
      holyUsed: false,
      bloodbladeShieldUsed: false,
      frostveilFreezeUsed: false,
      ragebladeStacks: 0,
      glacierArmorShieldUsed: false,
      sanctuaryTick: 4.0,
      sunfireTick: 1,
      elderwoodTick: 2,
      bossStompTimer: 99,
      meter: {
        uid,
        defId: def.id,
        star: owned.star,
        team: 0,
        ownerSide: army.side,
        physical: 0,
        magic: 0,
        trueDmg: 0,
        healing: 0,
        shielded: shields.reduce((s, sh) => s + sh.amount, 0),
        kills: 0,
        isSummon: false,
      },
      targetUid: null,
      ...itemFlags,
    };

    this.occupancy[free.row][free.col] = unit;
    this.units.push(unit);
  }

  private spawnEnemyUnit(eu: EnemyWaveSpec['units'][number]): void {
    const free = findNearestFreeHex({ col: eu.col, row: Math.max(0, Math.min(4, eu.row)) }, this.isOccupied);
    if (!free) return;

    const beastDef = BEAST_DEFS[eu.defId];
    const pveDef = PVE_MONSTER_DEFS[eu.defId];
    const starIdx = eu.star - 1;

    let maxHp = (beastDef ? beastDef.hp[starIdx] : (pveDef?.hp ?? 700) * (eu.star === 1 ? 1 : eu.star === 2 ? 1.8 : 3.0)) * COMBAT_HP_PACE_MULT;
    let ad = beastDef ? beastDef.ad[starIdx] : (pveDef?.ad ?? 50) * (eu.star === 1 ? 1 : eu.star === 2 ? 1.6 : 2.6);
    maxHp *= eu.hpMult;
    ad *= eu.adMult;
    let ap = 100;
    let armor = beastDef ? beastDef.armor : pveDef?.armor ?? 28;
    let mr = beastDef ? beastDef.mr : pveDef?.mr ?? 25;
    let as = (beastDef ? beastDef.as : pveDef?.as ?? 0.68) * COMBAT_AS_PACE_MULT;
    let crit = 0.12;
    let lifesteal = 0;
    let startMana = beastDef ? beastDef.startMana : 0;
    const maxMana = beastDef
      ? eu.star === 3
        ? Math.round(beastDef.maxMana * STAR3_MANA_DISCOUNT)
        : beastDef.maxMana
      : 100;

    const itemFlags = this.applyItems(eu.items, (s) => {
      if (s.ad) ad += s.ad;
      if (s.hp) maxHp += s.hp;
      if (s.as) as *= 1 + s.as;
      if (s.ap) ap += s.ap;
      if (s.crit) crit += s.crit;
      if (s.armor) armor += s.armor;
      if (s.mr) mr += s.mr;
      if (s.lifesteal) lifesteal += s.lifesteal;
      if (s.startMana) startMana += s.startMana;
    });

    const wp = hexToWorld(free.col, free.row);
    const finalMaxHp = Math.round(maxHp);
    const finalAd = Math.round(ad);

    const unit: SimUnit = {
      uid: eu.uid,
      team: 1,
      ownerSide: 2,
      defId: eu.defId,
      star: eu.star,
      cost: beastDef?.cost ?? (eu.isBoss ? 5 : 2),
      slotCost: beastDef?.slotCost ?? pveDef?.slotCost ?? 1,
      origin: beastDef?.origin ?? null,
      element: beastDef?.element ?? pveDef?.element ?? 'fire',
      role: beastDef?.role ?? (eu.isBoss ? 'fighter' : 'tank'),
      isSummon: false,
      isBoss: eu.isBoss,
      col: free.col,
      row: free.row,
      x: wp.x,
      z: wp.z,
      fromX: wp.x,
      fromZ: wp.z,
      toX: wp.x,
      toZ: wp.z,
      moveProgress: 1,
      stepDuration: eu.isBoss ? 0.76 : 0.66,
      yaw: PREP_YAW_ENEMY,
      hp: finalMaxHp,
      maxHp: finalMaxHp,
      baseAd: finalAd,
      ad: finalAd,
      ap,
      armor,
      mr,
      rangeHex: beastDef?.range ?? pveDef?.range ?? 1,
      baseAs: as,
      as,
      crit: Math.min(0.85, crit),
      lifesteal,
      dodge: 0,
      mana: Math.min(maxMana, startMana),
      maxMana,
      bonusManaPerSec: 0,
      dmgAmp: 0,
      items: [...eu.items],
      shields: [],
      status: emptyStatus(),
      attackCooldown: 0.25 + this.rng.next() * 0.25,
      attackCount: 0,
      hitsTaken: 0,
      animState: 0,
      animTimer: 0,
      alive: true,
      phoenixUsed: true,
      phoenixReviveTimer: 0,
      cartoonReviveUsed: true,
      cartoonReviveTimer: 0,
      holyUsed: false,
      bloodbladeShieldUsed: false,
      frostveilFreezeUsed: false,
      ragebladeStacks: 0,
      glacierArmorShieldUsed: false,
      sanctuaryTick: 4.0,
      sunfireTick: 1,
      elderwoodTick: 2,
      bossStompTimer: eu.isBoss ? 5.0 : 99,
      meter: {
        uid: eu.uid,
        defId: eu.defId,
        star: eu.star,
        team: 1,
        ownerSide: 2,
        physical: 0,
        magic: 0,
        trueDmg: 0,
        healing: 0,
        shielded: 0,
        kills: 0,
        isSummon: false,
      },
      targetUid: null,
      ...itemFlags,
    };

    this.occupancy[free.row][free.col] = unit;
    this.units.push(unit);
  }

  private applyItems(items: ItemId[], applyStat: (s: (typeof ITEM_DEFS)[ItemId]['stats']) => void) {
    let hasGlacierPlate = false;
    let hasSoulbane = false;
    let hasSunfire = false;
    let hasElderwood = false;
    let hasMagmaVenom = false;
    let hasTempest = false;
    let hasShadowvolt = false;
    let hasRevivalChalice = false;
    let hasStaticBuckler = false;
    let hasFrostfire = false;
    let hasRageblade = false;
    let hasYinYang = false;
    let hasInfernoGreatsword = false;
    let hasGlacierArmor = false;
    let hasThunderTwinblades = false;
    let hasEmeraldStaff = false;
    let hasReaperScythe = false;
    let hasSanctuaryShield = false;
    let frostveilCcImmune = false;

    for (const id of items) {
      const it = ITEM_DEFS[id];
      if (!it) continue;
      applyStat(it.stats);
      if (id === 'item_holy_glacier_plate') hasGlacierPlate = true;
      if (id === 'item_soulbane_orb') hasSoulbane = true;
      if (id === 'item_sunfire_aegis') hasSunfire = true;
      if (id === 'item_elderwood_heart') hasElderwood = true;
      if (id === 'item_magma_venom_staff') hasMagmaVenom = true;
      if (id === 'item_tempest_scepter') hasTempest = true;
      if (id === 'item_shadowvolt_daggers') hasShadowvolt = true;
      if (id === 'item_revival_chalice') hasRevivalChalice = true;
      if (id === 'item_static_buckler') hasStaticBuckler = true;
      if (id === 'item_frostfire_blades') hasFrostfire = true;
      if (id === 'item_storm_rageblade') hasRageblade = true;
      if (id === 'item_yinyang_crown') hasYinYang = true;
      if (id === 'item_inferno_greatsword') hasInfernoGreatsword = true;
      if (id === 'item_eternal_glacier_armor') hasGlacierArmor = true;
      if (id === 'item_thunderlord_twinblades') hasThunderTwinblades = true;
      if (id === 'item_emerald_overlord_staff') hasEmeraldStaff = true;
      if (id === 'item_abyssal_reaper_scythe') hasReaperScythe = true;
      if (id === 'item_celestial_sanctuary_shield') hasSanctuaryShield = true;
      if (id === 'item_frostveil_cloak') frostveilCcImmune = true;
    }

    return {
      hasGlacierPlate,
      hasSoulbane,
      hasSunfire,
      hasElderwood,
      hasMagmaVenom,
      hasTempest,
      hasShadowvolt,
      hasRevivalChalice,
      hasStaticBuckler,
      hasFrostfire,
      hasRageblade,
      hasYinYang,
      hasInfernoGreatsword,
      hasGlacierArmor,
      hasThunderTwinblades,
      hasEmeraldStaff,
      hasReaperScythe,
      hasSanctuaryShield,
      frostveilCcImmune,
    };
  }

  private spawnSummon(
    team: 0 | 1,
    ownerSide: 0 | 1 | 2,
    summonId: string,
    preferCol: number,
    preferRow: number,
    statScale = 1,
    copyFrom?: SimUnit
  ): SimUnit | null {
    const free = findNearestFreeHex({ col: preferCol, row: preferRow }, this.isOccupied);
    if (!free) return null;

    const def = SUMMON_DEFS[summonId];
    const augMultHp = team === 0 && this.hasTeamAug('aug_g_summoner') ? 1.35 : 1;
    const augMultAd = team === 0 && this.hasTeamAug('aug_g_summoner') ? 1.3 : 1;
    const maxHp = Math.round((copyFrom ? copyFrom.maxHp * statScale : def.hp * COMBAT_HP_PACE_MULT) * augMultHp);
    const ad = Math.round((copyFrom ? copyFrom.ad * statScale : def.ad) * augMultAd);
    const wp = hexToWorld(free.col, free.row);
    const uid = `sum_${team}_${this.uidSeq++}`;

    const u: SimUnit = {
      uid,
      team,
      ownerSide,
      defId: def.id,
      star: 1,
      cost: 1,
      slotCost: 1,
      origin: def.origin ?? null,
      element: def.element,
      role: 'fighter',
      isSummon: true,
      isBoss: false,
      col: free.col,
      row: free.row,
      x: wp.x,
      z: wp.z,
      fromX: wp.x,
      fromZ: wp.z,
      toX: wp.x,
      toZ: wp.z,
      moveProgress: 1,
      stepDuration: 0.58,
      yaw: team === 0 ? PREP_YAW_ALLY : PREP_YAW_ENEMY,
      hp: maxHp,
      maxHp,
      baseAd: ad,
      ad,
      ap: 100,
      armor: def.armor,
      mr: def.mr,
      rangeHex: def.range,
      baseAs: def.as * COMBAT_AS_PACE_MULT,
      as: def.as * COMBAT_AS_PACE_MULT,
      crit: 0.12,
      lifesteal: 0,
      dodge: 0,
      mana: 0,
      maxMana: 100,
      bonusManaPerSec: 0,
      dmgAmp: 0,
      items: [],
      shields: [],
      status: emptyStatus(),
      attackCooldown: 0.35,
      attackCount: 0,
      hitsTaken: 0,
      animState: 0,
      animTimer: 0,
      alive: true,
      phoenixUsed: true,
      phoenixReviveTimer: 0,
      cartoonReviveUsed: true,
      cartoonReviveTimer: 0,
      holyUsed: true,
      bloodbladeShieldUsed: true,
      frostveilCcImmune: false,
      frostveilFreezeUsed: true,
      ragebladeStacks: 0,
      hasGlacierPlate: false,
      hasSoulbane: false,
      hasSunfire: false,
      hasElderwood: false,
      hasMagmaVenom: false,
      hasTempest: false,
      hasShadowvolt: false,
      hasRevivalChalice: false,
      hasStaticBuckler: false,
      hasFrostfire: false,
      hasRageblade: false,
      hasYinYang: false,
      hasInfernoGreatsword: false,
      hasGlacierArmor: false,
      hasThunderTwinblades: false,
      hasEmeraldStaff: false,
      hasReaperScythe: false,
      hasSanctuaryShield: false,
      glacierArmorShieldUsed: true,
      sanctuaryTick: 99,
      sunfireTick: 99,
      elderwoodTick: 99,
      bossStompTimer: 99,
      meter: {
        uid,
        defId: def.id,
        star: 1,
        team,
        ownerSide,
        physical: 0,
        magic: 0,
        trueDmg: 0,
        healing: 0,
        shielded: 0,
        kills: 0,
        isSummon: true,
      },
      targetUid: null,
    };

    this.occupancy[free.row][free.col] = u;
    this.units.push(u);
    return u;
  }

  private applyCombatStartTraits(team: 0 | 1): void {
    const baseRow = team === 0 ? 6 : 3;
    const ownerSide: 0 | 1 | 2 = team === 0 ? 0 : 2;

    const oceanT = this.traitTier(team, 'ocean');
    if (oceanT >= 2) {
      const n = oceanT >= 3 ? 2 : 1;
      for (let i = 0; i < n; i++) {
        this.spawnSummon(team, ownerSide, 'summon_ray', i === 0 ? 2 : 7, baseRow);
      }
    }
    if (oceanT >= 3) {
      this.events.push({ type: 'trait_proc', team, traitId: 'ocean', label: 'SÓNG THẦN!', x: 0, z: 0 });
      for (const e of this.units) {
        if (e.team !== team && e.alive) {
          this.dealDamage(null, e, 180, 'magic', { element: 'ice' });
        }
      }
    }

    const jungleT = this.traitTier(team, 'jungle');
    if (jungleT >= 2) {
      const n = jungleT >= 3 ? 2 : 1;
      for (let i = 0; i < n; i++) {
        this.spawnSummon(team, ownerSide, 'summon_wolf', i === 0 ? 1 : 8, baseRow);
      }
    }

    const skyT = this.traitTier(team, 'sky');
    if (skyT >= 3) {
      this.spawnSummon(team, ownerSide, 'summon_eagle', 4, team === 0 ? 9 : 0);
    }

    const plainsT = this.traitTier(team, 'plains');
    if (plainsT >= 2) {
      const n = plainsT >= 3 ? 2 : 1;
      for (let i = 0; i < n; i++) {
        const sheep = this.spawnSummon(team, ownerSide, 'summon_sheep', i === 0 ? 4 : 5, team === 0 ? 5 : 4);
        if (sheep) {
          for (const e of this.units) {
            if (e.team !== team && e.alive && hexDistance(e, sheep) <= 2) {
              e.status.tauntTimer = 2.0;
              e.status.tauntByUid = sheep.uid;
            }
          }
        }
      }
    }

    const toonT = this.traitTier(team, 'cartoon');
    if (toonT > 0) {
      const strongToon = this.units
        .filter((u) => u.team === team && u.origin === 'cartoon' && !u.isSummon)
        .sort((a, b) => b.maxHp + b.ad * 10 - (a.maxHp + a.ad * 10))[0];
      const scale = toonT === 1 ? 0.52 : toonT === 2 ? 0.72 : 1.0;
      const n = toonT >= 3 ? 2 : 1;
      for (let i = 0; i < n; i++) {
        this.spawnSummon(team, ownerSide, 'summon_toon_spino', 4 + i, baseRow, scale, strongToon);
      }
    }

    // Assassins blink to a free hex behind enemy backline
    for (const u of this.units) {
      if (u.team === team && u.role === 'assassin' && !u.isSummon) {
        const destRow = team === 0 ? 0 : 9;
        const free = findNearestFreeHex({ col: u.col, row: destRow }, this.isOccupied);
        if (free) {
          this.claimHex(u, free.col, free.row);
          const wp = hexToWorld(free.col, free.row);
          u.x = wp.x; u.z = wp.z;
          u.fromX = wp.x; u.fromZ = wp.z;
          u.toX = wp.x; u.toZ = wp.z;
        }
      }
    }
  }

  private applyCc(target: SimUnit, kind: 'stun' | 'freeze' | 'silence' | 'blind', dur: number): void {
    if (target.frostveilCcImmune) {
      target.frostveilCcImmune = false;
      return;
    }
    if (kind === 'stun') target.status.stun = Math.max(target.status.stun, dur);
    else if (kind === 'freeze') target.status.freeze = Math.max(target.status.freeze, dur);
    else if (kind === 'silence') target.status.silence = Math.max(target.status.silence, dur);
    else if (kind === 'blind') target.status.blind = Math.max(target.status.blind, dur);
  }

  private healUnit(target: SimUnit, raw: number, source?: SimUnit): void {
    if (!target.alive) return;
    let amt = raw;
    if (target.hasElderwood) amt *= 1.15;
    if (target.status.grievousTimer > 0) amt *= 1 - target.status.grievousPct;
    if (this.overtime) amt *= 0.5;
    const finalHeal = Math.max(1, Math.round(amt));
    target.hp = Math.min(target.maxHp, target.hp + finalHeal);
    if (source) source.meter.healing += finalHeal;
    else target.meter.healing += finalHeal;
    if (finalHeal >= 25) {
      this.events.push({
        type: 'damage_pop',
        targetUid: target.uid,
        x: round2(target.x),
        z: round2(target.z),
        amount: finalHeal,
        kind: 'heal',
        crit: false,
        counter: false,
      });
    }
  }

  private dealDamage(
    attacker: SimUnit | null,
    target: SimUnit,
    raw: number,
    kind: 'physical' | 'magic' | 'true',
    opts: { element?: ElementId; isCrit?: boolean } = {}
  ): number {
    if (!target.alive) return 0;

    let dmg = raw;
    if (attacker) {
      if (attacker.status.powerUpTimer > 0) dmg *= 1 + attacker.status.powerUpPct;
      if (attacker.status.weakenTimer > 0) dmg *= 1 - attacker.status.weakenPct;
      if (attacker.status.polymorphTimer > 0) dmg *= 0.7;
    }

    const attackerTeam = attacker?.team;
    const shadowT = attackerTeam !== undefined ? this.traitTier(attackerTeam, 'shadow') : 0;
    let penPct = shadowT === 1 ? 0.22 : shadowT === 2 ? 0.38 : shadowT === 3 ? 0.54 : 0;
    if (attacker?.hasSoulbane && kind === 'magic') penPct = Math.min(0.8, penPct + 0.25);

    let dmgTakenMult = 1;
    const bflyDefT = this.traitTier(target.team, 'butterfly');
    if (bflyDefT >= 2 && attacker && attacker.rangeHex <= 1) {
      dmgTakenMult *= bflyDefT >= 3 ? 0.75 : 0.85;
    }
    if (target.hasYinYang && target.hp > target.maxHp * 0.5) dmgTakenMult *= 0.9;

    const { finalDamage, counterApplied } = computeDamage({
      raw: dmg,
      kind,
      targetArmor: target.armor,
      targetMr: target.mr,
      armorShredPct: target.status.shredTimer > 0 ? target.status.shredPct : 0,
      mrShredPct: target.status.shredTimer > 0 ? target.status.shredPct : 0,
      penPct,
      attackerElement: opts.element ?? attacker?.element,
      defenderElement: target.element,
      isCrit: opts.isCrit,
      dmgAmp: attacker?.dmgAmp,
      dmgTakenMult,
      targetHasGlacierPlate: target.hasGlacierPlate,
    });

    let remaining = finalDamage;
    for (let i = target.shields.length - 1; i >= 0 && remaining > 0; i--) {
      const sh = target.shields[i];
      if (sh.amount >= remaining) {
        sh.amount -= remaining;
        remaining = 0;
      } else {
        remaining -= sh.amount;
        target.shields.splice(i, 1);
      }
    }

    if (remaining > 0) {
      target.hp = Math.max(0, target.hp - remaining);
      target.mana = Math.min(target.maxMana, target.mana + calcManaOnDamage(remaining, target.maxHp));
    }

    if (attacker) {
      if (kind === 'physical') attacker.meter.physical += finalDamage;
      else if (kind === 'magic') attacker.meter.magic += finalDamage;
      else attacker.meter.trueDmg += finalDamage;

      if (attacker.lifesteal > 0 || attacker.status.lifestealBuffTimer > 0) {
        const ls = attacker.lifesteal + (attacker.status.lifestealBuffTimer > 0 ? attacker.status.lifestealBuffPct : 0);
        this.healUnit(attacker, finalDamage * ls, attacker);
      }
    }

    if (finalDamage >= 16) {
      this.events.push({
        type: 'damage_pop',
        targetUid: target.uid,
        x: round2(target.x + (this.rng.next() - 0.5) * 0.3),
        z: round2(target.z + (this.rng.next() - 0.5) * 0.25),
        amount: finalDamage,
        kind,
        crit: !!opts.isCrit,
        counter: counterApplied,
      });
    }

    // Holy threshold (< 50% HP)
    if (target.alive && !target.holyUsed && target.element === 'holy' && target.hp > 0 && target.hp <= target.maxHp * 0.5) {
      const ht = this.traitTier(target.team, 'holy');
      if (ht > 0) {
        target.holyUsed = true;
        const pct = ht === 1 ? 0.35 : ht === 2 ? 0.52 : 0.72;
        target.shields.push({ amount: Math.round(target.maxHp * pct), remaining: 6 });
        target.status.stun = 0; target.status.freeze = 0; target.status.silence = 0;
        target.status.powerUpTimer = 6;
        target.status.powerUpPct = ht === 1 ? 0.28 : ht === 2 ? 0.42 : 0.58;
      }
    }

    if (target.items.includes('item_tyrant_bloodblade') && !target.bloodbladeShieldUsed && target.hp > 0 && target.hp <= target.maxHp * 0.4) {
      target.bloodbladeShieldUsed = true;
      target.shields.push({ amount: 250, remaining: 6 });
    }

    if (target.items.includes('item_frostveil_cloak') && !target.frostveilFreezeUsed && target.hp > 0 && target.hp <= target.maxHp * 0.4) {
      target.frostveilFreezeUsed = true;
      const near = this.findNearestEnemy(target);
      if (near) this.applyCc(near, 'freeze', 1.2);
    }

    if (target.hasGlacierArmor && !target.glacierArmorShieldUsed && target.hp > 0 && target.hp <= target.maxHp * 0.5) {
      target.glacierArmorShieldUsed = true;
      const sh = Math.round(target.maxHp * 0.22);
      target.shields.push({ amount: sh, remaining: 6 });
      target.meter.shielded += sh;
    }

    if (attacker?.hasReaperScythe && !target.isBoss && target.hp > 0 && target.hp <= target.maxHp * 0.12) {
      target.hp = 0;
    }

    if (target.origin === 'butterfly' && this.traitTier(target.team, 'butterfly') >= 3 && !target.status.dodgeOnceUsed && target.hp > 0 && target.hp <= target.maxHp * 0.4) {
      target.status.dodgeOnceUsed = true;
      const safe = findNearestFreeHex({ col: target.col, row: target.team === 0 ? 9 : 0 }, this.isOccupied);
      if (safe) {
        this.claimHex(target, safe.col, safe.row);
        const wp = hexToWorld(safe.col, safe.row);
        target.x = wp.x; target.z = wp.z; target.fromX = wp.x; target.fromZ = wp.z; target.toX = wp.x; target.toZ = wp.z;
        target.moveProgress = 1;
      }
      target.status.untargetableTimer = 0.7;
    }

    if (attacker && shadowT > 0 && target.hp > 0 && !target.isBoss) {
      const execPct = shadowT === 1 ? 0.11 : shadowT === 2 ? 0.16 : 0.24;
      if (target.hp <= target.maxHp * execPct) {
        target.hp = 0;
        if (shadowT >= 2) this.healUnit(attacker, attacker.maxHp * (shadowT >= 3 ? 0.25 : 0.15), attacker);
        if (shadowT >= 3) attacker.mana = Math.min(attacker.maxMana, attacker.mana + 20);
      }
    }

    if (target.hp <= 0) {
      this.handleDeath(target, attacker);
    }
    return finalDamage;
  }

  private handleDeath(target: SimUnit, killer: SimUnit | null): void {
    this.releaseHex(target);

    if (!target.phoenixUsed && target.defId === 'sky_phoenix') {
      target.phoenixUsed = true;
      target.alive = false;
      target.phoenixReviveTimer = 1.4;
      target.animState = 5;
      this.events.push({ type: 'trait_proc', team: target.team, traitId: 'sky', label: 'NIẾT BÀN!', x: round2(target.x), z: round2(target.z) });
      return;
    }

    if (!target.cartoonReviveUsed && target.origin === 'cartoon' && this.traitTier(target.team, 'cartoon') >= 3) {
      target.cartoonReviveUsed = true;
      target.alive = false;
      target.cartoonReviveTimer = 1.0;
      target.animState = 5;
      return;
    }

    target.alive = false;
    target.hp = 0;
    target.animState = 5;
    this.events.push({
      type: 'death',
      uid: target.uid,
      team: target.team,
      x: round2(target.x),
      z: round2(target.z),
      isSummon: target.isSummon,
      isBoss: target.isBoss,
    });

    if (killer) {
      killer.meter.kills++;
      if (killer.origin === 'jungle' && this.traitTier(killer.team, 'jungle') >= 3) {
        killer.status.powerUpTimer = Math.max(killer.status.powerUpTimer, 4);
        killer.status.powerUpPct = Math.max(killer.status.powerUpPct, 0.25);
      }
      if (this.traitTier(killer.team, 'fire') >= 3) {
        const boom = Math.min(750, Math.round(target.maxHp * 0.12));
        for (const e of this.units) {
          if (e.team !== killer.team && e.alive && hexDistance(e, target) <= 2) {
            this.dealDamage(killer, e, boom, 'magic', { element: 'fire' });
          }
        }
      }
    }

    if (target.isSummon && target.team === 0 && this.hasTeamAug('aug_g_summoner')) {
      const ally = this.units
        .filter((u) => u.team === 0 && u.alive)
        .sort((a, b) => hexDistance(a, target) - hexDistance(b, target))[0];
      if (ally) this.healUnit(ally, 140);
    }

    if (target.element === 'holy' && this.traitTier(target.team, 'holy') >= 3) {
      for (const ally of this.units) {
        if (ally.team === target.team && ally.alive) {
          this.healUnit(ally, ally.maxHp * 0.25);
        }
      }
    }
  }

  private findNearestEnemy(unit: SimUnit): SimUnit | null {
    if (unit.status.tauntTimer > 0 && unit.status.tauntByUid) {
      const t = this.units.find((u) => u.uid === unit.status.tauntByUid && u.alive);
      if (t) return t;
    }

    let best: SimUnit | null = null;
    let bestD = Infinity;
    for (const e of this.units) {
      if (!e.alive || e.team === unit.team || e.status.untargetableTimer > 0) continue;
      const d = hexDistance(unit, e);
      if (d < bestD || (d === bestD && best && e.hp < best.hp)) {
        bestD = d;
        best = e;
      }
    }
    return best;
  }

  private performBasicAttack(attacker: SimUnit, target: SimUnit): void {
    attacker.attackCount++;
    attacker.animState = 2;
    attacker.animTimer = 0.25;
    attacker.yaw = computeFacingYaw(attacker.x, attacker.z, target.x, target.z);

    if (attacker.status.blind > 0 && this.rng.next() < 0.4) return;
    if (target.dodge > 0 && this.rng.next() < target.dodge) return;

    const beastDef = BEAST_DEFS[attacker.defId];
    const ranged = attacker.rangeHex >= 2;
    this.events.push({
      type: 'attack',
      fromUid: attacker.uid,
      toUid: target.uid,
      element: attacker.element,
      ranged,
      projectileVfx: beastDef?.projectileVfx,
      x: round2(attacker.x),
      z: round2(attacker.z),
      tx: round2(target.x),
      tz: round2(target.z),
    });

    const isCrit = this.rng.next() < attacker.crit;
    this.dealDamage(attacker, target, attacker.ad, 'physical', { isCrit });
    attacker.mana = Math.min(attacker.maxMana, attacker.mana + calcManaOnAttack());

    // Sky double attack
    const skyT = this.traitTier(attacker.team, 'sky');
    if (skyT > 0 && attacker.origin === 'sky') {
      const dbl = skyT === 1 ? 0.17 : skyT === 2 ? 0.32 : 0.48;
      if (this.rng.next() < dbl && target.alive) {
        this.dealDamage(attacker, target, attacker.ad * 0.7, 'physical', { isCrit: this.rng.next() < attacker.crit });
      }
      if (skyT >= 2 && attacker.attackCount % 4 === 0 && target.alive) {
        this.dealDamage(attacker, target, 100, 'magic', { element: 'lightning' });
      }
    }

    if (attacker.hasRageblade && attacker.ragebladeStacks < 10) attacker.ragebladeStacks++;

    if (isCrit && attacker.hasShadowvolt && target.alive) {
      target.status.shredTimer = Math.max(target.status.shredTimer, 3);
      target.status.shredPct = Math.max(target.status.shredPct, 0.15);
      attacker.mana = Math.min(attacker.maxMana, attacker.mana + 4);
    }

    if (isCrit && attacker.hasReaperScythe && target.alive) {
      this.dealDamage(attacker, target, attacker.ad * 0.2, 'true');
    }

    if (attacker.hasInfernoGreatsword && attacker.attackCount % 3 === 0) {
      for (const f of this.units) {
        if (f.team !== attacker.team && f.alive && hexDistance(f, target) <= 1) {
          this.dealDamage(attacker, f, attacker.ad * 1.35, 'magic', { element: 'fire' });
          f.status.burnTimer = Math.max(f.status.burnTimer, 3);
          f.status.burnDpsPct = Math.max(f.status.burnDpsPct, 0.03);
        }
      }
    }

    if (attacker.hasThunderTwinblades && attacker.attackCount % 3 === 0) {
      const foes = this.units
        .filter((e) => e.team !== attacker.team && e.alive)
        .sort((a, b) => hexDistance(a, target) - hexDistance(b, target))
        .slice(0, 2);
      for (const f of foes) {
        this.dealDamage(attacker, f, 105, 'magic', { element: 'lightning' });
      }
      attacker.mana = Math.min(attacker.maxMana, attacker.mana + 6);
    }

    if (attacker.hasFrostfire && target.alive) {
      if (attacker.attackCount % 2 === 1) {
        target.status.burnTimer = Math.max(target.status.burnTimer, 3);
        target.status.burnDpsPct = Math.max(target.status.burnDpsPct, 0.02);
      } else {
        target.status.chillTimer = Math.max(target.status.chillTimer, 2);
        target.status.chillPct = Math.max(target.status.chillPct, 0.2);
      }
    }

    const fireT = this.traitTier(attacker.team, 'fire');
    if (fireT > 0 && attacker.element === 'fire' && target.alive) {
      target.status.burnTimer = Math.max(target.status.burnTimer, 3.0);
      target.status.burnDpsPct = Math.max(target.status.burnDpsPct, fireT === 1 ? 0.036 : fireT === 2 ? 0.062 : 0.095);
      target.status.grievousTimer = Math.max(target.status.grievousTimer, 3);
      target.status.grievousPct = Math.max(target.status.grievousPct, 0.3);
    }

    const iceT = this.traitTier(attacker.team, 'ice');
    if (iceT > 0 && attacker.element === 'ice' && target.alive) {
      target.status.chillTimer = Math.max(target.status.chillTimer, 2);
      target.status.chillPct = Math.max(target.status.chillPct, iceT === 1 ? 0.18 : iceT === 2 ? 0.3 : 0.42);
      if (iceT >= 2) {
        target.status.freezeStacks++;
        if (target.status.freezeStacks >= 4) {
          target.status.freezeStacks = 0;
          this.applyCc(target, 'freeze', iceT >= 3 ? 1.6 : 1.2);
          if (iceT >= 3) this.dealDamage(attacker, target, 180, 'true');
        }
      }
    }

    const lightT = this.traitTier(attacker.team, 'lightning');
    if (isCrit && lightT > 0 && target.alive) {
      const bounces = lightT === 1 ? 2 : lightT === 2 ? 3 : 5;
      const bounceDmg = lightT === 1 ? 78 : lightT === 2 ? 145 : 235;
      const others = this.units
        .filter((e) => e.team !== attacker.team && e.alive && e.uid !== target.uid)
        .sort((a, b) => hexDistance(a, target) - hexDistance(b, target))
        .slice(0, bounces);
      for (const o of others) {
        this.dealDamage(attacker, o, bounceDmg, 'magic', { element: 'lightning' });
        if (lightT >= 3) {
          o.status.shredTimer = Math.max(o.status.shredTimer, 3);
          o.status.shredPct = Math.max(o.status.shredPct, 0.2);
        }
      }
    }

    const poisonT = this.traitTier(attacker.team, 'poison');
    if (poisonT > 0 && attacker.element === 'poison' && target.alive) {
      target.status.poisonTimer = Math.max(target.status.poisonTimer, 4);
      target.status.poisonStacks = Math.min(5, target.status.poisonStacks + 1);
      target.status.poisonDpsPerStack = poisonT === 1 ? 14 : poisonT === 2 ? 26 : 42;
      if (poisonT >= 2) {
        target.status.shredTimer = Math.max(target.status.shredTimer, 3);
        target.status.shredPct = Math.max(target.status.shredPct, poisonT >= 3 ? 0.32 : 0.18);
      }
    }

    if (!ranged && target.alive && this.traitTier(target.team, 'plains') >= 3) {
      this.dealDamage(target, attacker, attacker.ad * 0.22, 'magic', { element: 'holy' });
    }

    // Cự Thạch Golem 9G: Stone Fortress Armor Reflect on hit!
    if (target.alive && target.status.stoneReflectTimer > 0 && target.status.stoneReflectDmg > 0 && attacker.alive) {
      this.dealDamage(target, attacker, target.status.stoneReflectDmg, 'magic', { element: 'holy' });
    }

    if (target.alive && target.hasGlacierArmor && attacker.alive) {
      this.dealDamage(target, attacker, 28, 'magic', { element: 'ice' });
      attacker.status.chillTimer = Math.max(attacker.status.chillTimer, 2);
      attacker.status.chillPct = Math.max(attacker.status.chillPct, 0.25);
    }

    if (target.alive && target.hasStaticBuckler) {
      target.hitsTaken++;
      if (target.hitsTaken % 4 === 0) {
        const foes = this.units
          .filter((e) => e.team !== target.team && e.alive)
          .sort((a, b) => hexDistance(a, target) - hexDistance(b, target))
          .slice(0, 3);
        for (const f of foes) {
          this.dealDamage(target, f, 95, 'magic', { element: 'lightning' });
          f.status.chillTimer = Math.max(f.status.chillTimer, 2);
          f.status.chillPct = Math.max(f.status.chillPct, 0.2);
        }
      }
    }
  }

  private castUnitSkill(caster: SimUnit, target: SimUnit): void {
    const def = BEAST_DEFS[caster.defId];
    if (!def) return;
    caster.mana = 0;
    caster.animState = 3;
    caster.animTimer = 0.45;
    caster.yaw = computeFacingYaw(caster.x, caster.z, target.x, target.z);

    const apMult = caster.ap / 100;
    const starSkillMult = STAR_SKILL_MULT[caster.star] * COMBAT_SKILL_PACE_MULT;
    const giantBonus = def.slotCost === 2 ? 1 : 0;
    const star3AoeBonus = caster.star === 3 ? 1 : 0;
    const extraTargets = caster.star === 3 ? 2 : 0;
    const ccMult = caster.star === 3 ? 1.4 : 1.0;
    const spellCrit = () => caster.hasSoulbane && this.rng.next() < caster.crit;

    this.events.push({
      type: 'cast_skill',
      uid: caster.uid,
      team: caster.team,
      defId: caster.defId,
      star: caster.star,
      skillName: def.skillName,
      element: caster.element,
      vfx: def.vfx[0],
      x: round2(caster.x),
      z: round2(caster.z),
      tx: round2(target.x),
      tz: round2(target.z),
    });

    if (caster.hasRevivalChalice) {
      this.healUnit(caster, 160, caster);
      const lowAlly = this.units
        .filter((u) => u.team === caster.team && u.alive && u.uid !== caster.uid)
        .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
      if (lowAlly) this.healUnit(lowAlly, 160, caster);
    }
    if (caster.hasTempest) {
      const foes = this.units
        .filter((u) => u.team !== caster.team && u.alive)
        .sort((a, b) => hexDistance(a, caster) - hexDistance(b, caster))
        .slice(0, 2);
      for (const f of foes) {
        this.dealDamage(caster, f, 110, 'magic', { element: 'lightning' });
        f.status.poisonTimer = Math.max(f.status.poisonTimer, 4);
        f.status.poisonStacks = Math.min(5, f.status.poisonStacks + 1);
      }
    }

    if (caster.hasEmeraldStaff) {
      for (const f of this.units) {
        if (f.team !== caster.team && f.alive && hexDistance(f, target) <= 1) {
          f.status.poisonTimer = Math.max(f.status.poisonTimer, 4);
          f.status.poisonStacks = Math.min(6, f.status.poisonStacks + 2);
          f.status.poisonDpsPerStack = Math.max(f.status.poisonDpsPerStack, 32);
          f.status.grievousTimer = Math.max(f.status.grievousTimer, 4);
          f.status.grievousPct = Math.max(f.status.grievousPct, 0.4);
        }
      }
    }

    const applyMagma = (f: SimUnit) => {
      if (!caster.hasMagmaVenom) return;
      f.status.burnTimer = Math.max(f.status.burnTimer, 3);
      f.status.burnDpsPct = Math.max(f.status.burnDpsPct, (0.45 * caster.ap) / Math.max(100, f.maxHp));
      f.status.grievousTimer = Math.max(f.status.grievousTimer, 3);
      f.status.grievousPct = Math.max(f.status.grievousPct, 0.35);
    };

    const aoeEnemies = (center: { col: number; row: number }, radiusHex: number): SimUnit[] =>
      this.units.filter((u) => u.team !== caster.team && u.alive && hexDistance(u, center) <= radiusHex);

    const lowAllies = (n: number): SimUnit[] =>
      this.units
        .filter((u) => u.team === caster.team && u.alive)
        .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)
        .slice(0, n);

    switch (def.id) {
      case 'monster_stone_golem': {
        // 9G Mythic Tank: Địa Chấn Pháo Đài — AoE stun + Stone Shield & Armor Reflect for self & nearby allies!
        const stunRadius = 2 + star3AoeBonus;
        const stunDur = caster.star === 1 ? 1.6 : caster.star === 2 ? 2.2 : 3.2;
        const slamDmg = (caster.star === 1 ? 420 : caster.star === 2 ? 790 : 1620) * COMBAT_SKILL_PACE_MULT;
        for (const f of aoeEnemies(caster, stunRadius)) {
          this.applyCc(f, 'stun', stunDur);
          this.dealDamage(caster, f, slamDmg * apMult, 'magic', { element: 'holy', isCrit: spellCrit() });
          applyMagma(f);
        }
        const shieldRadius = 1 + star3AoeBonus;
        const shPct = caster.star === 1 ? 0.28 : caster.star === 2 ? 0.36 : 0.52;
        const reflectMult = caster.star === 1 ? 1.4 : caster.star === 2 ? 2.0 : 3.2;
        const shAmt = Math.round(caster.maxHp * shPct);
        const reflectDmg = Math.round(caster.armor * reflectMult);
        for (const ally of this.units) {
          if (ally.team === caster.team && ally.alive && hexDistance(ally, caster) <= shieldRadius) {
            ally.shields.push({ amount: shAmt, remaining: 5.5 });
            caster.meter.shielded += shAmt;
            ally.status.stoneReflectTimer = Math.max(ally.status.stoneReflectTimer, 5.5);
            ally.status.stoneReflectDmg = Math.max(ally.status.stoneReflectDmg, reflectDmg);
          }
        }
        break;
      }
      case 'monster_werewolf': {
        // 9G Mythic Bruiser/Assassin: Hú Trăng Máu — team AS + Lifesteal howl, armor-piercing leap, 50% mana & stun on kill!
        const hastePct = caster.star === 1 ? 0.40 : caster.star === 2 ? 0.55 : 0.80;
        const lsPct = caster.star === 1 ? 0.25 : caster.star === 2 ? 0.35 : 0.50;
        for (const ally of this.units) {
          if (ally.team === caster.team && ally.alive && hexDistance(ally, caster) <= 2) {
            ally.status.hasteTimer = Math.max(ally.status.hasteTimer, 4.5);
            ally.status.hastePct = Math.max(ally.status.hastePct, hastePct);
            ally.status.lifestealBuffTimer = Math.max(ally.status.lifestealBuffTimer, 4.5);
            ally.status.lifestealBuffPct = Math.max(ally.status.lifestealBuffPct, lsPct);
          }
        }

        const enemies = this.units.filter((u) => u.team !== caster.team && u.alive);
        const topDmgEnemy = [...enemies].sort((a, b) => {
          const da = a.meter.physical + a.meter.magic + a.meter.trueDmg;
          const db = b.meter.physical + b.meter.magic + b.meter.trueDmg;
          if (db !== da) return db - da;
          return a.hp - b.hp;
        })[0] ?? target;

        const leapTo = (victim: SimUnit) => {
          const freeHex = findNearestFreeHex({ col: victim.col, row: victim.row }, this.isOccupied);
          if (freeHex && hexDistance(freeHex, victim) <= 2) {
            this.claimHex(caster, freeHex.col, freeHex.row);
            const wp = hexToWorld(freeHex.col, freeHex.row);
            caster.x = wp.x; caster.z = wp.z;
            caster.fromX = wp.x; caster.fromZ = wp.z;
            caster.toX = wp.x; caster.toZ = wp.z;
            caster.moveProgress = 1;
            caster.yaw = computeFacingYaw(caster.x, caster.z, victim.x, victim.z);
          }
        };

        const stunDur = caster.star === 1 ? 1.3 : caster.star === 2 ? 1.7 : 2.4;
        const onKillCheck = (victim: SimUnit) => {
          if (!victim.alive) {
            caster.mana = Math.min(caster.maxMana, caster.mana + Math.round(caster.maxMana * 0.5));
            for (const near of aoeEnemies(victim, 1)) {
              this.applyCc(near, 'stun', stunDur);
            }
          }
        };

        const adMult = caster.star === 1 ? 2.4 : caster.star === 2 ? 3.6 : 5.8;
        leapTo(topDmgEnemy);
        topDmgEnemy.status.shredTimer = Math.max(topDmgEnemy.status.shredTimer, 4.0);
        topDmgEnemy.status.shredPct = Math.max(topDmgEnemy.status.shredPct, 0.40);
        this.dealDamage(caster, topDmgEnemy, caster.ad * adMult, 'physical', { isCrit: true });
        applyMagma(topDmgEnemy);
        onKillCheck(topDmgEnemy);

        // 3★ Breakthrough: Blood Moon Chain Slash across up to 3 additional enemies!
        if (caster.star === 3) {
          const extraFoes = this.units
            .filter((u) => u.team !== caster.team && u.alive && u.uid !== topDmgEnemy.uid)
            .sort((a, b) => a.hp - b.hp)
            .slice(0, 3);
          for (const ef of extraFoes) {
            if (!caster.alive) break;
            leapTo(ef);
            ef.status.shredTimer = Math.max(ef.status.shredTimer, 4.0);
            ef.status.shredPct = Math.max(ef.status.shredPct, 0.40);
            this.dealDamage(caster, ef, caster.ad * 3.2, 'physical', { isCrit: true });
            applyMagma(ef);
            onKillCheck(ef);
          }
        }
        break;
      }
      case 'monster_insectoid': {
        // 9G Mythic Void Mage: Tia Phân Rã Hư Không — piercing Hex-line True Damage + %MaxHP Void Poison + MR shred & anti-heal!
        const dx0 = target.x - caster.x;
        const dz0 = target.z - caster.z;
        const dLen = Math.hypot(dx0, dz0) || 1;
        const ux0 = dx0 / dLen;
        const uz0 = dz0 / dLen;
        const rayAngles = caster.star === 3 ? [0, 0.42, -0.42] : [0];
        const maxRayDist = HEX_RADIUS * 11;
        const corridorHalfWidth = HEX_RADIUS * 1.15;

        const hitSet = new Set<SimUnit>();
        if (target.alive) hitSet.add(target);
        for (const ang of rayAngles) {
          const cA = Math.cos(ang);
          const sA = Math.sin(ang);
          const rx = ux0 * cA - uz0 * sA;
          const rz = ux0 * sA + uz0 * cA;
          for (const e of this.units) {
            if (e.team === caster.team || !e.alive) continue;
            const ex = e.x - caster.x;
            const ez = e.z - caster.z;
            const along = ex * rx + ez * rz;
            if (along < -0.3 || along > maxRayDist) continue;
            const perp = Math.abs(ex * (-rz) + ez * rx);
            if (perp <= corridorHalfWidth) hitSet.add(e);
          }
        }

        const trueDmg = (caster.star === 1 ? 340 : caster.star === 2 ? 640 : 1380) * COMBAT_SKILL_PACE_MULT * apMult;
        const mrShred = caster.star === 1 ? 0.35 : caster.star === 2 ? 0.45 : 0.60;
        const poisonPctPerStack = caster.star === 1 ? 0.012 : caster.star === 2 ? 0.017 : 0.027;

        for (const f of hitSet) {
          this.dealDamage(caster, f, trueDmg, 'true', { element: 'poison', isCrit: spellCrit() });
          if (f.alive) {
            f.status.poisonTimer = Math.max(f.status.poisonTimer, 4.0);
            f.status.poisonStacks = Math.min(6, f.status.poisonStacks + 3);
            f.status.poisonDpsPerStack = Math.max(
              f.status.poisonDpsPerStack,
              Math.max(24, Math.round(f.maxHp * poisonPctPerStack))
            );
            f.status.shredTimer = Math.max(f.status.shredTimer, 5.0);
            f.status.shredPct = Math.max(f.status.shredPct, mrShred);
            f.status.grievousTimer = Math.max(f.status.grievousTimer, 5.0);
            f.status.grievousPct = Math.max(f.status.grievousPct, 0.50);
          }
          applyMagma(f);
        }

        // 3★ Breakthrough: persistent Corrosive Acid Zone across Hex radius 2!
        if (caster.star === 3) {
          this.acidZones.push({
            col: target.col,
            row: target.row,
            x: target.x,
            z: target.z,
            radiusHex: 2,
            remaining: 4.5,
            tickAccum: 0.5,
            dmgPerTick: Math.round(140 * apMult * COMBAT_SKILL_PACE_MULT),
            sourceUid: caster.uid,
            team: caster.team,
          });
        }
        break;
      }
      case 'apex_giganoto': {
        // SOLE 2-Slot Apex Titan (7G): colossal shield, meteor storm, stun & armor/MR shred!
        const sh = Math.round(caster.maxHp * 0.28);
        caster.shields.push({ amount: sh, remaining: 5.5 });
        caster.meter.shielded += sh;
        const radius = 3 + star3AoeBonus;
        const stunDur = caster.star === 1 ? 1.6 : caster.star === 2 ? 2.2 : 3.2;
        const baseDmg = (caster.star === 1 ? 580 : caster.star === 2 ? 1080 : 2200) * COMBAT_SKILL_PACE_MULT;
        for (const f of aoeEnemies(caster, radius)) {
          this.applyCc(f, 'stun', stunDur);
          this.dealDamage(caster, f, baseDmg * apMult, 'magic', { isCrit: spellCrit() });
          f.status.burnTimer = Math.max(f.status.burnTimer, 4.5);
          f.status.burnDpsPct = Math.max(f.status.burnDpsPct, caster.star === 1 ? 0.09 : caster.star === 2 ? 0.12 : 0.16);
          f.status.shredTimer = Math.max(f.status.shredTimer, 5);
          f.status.shredPct = Math.max(f.status.shredPct, 0.35);
          applyMagma(f);
        }
        break;
      }
      case 'apex_livyatan': {
        // 7G 1-Slot Abyssal Leviathan: void vortex pull, silence & execute!
        const radius = 2 + (caster.star >= 2 ? 1 : 0) + star3AoeBonus;
        const silDur = caster.star === 1 ? 1.5 : caster.star === 2 ? 2.0 : 2.8;
        const baseDmg = (caster.star === 1 ? 460 : caster.star === 2 ? 860 : 1750) * COMBAT_SKILL_PACE_MULT;
        const execThreshold = caster.star === 1 ? 0.16 : caster.star === 2 ? 0.22 : 0.32;
        for (const f of aoeEnemies(target, radius)) {
          if (hexDistance(f, target) > 1) {
            const bestNb = getHexNeighbors(f.col, f.row)
              .filter((nb) => !this.isOccupied(nb.col, nb.row))
              .sort((a, b) => hexDistance(a, target) - hexDistance(b, target))[0];
            if (bestNb && hexDistance(bestNb, target) < hexDistance(f, target)) {
              this.claimHex(f, bestNb.col, bestNb.row);
              const wp = hexToWorld(bestNb.col, bestNb.row);
              f.x = wp.x; f.z = wp.z; f.fromX = wp.x; f.fromZ = wp.z; f.toX = wp.x; f.toZ = wp.z; f.moveProgress = 1;
            }
          }
          this.applyCc(f, 'silence', silDur);
          this.dealDamage(caster, f, baseDmg * apMult, 'magic', { isCrit: spellCrit() });
          if (f.alive && !f.isBoss && f.hp <= f.maxHp * execThreshold) {
            f.hp = 0;
            this.handleDeath(f, caster);
          }
          applyMagma(f);
        }
        break;
      }
      case 'apex_woolly_rhino': {
        // 7G 1-Slot Holy Bastion Titan: AoE seismic stun + team holy shield, cleanse & heal!
        const radius = 2 + star3AoeBonus;
        const stunDur = caster.star === 1 ? 1.2 : caster.star === 2 ? 1.6 : 2.4;
        const baseDmg = (caster.star === 1 ? 340 : caster.star === 2 ? 640 : 1320) * COMBAT_SKILL_PACE_MULT;
        for (const f of aoeEnemies(caster, radius)) {
          this.applyCc(f, 'stun', stunDur);
          this.dealDamage(caster, f, baseDmg * apMult, 'magic', { isCrit: spellCrit() });
          applyMagma(f);
        }
        const allyCount = caster.star === 1 ? 3 : caster.star === 2 ? 4 : 6;
        const shPct = caster.star === 1 ? 0.24 : caster.star === 2 ? 0.32 : 0.45;
        const healPct = caster.star === 1 ? 0.12 : caster.star === 2 ? 0.16 : 0.25;
        for (const ally of lowAllies(allyCount)) {
          const sh = Math.round(ally.maxHp * shPct);
          ally.shields.push({ amount: sh, remaining: 5 });
          caster.meter.shielded += sh;
          ally.status.stun = 0;
          ally.status.freeze = 0;
          ally.status.silence = 0;
          ally.status.burnTimer = 0;
          ally.status.poisonTimer = 0;
          this.healUnit(ally, ally.maxHp * healPct, caster);
        }
        break;
      }
      case 'dino_trex': {
        // 5G 1-Slot Inferno King — shield + stun & inferno breath
        const sh = Math.round(caster.maxHp * 0.15);
        caster.shields.push({ amount: sh, remaining: 4.5 });
        caster.meter.shielded += sh;
        const radius = 2 + star3AoeBonus;
        const stunDur = caster.star === 1 ? 1.2 : caster.star === 2 ? 1.6 : 2.2;
        const baseDmg = (caster.star === 1 ? 390 : caster.star === 2 ? 700 : 1420) * COMBAT_SKILL_PACE_MULT;
        for (const f of aoeEnemies(caster, radius)) {
          this.applyCc(f, 'stun', stunDur);
          this.dealDamage(caster, f, baseDmg * apMult, 'magic', { isCrit: spellCrit() });
          f.status.burnTimer = 4;
          f.status.burnDpsPct = Math.max(f.status.burnDpsPct, caster.star === 1 ? 0.06 : caster.star === 2 ? 0.08 : 0.12);
          applyMagma(f);
        }
        break;
      }
      case 'ocean_megalodon': {
        const radius = 2 + giantBonus + star3AoeBonus;
        for (const f of aoeEnemies(target, radius)) {
          // Pull 1 hex closer if an intermediate hex is free (never overlaps!)
          if (hexDistance(f, caster) > 1) {
            const bestNb = getHexNeighbors(f.col, f.row)
              .filter((nb) => !this.isOccupied(nb.col, nb.row))
              .sort((a, b) => hexDistance(a, caster) - hexDistance(b, caster))[0];
            if (bestNb && hexDistance(bestNb, caster) < hexDistance(f, caster)) {
              this.claimHex(f, bestNb.col, bestNb.row);
              const wp = hexToWorld(bestNb.col, bestNb.row);
              f.x = wp.x; f.z = wp.z; f.fromX = wp.x; f.fromZ = wp.z; f.toX = wp.x; f.toZ = wp.z; f.moveProgress = 1;
            }
          }
          this.dealDamage(caster, f, 440 * starSkillMult * apMult, 'magic', { isCrit: spellCrit() });
          if (f.alive && !f.isBoss && f.hp <= f.maxHp * (caster.star === 1 ? 0.15 : caster.star === 2 ? 0.2 : 0.3)) {
            f.hp = 0;
            this.handleDeath(f, caster);
          }
          applyMagma(f);
        }
        break;
      }
      case 'sky_phoenix': {
        const radius = 2 + giantBonus + star3AoeBonus;
        for (const f of aoeEnemies(target, radius)) {
          this.dealDamage(caster, f, 380 * starSkillMult * apMult, 'magic', { isCrit: spellCrit() });
          applyMagma(f);
        }
        for (const a of this.units) {
          if (a.team === caster.team && a.alive && hexDistance(a, target) <= radius) {
            this.healUnit(a, 240 * starSkillMult * apMult, caster);
          }
        }
        break;
      }
      case 'plains_mammoth': {
        const radius = 2 + giantBonus + star3AoeBonus;
        caster.shields.push({ amount: Math.round(480 * starSkillMult), remaining: 5 });
        for (const f of aoeEnemies(caster, radius)) {
          this.dealDamage(caster, f, 320 * starSkillMult * apMult, 'magic', { isCrit: spellCrit() });
          this.applyCc(f, 'freeze', (caster.star === 1 ? 1.4 : caster.star === 2 ? 2.0 : 2.8) * (caster.star === 3 ? 1.15 : 1));
          applyMagma(f);
        }
        break;
      }
      case 'toon_trex': {
        const scale = caster.star === 1 ? 0.65 : caster.star === 2 ? 0.95 : 1.55;
        this.spawnSummon(caster.team, caster.ownerSide, 'summon_toon_mosa', caster.col, caster.row, scale, caster);
        const foes = this.units.filter((u) => u.team !== caster.team && u.alive).slice(0, 3 + extraTargets);
        for (const f of foes) {
          this.dealDamage(caster, f, 320 * starSkillMult * apMult, 'magic', { isCrit: spellCrit() });
          f.status.polymorphTimer = 2.0 * ccMult;
          applyMagma(f);
        }
        break;
      }
      default: {
        if (def.role === 'tank') {
          const sh = Math.round((190 + def.cost * 30 + giantBonus * 140) * starSkillMult);
          caster.shields.push({ amount: sh, remaining: 4.5 });
          caster.meter.shielded += sh;
          if (def.id === 'ocean_turtle') {
            for (const ally of lowAllies(1 + extraTargets)) {
              ally.shields.push({ amount: sh, remaining: 4.5 });
            }
          } else if (def.id === 'plains_goat') {
            for (const f of aoeEnemies(caster, 1 + star3AoeBonus)) {
              f.status.tauntTimer = 2.5 * ccMult;
              f.status.tauntByUid = caster.uid;
            }
          } else {
            for (const f of aoeEnemies(caster, 1 + giantBonus + star3AoeBonus)) {
              this.dealDamage(caster, f, (120 + def.cost * 30 + giantBonus * 80) * starSkillMult * apMult, 'magic', { isCrit: spellCrit() });
              if (def.id === 'jungle_bear' || def.id === 'jungle_ape') this.applyCc(f, 'stun', 1.2 * ccMult);
              if (def.id === 'plains_hippo') this.healUnit(caster, 150 * starSkillMult, caster);
              applyMagma(f);
            }
          }
        } else if (def.role === 'support') {
          const allies = lowAllies(2 + extraTargets);
          for (const a of allies) {
            this.healUnit(a, (120 + def.cost * 35 + giantBonus * 90) * starSkillMult * apMult, caster);
            if (def.id === 'bfly_swallow') {
              a.status.hasteTimer = 3 * ccMult;
              a.status.hastePct = caster.star === 3 ? 0.3 : 0.15;
            }
            if (def.id === 'toon_elephant') {
              a.status.stun = 0; a.status.poisonTimer = 0; a.status.burnTimer = 0;
            }
          }
          if (def.id === 'bfly_luna') {
            const topMana = this.units
              .filter((u) => u.team !== caster.team && u.alive)
              .sort((a, b) => b.mana - a.mana)
              .slice(0, 1 + extraTargets);
            for (const tm of topMana) {
              this.dealDamage(caster, tm, 190 * starSkillMult * apMult, 'magic', { isCrit: spellCrit() });
              tm.mana = Math.max(0, tm.mana - (20 + caster.star * 10));
              this.applyCc(tm, 'silence', 2.0 * ccMult);
            }
          } else if (def.id !== 'bfly_swallow') {
            for (const f of aoeEnemies(target, 1 + giantBonus + star3AoeBonus)) {
              this.dealDamage(caster, f, (100 + def.cost * 25 + giantBonus * 60) * starSkillMult * apMult, 'magic', { isCrit: spellCrit() });
              applyMagma(f);
            }
          }
        } else if (def.role === 'assassin') {
          const targets = this.units
            .filter((u) => u.team !== caster.team && u.alive)
            .sort((a, b) => a.hp - b.hp)
            .slice(0, 1 + (caster.star === 3 ? 1 : 0));
          const primary = targets[0] ?? target;
          const blinkHex = findNearestFreeHex({ col: primary.col, row: primary.row }, this.isOccupied);
          if (blinkHex && hexDistance(blinkHex, primary) === 1) {
            this.claimHex(caster, blinkHex.col, blinkHex.row);
            const wp = hexToWorld(blinkHex.col, blinkHex.row);
            caster.x = wp.x; caster.z = wp.z; caster.fromX = wp.x; caster.fromZ = wp.z; caster.toX = wp.x; caster.toZ = wp.z;
            caster.moveProgress = 1;
            caster.yaw = computeFacingYaw(caster.x, caster.z, primary.x, primary.z);
          }
          for (const t of targets) {
            this.dealDamage(caster, t, caster.ad * (1.7 + def.cost * 0.22) * (caster.star === 3 ? 1.5 : 1), 'physical', { isCrit: true });
            if (def.id === 'jungle_wolf') {
              caster.status.lifestealBuffTimer = 3 * ccMult;
              caster.status.lifestealBuffPct = 0.3;
            } else if (def.id === 'ocean_orca') {
              this.applyCc(t, 'freeze', 1.5 * ccMult);
              if (!t.alive) caster.mana = Math.min(caster.maxMana, caster.mana + 30);
            } else if (def.id === 'toon_raptor') {
              t.status.polymorphTimer = 2.5 * ccMult;
            } else if (def.id === 'sky_raven') {
              this.applyCc(t, 'blind', 1.5 * ccMult);
            } else if (def.id === 'jungle_tiger') {
              this.applyCc(t, 'stun', 0.6 * ccMult);
            }
            applyMagma(t);
          }
        } else if (def.role === 'mage') {
          const radius = (def.cost >= 3 ? 2 : 1) + giantBonus + star3AoeBonus;
          const dmgBase = (130 + def.cost * 34 + giantBonus * 90) * starSkillMult * apMult;
          for (const f of aoeEnemies(target, radius)) {
            this.dealDamage(caster, f, dmgBase, 'magic', { isCrit: spellCrit() });
            if (def.element === 'ice') this.applyCc(f, 'freeze', 1.0 * ccMult);
            if (def.element === 'poison') {
              f.status.poisonTimer = 4;
              f.status.poisonStacks = Math.min(5, f.status.poisonStacks + 2);
              f.status.poisonDpsPerStack = Math.max(f.status.poisonDpsPerStack, 18);
            }
            applyMagma(f);
          }
        } else {
          // fighter / marksman — strictly honors def.damageType ('physical' STVL vs 'magic' STPT)
          const dmgKind = def.damageType;
          const hitCount = (def.id === 'plains_deer' || def.id === 'bfly_dragonfly' ? 2 : 1) + extraTargets;
          const baseDmg =
            dmgKind === 'magic'
              ? (145 + def.cost * 38) * starSkillMult * apMult
              : (def.role === 'fighter' ? caster.ad * 1.9 : caster.ad * 1.65) *
                (caster.star === 3 ? 1.55 : caster.star === 2 ? 1.15 : 1);
          const isSkillCrit = () =>
            dmgKind === 'physical'
              ? def.id === 'toon_zebra' || this.rng.next() < caster.crit
              : spellCrit();

          if (hitCount > 1) {
            const foes = this.units
              .filter((u) => u.team !== caster.team && u.alive)
              .sort((a, b) => hexDistance(b, caster) - hexDistance(a, caster))
              .slice(0, hitCount);
            for (const f of foes) {
              this.dealDamage(caster, f, baseDmg * 0.78, dmgKind, { isCrit: isSkillCrit() });
              applyMagma(f);
            }
          } else {
            for (const f of aoeEnemies(target, 1 + giantBonus + star3AoeBonus)) {
              this.dealDamage(caster, f, baseDmg, dmgKind, { isCrit: isSkillCrit() });
              applyMagma(f);
            }
          }
          if (def.id === 'dino_spino') {
            target.status.shredTimer = 5; target.status.shredPct = 0.25;
            this.healUnit(caster, 110 * starSkillMult, caster);
          } else if (def.id === 'jungle_saber') {
            caster.shields.push({ amount: Math.round(280 * starSkillMult), remaining: 4 });
            caster.status.hasteTimer = 4 * ccMult; caster.status.hastePct = 0.35;
          } else if (def.id === 'toon_zebra') {
            caster.status.untargetableTimer = 0.6;
          } else if (def.id === 'dino_ptera') {
            const ally = lowAllies(1)[0];
            if (ally) this.healUnit(ally, 130 * starSkillMult, caster);
          }
        }
      }
    }
  }

  public step(dt: number = TICK_DT): void {
    if (this.finished) return;
    this.t = round2(this.t + dt);
    this.tickCount++;
    this.events = [];

    if (!this.overtime && this.t >= this.overtimeStartSec) {
      this.overtime = true;
      this.events.push({ type: 'overtime', t: this.t });
    }

    // Process delayed/pending spawns before unit logic & termination checks
    for (let i = this.pendingSpawns.length - 1; i >= 0; i--) {
      const ps = this.pendingSpawns[i];
      ps.delay -= dt;
      if (ps.delay <= 0) {
        this.pendingSpawns.splice(i, 1);
        this.spawnSummon(ps.team, ps.ownerSide, ps.summonId, ps.col, ps.row, ps.statScale ?? 1);
      }
    }

    // Periodic trait timers
    this.oceanTick += dt;
    if (this.oceanTick >= 2.0) {
      this.oceanTick -= 2.0;
      for (const team of [0, 1] as const) {
        const ot = this.traitTier(team, 'ocean');
        if (ot > 0) {
          const mg = ot === 1 ? 6 : ot === 2 ? 11 : 18;
          for (const u of this.units) if (u.team === team && u.alive) u.mana = Math.min(u.maxMana, u.mana + mg);
        }
      }
    }

    this.poisonRegenTick += dt;
    if (this.poisonRegenTick >= 1.0) {
      this.poisonRegenTick -= 1.0;
      for (const team of [0, 1] as const) {
        const pt = this.traitTier(team, 'poison');
        if (pt > 0) {
          const pct = pt === 1 ? 0.025 : pt === 2 ? 0.045 : 0.075;
          for (const u of this.units) if (u.team === team && u.alive) this.healUnit(u, u.maxHp * pct);
        }
      }
    }

    if (!this.dinoRoar4Done && this.t >= 4.0) {
      this.dinoRoar4Done = true;
      for (const team of [0, 1] as const) {
        const dtier = this.traitTier(team, 'dino');
        if (dtier > 0) {
          const hpPct = dtier === 1 ? 0.125 : dtier === 2 ? 0.21 : 0.35;
          const adPct = dtier === 1 ? 0.13 : dtier === 2 ? 0.22 : 0.36;
          this.events.push({ type: 'trait_proc', team, traitId: 'dino', label: 'GẦM TIỀN SỬ!', x: 0, z: 0 });
          for (const u of this.units) {
            if (u.team === team && u.alive) {
              const addHp = Math.round(u.maxHp * hpPct);
              u.maxHp += addHp; u.hp += addHp;
              u.ad = Math.round(u.ad * (1 + adPct));
              if (dtier >= 2) this.healUnit(u, u.maxHp * (dtier >= 3 ? 0.16 : 0.09));
            }
          }
        }
      }
    }

    if (!this.dinoRoar12Done && this.t >= 12.0) {
      this.dinoRoar12Done = true;
      for (const team of [0, 1] as const) {
        if (this.traitTier(team, 'dino') >= 3) {
          for (const u of this.units) {
            if (u.team === team && u.alive && u.origin === 'dino') {
              for (const f of this.units) {
                if (f.team !== team && f.alive && hexDistance(f, u) <= 2) this.applyCc(f, 'stun', 1.4);
              }
            }
          }
        }
      }
    }

    this.cartoonPumpTick += dt;
    if (this.cartoonPumpTick >= 5.0) {
      this.cartoonPumpTick -= 5.0;
      for (const team of [0, 1] as const) {
        if (this.traitTier(team, 'cartoon') >= 2) {
          const ally = this.units.find((u) => u.team === team && u.alive);
          if (ally) {
            ally.status.powerUpTimer = Math.max(ally.status.powerUpTimer, 4);
            ally.status.powerUpPct = Math.max(ally.status.powerUpPct, 0.25);
          }
        }
      }
    }

    // Update pending Boss Stomp AoE telegraphs
    for (let i = this.bossStomps.length - 1; i >= 0; i--) {
      const bs = this.bossStomps[i];
      bs.remaining -= dt;
      if (bs.remaining <= 0) {
        this.bossStomps.splice(i, 1);
        this.events.push({ type: 'boss_stomp_hit', x: round2(bs.x), z: round2(bs.z), radiusHex: bs.radiusHex });
        for (const u of this.units) {
          if (u.team === 0 && u.alive && hexDistance(u, bs) <= bs.radiusHex) {
            this.dealDamage(null, u, bs.damage, 'magic', { element: 'fire' });
            this.applyCc(u, 'stun', 0.8);
          }
        }
      }
    }

    // Update 3★ Insectoid Corrosive Acid Zones
    for (let i = this.acidZones.length - 1; i >= 0; i--) {
      const az = this.acidZones[i];
      az.remaining -= dt;
      az.tickAccum -= dt;
      if (az.tickAccum <= 0) {
        az.tickAccum += 0.5;
        const src = this.units.find((u) => u.uid === az.sourceUid) ?? null;
        for (const u of this.units) {
          if (u.team !== az.team && u.alive && hexDistance(u, az) <= az.radiusHex) {
            this.dealDamage(src, u, az.dmgPerTick, 'true', { element: 'poison' });
            if (u.alive) {
              u.status.poisonTimer = Math.max(u.status.poisonTimer, 2.5);
              u.status.poisonStacks = Math.min(6, Math.max(1, u.status.poisonStacks + 1));
              u.status.poisonDpsPerStack = Math.max(u.status.poisonDpsPerStack, 36);
              u.status.grievousTimer = Math.max(u.status.grievousTimer, 2.5);
              u.status.grievousPct = Math.max(u.status.grievousPct, 0.5);
            }
          }
        }
      }
      if (az.remaining <= 0) {
        this.acidZones.splice(i, 1);
      }
    }

    // Update units
    for (const u of this.units) {
      if (!u.alive) {
        if (u.phoenixReviveTimer > 0) {
          u.phoenixReviveTimer -= dt;
          if (u.phoenixReviveTimer <= 0) {
            const spot = findNearestFreeHex({ col: u.col, row: u.row }, this.isOccupied);
            if (spot) {
              this.claimHex(u, spot.col, spot.row);
              const wp = hexToWorld(spot.col, spot.row);
              u.x = wp.x; u.z = wp.z; u.fromX = wp.x; u.fromZ = wp.z; u.toX = wp.x; u.toZ = wp.z;
              u.moveProgress = 1;
              u.alive = true;
              u.hp = Math.round(u.maxHp * (u.star === 1 ? 0.55 : u.star === 2 ? 0.75 : 1));
              u.animState = 0;
            }
          }
        } else if (u.cartoonReviveTimer > 0) {
          u.cartoonReviveTimer -= dt;
          if (u.cartoonReviveTimer <= 0) {
            const spot = findNearestFreeHex({ col: u.col, row: u.row }, this.isOccupied);
            if (spot) {
              this.claimHex(u, spot.col, spot.row);
              const wp = hexToWorld(spot.col, spot.row);
              u.x = wp.x; u.z = wp.z; u.fromX = wp.x; u.fromZ = wp.z; u.toX = wp.x; u.toZ = wp.z;
              u.moveProgress = 1;
              u.alive = true;
              u.hp = Math.round(u.maxHp * 0.35);
              u.animState = 0;
              for (const f of this.units) {
                if (f.team !== u.team && f.alive && hexDistance(f, u) <= 2) {
                  this.dealDamage(u, f, 280, 'magic', { element: u.element });
                }
              }
            }
          }
        }
        continue;
      }

      // Tick status timers
      const st = u.status;
      st.stun = Math.max(0, st.stun - dt);
      st.freeze = Math.max(0, st.freeze - dt);
      st.silence = Math.max(0, st.silence - dt);
      st.blind = Math.max(0, st.blind - dt);
      st.tauntTimer = Math.max(0, st.tauntTimer - dt);
      st.chillTimer = Math.max(0, st.chillTimer - dt);
      st.shredTimer = Math.max(0, st.shredTimer - dt);
      st.grievousTimer = Math.max(0, st.grievousTimer - dt);
      st.weakenTimer = Math.max(0, st.weakenTimer - dt);
      st.hasteTimer = Math.max(0, st.hasteTimer - dt);
      st.powerUpTimer = Math.max(0, st.powerUpTimer - dt);
      st.polymorphTimer = Math.max(0, st.polymorphTimer - dt);
      st.untargetableTimer = Math.max(0, st.untargetableTimer - dt);
      st.lifestealBuffTimer = Math.max(0, st.lifestealBuffTimer - dt);
      st.stoneReflectTimer = Math.max(0, st.stoneReflectTimer - dt);

      if (u.bonusManaPerSec > 0) {
        u.mana = Math.min(u.maxMana, u.mana + u.bonusManaPerSec * dt);
      }

      for (let i = u.shields.length - 1; i >= 0; i--) {
        u.shields[i].remaining -= dt;
        if (u.shields[i].remaining <= 0) u.shields.splice(i, 1);
      }

      if (st.burnTimer > 0) {
        st.burnTimer -= dt;
        this.dealDamage(null, u, u.maxHp * st.burnDpsPct * dt, 'true');
        if (!u.alive) continue;
      }
      if (st.poisonTimer > 0 && st.poisonStacks > 0) {
        st.poisonTimer -= dt;
        this.dealDamage(null, u, st.poisonStacks * st.poisonDpsPerStack * dt, 'magic');
        if (!u.alive) continue;
      }

      if (u.hasSunfire) {
        u.sunfireTick -= dt;
        if (u.sunfireTick <= 0) {
          u.sunfireTick = 1.0;
          const near = this.findNearestEnemy(u);
          if (near && hexDistance(near, u) <= 2) {
            this.dealDamage(u, near, near.maxHp * 0.03, 'magic', { element: 'fire' });
          }
        }
      }
      if (u.hasElderwood) {
        u.elderwoodTick -= dt;
        if (u.elderwoodTick <= 0) {
          u.elderwoodTick = 2.0;
          this.healUnit(u, u.maxHp * 0.045, u);
        }
      }
      if (u.hasSanctuaryShield) {
        u.sanctuaryTick -= dt;
        if (u.sanctuaryTick <= 0) {
          u.sanctuaryTick = 4.0;
          const sh = Math.round(u.maxHp * 0.12);
          u.shields.push({ amount: sh, remaining: 4.0 });
          u.meter.shielded += sh;
          u.status.stun = 0;
          u.status.freeze = 0;
          u.status.silence = 0;
        }
      }

      // Boss stomp AoE ability
      if (u.isBoss) {
        u.bossStompTimer -= dt;
        if (u.bossStompTimer <= 0) {
          u.bossStompTimer = 6.5;
          this.bossStomps.push({
            x: u.x,
            z: u.z,
            col: u.col,
            row: u.row,
            radiusHex: 2,
            remaining: 1.0,
            damage: Math.round(u.ad * 1.45),
            sourceUid: u.uid,
          });
          this.events.push({ type: 'boss_stomp_warn', x: round2(u.x), z: round2(u.z), radiusHex: 2, delay: 1.0 });
        }
      }

      if (u.animTimer > 0) {
        u.animTimer -= dt;
        if (u.animTimer <= 0) u.animState = 0;
      }

      // Smoothly finish stepping into already-reserved destination hex
      if (u.moveProgress < 1) {
        const speedMult = this.overtime ? 1.55 : st.hasteTimer > 0 ? 1.25 : 1.0;
        const slowMult = st.chillTimer > 0 ? 1 - st.chillPct * 0.45 : 1.0;
        u.moveProgress = Math.min(1, u.moveProgress + (dt / u.stepDuration) * speedMult * slowMult);
        u.x = u.fromX + (u.toX - u.fromX) * u.moveProgress;
        u.z = u.fromZ + (u.toZ - u.fromZ) * u.moveProgress;
        u.animState = 1;
        continue;
      }

      if (st.stun > 0 || st.freeze > 0) {
        u.animState = 4;
        continue;
      }

      const target = this.findNearestEnemy(u);
      if (!target) {
        u.animState = 0;
        continue;
      }
      u.targetUid = target.uid;

      const dHex = hexDistance(u, target);
      if (dHex > u.rangeHex) {
        // BFS on 6-neighbor hex graph, reserving ONLY strictly empty hexes
        const nextHex = findHexPathNextStep(
          { col: u.col, row: u.row },
          (c, r) => hexDistance({ col: c, row: r }, target) <= u.rangeHex,
          (c, r) => this.occupancy[r][c] !== null,
          { col: target.col, row: target.row }
        );
        if (nextHex && this.occupancy[nextHex.row][nextHex.col] === null) {
          const dest = hexToWorld(nextHex.col, nextHex.row);
          u.fromX = u.x;
          u.fromZ = u.z;
          u.toX = dest.x;
          u.toZ = dest.z;
          u.moveProgress = 0;
          u.yaw = computeFacingYaw(u.x, u.z, dest.x, dest.z);
          this.claimHex(u, nextHex.col, nextHex.row);
          u.animState = 1;
        } else {
          // Wait in place facing target (strict 1-unit-per-hex!)
          u.yaw = computeFacingYaw(u.x, u.z, target.x, target.z);
          u.animState = 0;
        }
      } else {
        // Face target & attack or cast
        u.yaw = computeFacingYaw(u.x, u.z, target.x, target.z);
        let effAs = u.baseAs;
        if (u.hasRageblade) effAs *= 1 + u.ragebladeStacks * 0.04;
        if (st.hasteTimer > 0) effAs *= 1 + st.hastePct;
        if (st.chillTimer > 0) effAs *= Math.max(0.35, 1 - st.chillPct);
        if (this.overtime) effAs *= 2.0;

        u.attackCooldown -= dt;
        if (u.mana >= u.maxMana && st.silence <= 0 && BEAST_DEFS[u.defId]) {
          this.castUnitSkill(u, target);
          u.attackCooldown = 1 / Math.max(0.35, effAs);
        } else if (u.attackCooldown <= 0) {
          this.performBasicAttack(u, target);
          u.attackCooldown = 1 / Math.max(0.35, effAs);
        }
      }
    }

    const hasPendingAlly = this.pendingSpawns.some((p) => p.team === 0);
    const hasPendingEnemy = this.pendingSpawns.some((p) => p.team === 1);
    const allyAlive = this.units.filter(
      (u) => u.team === 0 && (u.alive || u.phoenixReviveTimer > 0 || u.cartoonReviveTimer > 0)
    );
    const enemyAlive = this.units.filter(
      (u) => u.team === 1 && (u.alive || u.phoenixReviveTimer > 0 || u.cartoonReviveTimer > 0)
    );

    const alliesOut = allyAlive.length === 0 && !hasPendingAlly;
    const enemiesOut = enemyAlive.length === 0 && !hasPendingEnemy;

    if (alliesOut || enemiesOut || this.t >= COMBAT_MAX_SEC) {
      const endReason: CombatEndReason = enemiesOut
        ? 'enemies_eliminated'
        : alliesOut
          ? 'allies_eliminated'
          : 'timeout';
      this.finishCombat(allyAlive, enemyAlive, endReason);
    }
  }

  private finishCombat(allyAlive: SimUnit[], enemyAlive: SimUnit[], endReason: CombatEndReason): void {
    this.finished = true;
    let winnerSide: 0 | 1 | 'draw' = 'draw';
    if (endReason === 'enemies_eliminated') {
      winnerSide = allyAlive.length > 0 ? 0 : 'draw';
    } else if (endReason === 'allies_eliminated') {
      winnerSide = 1;
    } else {
      // Timeout: enemy wins if any enemy survived
      winnerSide = enemyAlive.length === 0 ? 0 : 1;
    }

    const bossUnit = this.units.find((u) => u.isBoss);
    this.result = {
      winnerSide,
      endReason,
      durationSec: this.t,
      survivingAllies: allyAlive.length,
      survivingEnemies: enemyAlive.filter((u) => !u.isSummon).length,
      bossAlive: Boolean(bossUnit && bossUnit.alive),
      bossSlain: Boolean(bossUnit && !bossUnit.alive),
      damageMeter: this.units
        .filter((u) => !u.isSummon)
        .map((u) => ({ ...u.meter }))
        .sort((a, b) => b.physical + b.magic + b.trueDmg - (a.physical + a.magic + a.trueDmg)),
    };

    this.events.push({
      type: 'round_end',
      winnerSide,
      damageTaken: 0,
      endReason,
    });
  }

  public getSnapshot(): CombatFrameSnapshot {
    const unitTuples: UnitTuple[] = this.units.map((u) => {
      const st = u.status;
      let flags = 0;
      if (st.stun > 0) flags |= UNIT_FLAG.STUN;
      if (st.freeze > 0) flags |= UNIT_FLAG.FREEZE;
      if (st.silence > 0) flags |= UNIT_FLAG.SILENCE;
      if (st.burnTimer > 0) flags |= UNIT_FLAG.BURN;
      if (st.poisonTimer > 0 && st.poisonStacks > 0) flags |= UNIT_FLAG.POISON;
      if (st.chillTimer > 0) flags |= UNIT_FLAG.CHILL;
      if (st.tauntTimer > 0) flags |= UNIT_FLAG.TAUNT;
      if (st.hasteTimer > 0) flags |= UNIT_FLAG.HASTE;
      if (st.polymorphTimer > 0) flags |= UNIT_FLAG.POLYMORPH;
      if (st.untargetableTimer > 0) flags |= UNIT_FLAG.UNTARGETABLE;
      if (st.powerUpTimer > 0) flags |= UNIT_FLAG.POWERUP;
      const totalShield = Math.round(u.shields.reduce((s, sh) => s + sh.amount, 0));

      return [
        u.uid,
        u.team,
        u.ownerSide,
        u.defId,
        u.star,
        u.col,
        u.row,
        round2(u.x),
        round2(u.z),
        round2(u.yaw),
        Math.round(u.hp),
        u.maxHp,
        totalShield,
        Math.round(u.mana),
        u.maxMana,
        u.animState,
        flags,
        u.items,
        u.isSummon ? 1 : 0,
        u.isBoss ? 1 : 0,
      ];
    });

    const includeMeter = this.tickCount % 5 === 0 || this.finished;

    return {
      t: this.t,
      level: this.level,
      overtime: this.overtime,
      isBossLevel: this.isBossLevel,
      units: unitTuples,
      events: this.events,
      ...(includeMeter
        ? {
            damageMeter: this.units
              .filter((u) => !u.isSummon)
              .map((u) => ({ ...u.meter }))
              .sort((a, b) => b.physical + b.magic + b.trueDmg - (a.physical + a.magic + a.trueDmg))
              .slice(0, 14),
          }
        : {}),
    };
  }
}
