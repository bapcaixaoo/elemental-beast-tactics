import {
  BOARD_COLS,
  BOARD_ROWS,
  COMBAT_MAX_SEC,
  MAX_SPIRIT,
  OVERTIME_START_SEC,
  PERFECT_PARRY_SPIRIT,
  SPIRIT_ON_ALLY_DEATH,
  SPIRIT_ON_SKILL,
  SPIRIT_PER_SEC,
  SPIRIT_PER_SEC_OVERTIME,
  START_SPIRIT,
  TICK_DT,
  TILE_SIZE,
  boardToWorld,
  unitSurvivorDamage,
  type ElementId,
  type OriginId,
  type TraitId,
} from '../constants.js';
import type { ArenaModifierId } from '../defs/arenaModifiers.js';
import type { AugmentId } from '../defs/augments.js';
import { BEAST_DEFS, PVE_MONSTER_DEFS, PVE_WAVES, SUMMON_DEFS } from '../defs/beasts.js';
import { ITEM_DEFS, type ItemId } from '../defs/items.js';
import { SPELL_DEFS, type SpellId, type SpellShape, type SpellSlot } from '../defs/spells.js';
import {
  UNIT_FLAG,
  type ActiveTelegraph,
  type CombatEvent,
  type CombatFrameSnapshot,
  type DamageMeterEntry,
  type OwnedUnit,
  type Side,
  type UnitTuple,
} from '../protocol.js';
import { calcManaOnAttack, calcManaOnDamage, computeDamage, getTraitMap } from './combatMath.js';
import { SeededRng } from './rng.js';

export interface CombatSideInput {
  side: Side;
  units: OwnedUnit[];
  augments: AugmentId[];
  emblemTrait: TraitId | null;
  spells: Record<SpellSlot, SpellId>;
  pactBonusRounds: number;
}

interface ShieldInstance {
  amount: number;
  remaining: number;
  fromQSpellGuard?: boolean; // W1 Thánh Khiên reduces Q damage 40% & triggers Perfect Parry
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
  burnSourceSide: Side | null;
  poisonTimer: number;
  poisonStacks: number;
  poisonDpsPerStack: number;
  poisonSourceSide: Side | null;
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
  dodgeOnceUsed: boolean;
  // W2 Cleanse / W1 Aegis perfect-parry window
  aegisParryWindow: number;
  cleanseDebuffFromQ: boolean;
  qDebuffTimer: number;
}

interface SimUnit {
  uid: string;
  side: Side;
  defId: string;
  star: 1 | 2 | 3;
  cost: number;
  origin: OriginId | null;
  element: ElementId;
  role: string;
  isSummon: boolean;
  isBoss: boolean;
  x: number;
  z: number;
  yaw: number;
  hp: number;
  maxHp: number;
  baseAd: number;
  ad: number;
  ap: number;
  armor: number;
  mr: number;
  range: number; // world units
  baseAs: number;
  as: number;
  crit: number;
  lifesteal: number;
  dodge: number;
  mana: number;
  maxMana: number;
  dmgAmp: number;
  moveSpeed: number;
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
  sunfireTick: number;
  elderwoodTick: number;
  // Damage tracking
  meter: DamageMeterEntry;
  // AI target
  targetUid: string | null;
  // Active gravity well pull
  gravityTimer: number;
  gravityX: number;
  gravityZ: number;
}

interface ActiveZone {
  side: Side;
  kind: 'poison' | 'blizzard' | 'rift' | 'atlas' | 'heal';
  x: number;
  z: number;
  radius: number;
  length: number;
  dirX: number;
  dirZ: number;
  remaining: number;
  tickTimer: number;
  dps: number;
  sourceUid: string;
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
    burnSourceSide: null,
    poisonTimer: 0,
    poisonStacks: 0,
    poisonDpsPerStack: 0,
    poisonSourceSide: null,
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
    dodgeOnceUsed: false,
    aegisParryWindow: 0,
    cleanseDebuffFromQ: false,
    qDebuffTimer: 0,
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function dist(ax: number, az: number, bx: number, bz: number): number {
  const dx = ax - bx;
  const dz = az - bz;
  return Math.sqrt(dx * dx + dz * dz);
}

function clampWorldX(x: number): number {
  const limit = (BOARD_COLS * TILE_SIZE) / 2 - 0.55;
  return Math.max(-limit, Math.min(limit, x));
}

function clampWorldZ(z: number): number {
  const limit = (BOARD_ROWS * TILE_SIZE) / 2 - 0.55;
  return Math.max(-limit, Math.min(limit, z));
}

function pointInShape(
  px: number,
  pz: number,
  sx: number,
  sz: number,
  shape: SpellShape,
  radiusTiles: number,
  lengthTiles: number,
  dirX: number,
  dirZ: number
): boolean {
  const r = radiusTiles * TILE_SIZE;
  const len = lengthTiles * TILE_SIZE;
  const dx = px - sx;
  const dz = pz - sz;

  if (shape === 'circle' || shape === 'ally') {
    return dx * dx + dz * dz <= r * r;
  }
  if (shape === 'cross') {
    const halfLen = len / 2;
    const armHalf = Math.max(0.85, r);
    const inH = Math.abs(dx) <= halfLen && Math.abs(dz) <= armHalf;
    const inV = Math.abs(dz) <= halfLen && Math.abs(dx) <= armHalf;
    return inH || inV;
  }
  if (shape === 'line') {
    const dLen = Math.hypot(dirX, dirZ) || 1;
    const ux = dirX / dLen;
    const uz = dirZ / dLen;
    const proj = dx * ux + dz * uz;
    const perp = Math.abs(-dx * uz + dz * ux);
    return Math.abs(proj) <= len / 2 && perp <= Math.max(0.95, r);
  }
  if (shape === 'cone') {
    const d = Math.hypot(dx, dz);
    if (d > len) return false;
    if (d < 0.5) return true;
    const dLen = Math.hypot(dirX, dirZ) || 1;
    const dot = (dx / d) * (dirX / dLen) + (dz / d) * (dirZ / dLen);
    return dot >= Math.cos((40 * Math.PI) / 180);
  }
  return dx * dx + dz * dz <= r * r;
}

export interface CombatResult {
  winnerSide: Side | 'draw';
  durationSec: number;
  survivorsP1: number;
  survivorsP2: number;
  survivorDmgP1: number; // damage P1 deals to P2 if P1 wins
  survivorDmgP2: number; // damage P2 deals to P1 if P2 wins
  pveCleared?: boolean;
  pveBossSlain?: boolean;
  damageMeter: DamageMeterEntry[];
  perfectParries: [number, number];
  spellsCast: [number, number];
}

export class CombatSimulator {
  private rng: SeededRng;
  public readonly isPve: boolean;
  public readonly pveRound: 3 | 7 | 11 | null;
  public readonly arenaModifier: ArenaModifierId;
  public readonly overtimeStartSec: number;

  public t = 0;
  public overtime = false;
  public finished = false;
  public result: CombatResult | null = null;

  public spirit: [number, number] = [START_SPIRIT, START_SPIRIT];
  public cooldowns: [Record<SpellSlot, number>, Record<SpellSlot, number>] = [
    { Q: 0, W: 0, E: 0 },
    { Q: 0, W: 0, E: 0 },
  ];
  public perfectParries: [number, number] = [0, 0];
  public spellsCast: [number, number] = [0, 0];

  private sides: [CombatSideInput, CombatSideInput];
  private traitMaps: [Map<TraitId, { count: number; tier: 0 | 1 | 2 | 3 }>, Map<TraitId, { count: number; tier: 0 | 1 | 2 | 3 }>];
  private units: SimUnit[] = [];
  private telegraphs: ActiveTelegraph[] = [];
  private zones: ActiveZone[] = [];
  private events: CombatEvent[] = [];
  private uidSeq = 1;
  private dinoRoar4Done = [false, false];
  private dinoRoar12Done = [false, false];
  private oceanTick = 0;
  private poisonRegenTick = 0;
  private cartoonPumpTick = 0;
  private bossRoarTimer = 5.5;
  private parryAwardedForTelegraph = new Set<string>();

  constructor(
    p1: CombatSideInput,
    p2: CombatSideInput,
    options: {
      seed?: number;
      isPve?: boolean;
      pveRound?: 3 | 7 | 11 | null;
      arenaModifier?: ArenaModifierId;
    } = {}
  ) {
    this.rng = new SeededRng(options.seed ?? 1337);
    this.isPve = !!options.isPve;
    this.pveRound = options.pveRound ?? null;
    this.arenaModifier = options.arenaModifier ?? 'mod_balanced';
    this.overtimeStartSec = this.arenaModifier === 'mod_blazing_arena' ? 19 : OVERTIME_START_SEC;

    this.sides = [p1, p2];
    this.traitMaps = [
      getTraitMap(p1.units, p1.emblemTrait),
      getTraitMap(p2.units, p2.emblemTrait),
    ];

    // Starting spirit
    for (const s of [0, 1] as Side[]) {
      let sp = START_SPIRIT;
      if (this.hasAug(s, 'aug_s_mana_flow')) sp = 45;
      if (this.arenaModifier === 'mod_spirit_spring') sp += 15;
      this.spirit[s] = Math.min(MAX_SPIRIT, sp);
    }

    // Spawn player armies
    for (const u of p1.units) this.units.push(this.spawnPlayable(u, 0));
    if (this.isPve && this.pveRound) {
      const wave = PVE_WAVES[this.pveRound];
      for (const m of wave.units) this.units.push(this.spawnPveMonster(m.id, m.col, m.row));
    } else {
      for (const u of p2.units) this.units.push(this.spawnPlayable(u, 1));
    }

    // Apply combat-start traits (shields, summons, ocean tidal wave, vanguard)
    this.applyCombatStartTraits(0);
    if (!this.isPve) this.applyCombatStartTraits(1);
  }

  private hasAug(side: Side, id: AugmentId): boolean {
    return this.sides[side].augments.includes(id);
  }

  private traitTier(side: Side, id: TraitId): 0 | 1 | 2 | 3 {
    return this.traitMaps[side].get(id)?.tier ?? 0;
  }

  private spawnPlayable(owned: OwnedUnit, side: Side): SimUnit {
    const def = BEAST_DEFS[owned.defId];
    const starIdx = owned.star - 1;
    let maxHp = def.hp[starIdx];
    let ad = def.ad[starIdx];
    let ap = 100;
    let armor = def.armor;
    let mr = def.mr;
    let as = def.as;
    let crit = 0.15;
    let lifesteal = 0;
    let dodge = 0;
    let dmgAmp = 0;
    let startMana = def.startMana;
    let rangeTiles = def.range;

    // Origin passive bonuses
    const jungleT = this.traitTier(side, 'jungle');
    if (jungleT === 1) { as *= 1.12; lifesteal += 0.06; }
    else if (jungleT === 2) { as *= 1.22; lifesteal += 0.12; }
    else if (jungleT === 3) { as *= 1.38; lifesteal += 0.2; }

    const bflyT = this.traitTier(side, 'butterfly');
    if (bflyT === 1) { dodge += 0.09; ap += 12; }
    else if (bflyT === 2) { dodge += 0.15; ap += 22; }
    else if (bflyT === 3) { dodge += 0.24; ap += 40; }

    const oceanT = this.traitTier(side, 'ocean');
    if (oceanT >= 2) { ap += oceanT >= 3 ? 34 : 22; }

    const skyT = this.traitTier(side, 'sky');
    if (def.range >= 2 && skyT > 0) {
      rangeTiles += skyT >= 3 ? 2 : 1;
    }

    const plainsT = this.traitTier(side, 'plains');
    if (plainsT === 1) { armor += 15; mr += 15; }
    else if (plainsT === 2) { armor += 30; mr += 30; }
    else if (plainsT === 3) { armor += 50; mr += 50; }

    const fireT = this.traitTier(side, 'fire');
    if (fireT === 1) { ad *= 1.08; ap += 10; }
    else if (fireT >= 2) { ad *= 1.22; ap += 22; }

    const lightT = this.traitTier(side, 'lightning');
    if (lightT === 1) crit += 0.22;
    else if (lightT === 2) crit += 0.38;
    else if (lightT === 3) crit += 0.56;

    // Arena modifier blazing
    if (this.arenaModifier === 'mod_blazing_arena') {
      as *= 1.08;
    }

    // Augments
    if (this.hasAug(side, 'aug_s_sprout') && owned.star === 2) {
      maxHp += 140;
      ad += 12;
    }
    if (this.hasAug(side, 'aug_g_evolution') && def.hasEvolution && owned.star >= 2) {
      as *= 1.18;
      ap += 15;
    }
    if (this.hasAug(side, 'aug_d_legend') && def.cost >= 4) {
      maxHp += 250;
      ap += 25;
      ad *= 1.2;
    }

    // Items
    let adPct = 0;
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
    let frostveilCcImmune = false;

    for (const itemId of owned.items) {
      const it = ITEM_DEFS[itemId];
      if (!it) continue;
      if (it.stats.ad) ad += it.stats.ad;
      if (it.stats.hp) maxHp += it.stats.hp;
      if (it.stats.as) as *= 1 + it.stats.as;
      if (it.stats.ap) ap += it.stats.ap;
      if (it.stats.crit) crit += it.stats.crit;
      if (it.stats.armor) armor += it.stats.armor;
      if (it.stats.mr) mr += it.stats.mr;
      if (it.stats.lifesteal) lifesteal += it.stats.lifesteal;
      if (it.stats.startMana) startMana += it.stats.startMana;
      if (it.stats.adPct) adPct += it.stats.adPct;
      if (it.stats.dmgAmp) dmgAmp += it.stats.dmgAmp;

      if (itemId === 'item_holy_glacier_plate') hasGlacierPlate = true;
      if (itemId === 'item_soulbane_orb') hasSoulbane = true;
      if (itemId === 'item_sunfire_aegis') hasSunfire = true;
      if (itemId === 'item_elderwood_heart') hasElderwood = true;
      if (itemId === 'item_magma_venom_staff') hasMagmaVenom = true;
      if (itemId === 'item_tempest_scepter') hasTempest = true;
      if (itemId === 'item_shadowvolt_daggers') hasShadowvolt = true;
      if (itemId === 'item_revival_chalice') hasRevivalChalice = true;
      if (itemId === 'item_static_buckler') hasStaticBuckler = true;
      if (itemId === 'item_frostfire_blades') hasFrostfire = true;
      if (itemId === 'item_storm_rageblade') hasRageblade = true;
      if (itemId === 'item_yinyang_crown') hasYinYang = true;
      if (itemId === 'item_frostveil_cloak') frostveilCcImmune = true;
    }
    if (adPct > 0) ad *= 1 + adPct;

    // Position: mirror P2 cleanly if col in 0..3
    const col = side === 0 ? Math.min(3, Math.max(0, owned.col)) : owned.col >= 4 ? owned.col : 7 - owned.col;
    const row = Math.min(BOARD_ROWS - 1, Math.max(0, owned.row));
    const wp = boardToWorld(col, row);

    const isFrontline = side === 0 ? col >= 2 : col <= 5;
    const shields: ShieldInstance[] = [];

    if (plainsT > 0) {
      const pct = plainsT === 1 ? 0.18 : plainsT === 2 ? 0.3 : 0.46;
      shields.push({ amount: Math.round(maxHp * pct), remaining: 99 });
    }
    if (hasGlacierPlate) {
      shields.push({ amount: Math.round(maxHp * 0.18), remaining: 8 });
    }
    if (this.hasAug(side, 'aug_s_vanguard') && isFrontline) {
      armor += 25;
      mr += 25;
      shields.push({ amount: Math.round(maxHp * 0.12), remaining: 10 });
    }

    const finalMaxHp = Math.round(maxHp);
    const finalAd = Math.round(ad);
    const uid = `u_${side}_${owned.uid}`;

    return {
      uid,
      side,
      defId: def.id,
      star: owned.star,
      cost: def.cost,
      origin: def.origin,
      element: def.element,
      role: def.role,
      isSummon: false,
      isBoss: false,
      x: wp.x,
      z: wp.z,
      yaw: side === 0 ? Math.PI / 2 : -Math.PI / 2,
      hp: finalMaxHp,
      maxHp: finalMaxHp,
      baseAd: finalAd,
      ad: finalAd,
      ap,
      armor,
      mr,
      range: rangeTiles * TILE_SIZE + 0.35,
      baseAs: as,
      as,
      crit: Math.min(1, crit),
      lifesteal,
      dodge: Math.min(0.65, dodge),
      mana: Math.min(def.maxMana, startMana),
      maxMana: def.maxMana,
      dmgAmp,
      moveSpeed: def.role === 'assassin' ? 3.8 : 2.6,
      items: [...owned.items],
      shields,
      status: {
        ...emptyStatus(),
        hasteTimer: owned.items.includes('item_seraph_wings') ? 5 : 0,
        hastePct: owned.items.includes('item_seraph_wings') ? 0.25 : 0,
      },
      attackCooldown: this.rng.next() * 0.25,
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
      frostveilCcImmune,
      frostveilFreezeUsed: false,
      ragebladeStacks: 0,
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
      sunfireTick: 1,
      elderwoodTick: 2,
      meter: {
        uid,
        defId: def.id,
        star: owned.star,
        side,
        physical: 0,
        magic: 0,
        trueDmg: 0,
        healing: 0,
        shielded: shields.reduce((s, sh) => s + sh.amount, 0),
        kills: 0,
        isSummon: false,
      },
      targetUid: null,
      gravityTimer: 0,
      gravityX: 0,
      gravityZ: 0,
    };
  }

  private spawnPveMonster(defId: string, col: number, row: number): SimUnit {
    const def = PVE_MONSTER_DEFS[defId];
    const wp = boardToWorld(col, row);
    const uid = `pve_${this.uidSeq++}`;
    return {
      uid,
      side: 1,
      defId: def.id,
      star: 1,
      cost: def.isBoss ? 5 : 2,
      origin: null,
      element: def.element,
      role: def.isBoss ? 'fighter' : 'tank',
      isSummon: false,
      isBoss: !!def.isBoss,
      x: wp.x,
      z: wp.z,
      yaw: -Math.PI / 2,
      hp: def.hp,
      maxHp: def.hp,
      baseAd: def.ad,
      ad: def.ad,
      ap: 100,
      armor: def.armor,
      mr: def.mr,
      range: def.range * TILE_SIZE + 0.35,
      baseAs: def.as,
      as: def.as,
      crit: 0.1,
      lifesteal: 0,
      dodge: 0,
      mana: 0,
      maxMana: 100,
      dmgAmp: 0,
      moveSpeed: 2.3,
      items: [],
      shields: [],
      status: emptyStatus(),
      attackCooldown: 0.4,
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
      sunfireTick: 99,
      elderwoodTick: 99,
      meter: {
        uid,
        defId: def.id,
        star: 1,
        side: 1,
        physical: 0,
        magic: 0,
        trueDmg: 0,
        healing: 0,
        shielded: 0,
        kills: 0,
        isSummon: false,
      },
      targetUid: null,
      gravityTimer: 0,
      gravityX: 0,
      gravityZ: 0,
    };
  }

  private spawnSummon(side: Side, summonId: string, x: number, z: number, statScale = 1, copyFrom?: SimUnit): SimUnit {
    const def = SUMMON_DEFS[summonId];
    const augMultHp = this.hasAug(side, 'aug_g_summoner') ? 1.35 : 1;
    const augMultAd = this.hasAug(side, 'aug_g_summoner') ? 1.3 : 1;
    const maxHp = Math.round((copyFrom ? copyFrom.maxHp * statScale : def.hp) * augMultHp);
    const ad = Math.round((copyFrom ? copyFrom.ad * statScale : def.ad) * augMultAd);
    const uid = `sum_${side}_${this.uidSeq++}`;
    const u: SimUnit = {
      uid,
      side,
      defId: def.id,
      star: 1,
      cost: 1,
      origin: def.origin ?? null,
      element: def.element,
      role: 'fighter',
      isSummon: true,
      isBoss: false,
      x: clampWorldX(x),
      z: clampWorldZ(z),
      yaw: side === 0 ? Math.PI / 2 : -Math.PI / 2,
      hp: maxHp,
      maxHp,
      baseAd: ad,
      ad,
      ap: 100,
      armor: def.armor,
      mr: def.mr,
      range: def.range * TILE_SIZE + 0.35,
      baseAs: def.as,
      as: def.as,
      crit: 0.12,
      lifesteal: 0,
      dodge: 0,
      mana: 0,
      maxMana: 100,
      dmgAmp: 0,
      moveSpeed: 3.0,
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
      sunfireTick: 99,
      elderwoodTick: 99,
      meter: {
        uid,
        defId: def.id,
        star: 1,
        side,
        physical: 0,
        magic: 0,
        trueDmg: 0,
        healing: 0,
        shielded: 0,
        kills: 0,
        isSummon: true,
      },
      targetUid: null,
      gravityTimer: 0,
      gravityX: 0,
      gravityZ: 0,
    };
    this.units.push(u);
    return u;
  }

  private applyCombatStartTraits(side: Side): void {
    const dir = side === 0 ? 1 : -1;
    const baseX = side === 0 ? -3.0 : 3.0;

    // Ocean summons + Tidal Wave
    const oceanT = this.traitTier(side, 'ocean');
    if (oceanT >= 2) {
      const n = oceanT >= 3 ? 2 : 1;
      for (let i = 0; i < n; i++) {
        this.spawnSummon(side, 'summon_ray', baseX - dir * 1.4, (i === 0 ? -2 : 2));
      }
    }
    if (oceanT >= 3) {
      this.events.push({ type: 'trait_proc', side, traitId: 'ocean', label: 'SÓNG THẦN!', x: 0, z: 0 });
      for (const e of this.units) {
        if (e.side !== side && e.alive) {
          this.dealDamage(null, e, 160, 'magic', { element: 'ice' });
          e.x = clampWorldX(e.x + dir * TILE_SIZE);
        }
      }
    }

    // Jungle summons
    const jungleT = this.traitTier(side, 'jungle');
    if (jungleT >= 2) {
      const n = jungleT >= 3 ? 2 : 1;
      for (let i = 0; i < n; i++) {
        this.spawnSummon(side, 'summon_wolf', baseX, (i === 0 ? -2.8 : 2.8));
      }
    }

    // Sky summon
    const skyT = this.traitTier(side, 'sky');
    if (skyT >= 3) {
      this.spawnSummon(side, 'summon_eagle', baseX - dir * 2.5, 0);
    }

    // Plains summons
    const plainsT = this.traitTier(side, 'plains');
    if (plainsT >= 2) {
      const n = plainsT >= 3 ? 2 : 1;
      for (let i = 0; i < n; i++) {
        const sheep = this.spawnSummon(side, 'summon_sheep', baseX + dir * 0.8, (i === 0 ? -1.4 : 1.4));
        for (const e of this.units) {
          if (e.side !== side && dist(e.x, e.z, sheep.x, sheep.z) <= 3.0) {
            e.status.tauntTimer = 2.0;
            e.status.tauntByUid = sheep.uid;
          }
        }
      }
    }

    // Cartoon summons
    const toonT = this.traitTier(side, 'cartoon');
    if (toonT > 0) {
      const strongToon = this.units
        .filter((u) => u.side === side && u.origin === 'cartoon' && !u.isSummon)
        .sort((a, b) => b.maxHp + b.ad * 10 - (a.maxHp + a.ad * 10))[0];
      const scale = toonT === 1 ? 0.52 : toonT === 2 ? 0.72 : 1.0;
      const n = toonT >= 3 ? 2 : 1;
      for (let i = 0; i < n; i++) {
        this.spawnSummon(side, 'summon_toon_spino', baseX + dir * 0.3, i === 0 ? -0.9 : 1.2, scale, strongToon);
      }
    }

    // Assassins leap toward enemy backline at start
    for (const u of this.units) {
      if (u.side === side && u.role === 'assassin' && !u.isSummon) {
        u.x = clampWorldX(side === 0 ? 4.4 : -4.4);
      }
    }
  }

  public getSpellCost(side: Side, spellId: SpellId): number {
    const base = SPELL_DEFS[spellId].cost;
    return this.hasAug(side, 'aug_g_spellmaster') ? Math.round(base * 0.8) : base;
  }

  public getSpellCooldown(side: Side, spellId: SpellId): number {
    const base = SPELL_DEFS[spellId].cooldown;
    return this.hasAug(side, 'aug_g_spellmaster') ? base * 0.8 : base;
  }

  public canCastSpell(side: Side, slot: SpellSlot): boolean {
    if (this.finished) return false;
    const spellId = this.sides[side].spells[slot];
    if (!spellId) return false;
    if (this.cooldowns[side][slot] > 0) return false;
    return this.spirit[side] >= this.getSpellCost(side, spellId);
  }

  public getTelegraphs(): ActiveTelegraph[] {
    return this.telegraphs;
  }

  public castSpell(side: Side, slot: SpellSlot, x: number, z: number, targetUid?: string): boolean {
    if (!this.canCastSpell(side, slot)) return false;
    const spellId = this.sides[side].spells[slot];
    const def = SPELL_DEFS[spellId];
    const cost = this.getSpellCost(side, spellId);
    const cd = this.getSpellCooldown(side, spellId);

    this.spirit[side] = Math.max(0, this.spirit[side] - cost);
    this.cooldowns[side][slot] = cd;
    this.spellsCast[side]++;

    const wx = clampWorldX(x);
    const wz = clampWorldZ(z);

    if (slot === 'W') {
      this.executeWSpell(side, spellId, wx, wz, targetUid);
      return true;
    }

    // Q and E spawn telegraphs first
    const dirX = side === 0 ? 1 : -1;
    const dirZ = 0;
    const tgId = `tg_${this.uidSeq++}`;
    const tg: ActiveTelegraph = {
      id: tgId,
      side,
      spellId,
      shape: def.shape,
      x: wx,
      z: wz,
      radius: def.radius,
      length: def.length ?? def.radius * 2,
      dirX,
      dirZ,
      remaining: def.delay,
      duration: def.delay,
      vfxKey: def.telegraphVfx ?? 'px2/telegraphs/aoe-circle-warn',
    };
    this.telegraphs.push(tg);
    this.events.push({
      type: 'spell_telegraph',
      id: tgId,
      side,
      spellId,
      x: wx,
      z: wz,
      shape: def.shape,
      radius: def.radius,
      delay: def.delay,
      vfx: tg.vfxKey,
    });
    return true;
  }

  private awardPerfectParry(side: Side, x: number, z: number, spellCode: string): void {
    this.perfectParries[side]++;
    this.spirit[side] = Math.min(MAX_SPIRIT, this.spirit[side] + PERFECT_PARRY_SPIRIT);
    this.events.push({
      type: 'perfect_parry',
      side,
      x: round2(x),
      z: round2(z),
      bonusSpirit: PERFECT_PARRY_SPIRIT,
      spellCode,
    });
  }

  private executeWSpell(side: Side, spellId: SpellId, x: number, z: number, targetUid?: string): void {
    const def = SPELL_DEFS[spellId];
    this.events.push({
      type: 'spell_impact',
      side,
      spellId,
      x: round2(x),
      z: round2(z),
      radius: def.radius,
      vfx: def.impactVfx,
      color: def.color,
      sfx: def.sfx,
    });

    if (spellId === 'spell_w_aegis') {
      const r = def.radius * TILE_SIZE;
      for (const u of this.units) {
        if (u.side === side && u.alive && dist(u.x, u.z, x, z) <= r) {
          const sh = Math.round(300 + u.maxHp * 0.08);
          u.shields.push({ amount: sh, remaining: 3.0, fromQSpellGuard: true });
          u.status.aegisParryWindow = 0.85;
          u.meter.shielded += sh;
          this.events.push({ type: 'damage_pop', x: round2(u.x), z: round2(u.z), amount: sh, kind: 'shield', crit: false, counter: false });
        }
      }
    } else if (spellId === 'spell_w_cleanse') {
      const r = def.radius * TILE_SIZE;
      let parriedQ = false;
      for (const u of this.units) {
        if (u.side === side && u.alive && dist(u.x, u.z, x, z) <= r) {
          if (u.status.cleanseDebuffFromQ && u.status.qDebuffTimer > 0) {
            parriedQ = true;
            u.status.cleanseDebuffFromQ = false;
          }
          u.status.stun = 0;
          u.status.freeze = 0;
          u.status.silence = 0;
          u.status.blind = 0;
          u.status.burnTimer = 0;
          u.status.poisonTimer = 0;
          u.status.poisonStacks = 0;
          u.status.chillTimer = 0;
          u.status.weakenTimer = 0;
          u.status.grievousTimer = 0;
          this.healUnit(u, 260); // 160 instant + HoT equivalent
        }
      }
      if (parriedQ) this.awardPerfectParry(side, x, z, 'W2');
    } else if (spellId === 'spell_w_rescue') {
      let target = targetUid ? this.units.find((u) => u.uid === targetUid && u.side === side && u.alive) : undefined;
      if (!target) {
        target = this.units
          .filter((u) => u.side === side && u.alive)
          .sort((a, b) => dist(a.x, a.z, x, z) - dist(b.x, b.z, x, z))[0];
      }
      if (!target) return;
      // Check if rescued out of an active enemy Q/E telegraph!
      const enemySide: Side = side === 0 ? 1 : 0;
      const inDanger = this.telegraphs.some(
        (tg) =>
          tg.side === enemySide &&
          pointInShape(target!.x, target!.z, tg.x, tg.z, tg.shape, tg.radius, tg.length, tg.dirX, tg.dirZ)
      );
      const safeX = side === 0 ? -5.0 : 5.0;
      target.x = safeX;
      target.z = clampWorldZ(target.z + (this.rng.next() - 0.5) * 2.0);
      target.mana = Math.min(target.maxMana, target.mana + 25);
      target.status.untargetableTimer = 1.0;
      target.shields.push({ amount: 220, remaining: 2.5, fromQSpellGuard: true });
      this.healUnit(target, 340);
      if (inDanger) this.awardPerfectParry(side, target.x, target.z, 'W3');
    }
  }

  private detonateTelegraph(tg: ActiveTelegraph): void {
    const enemySide: Side = tg.side === 0 ? 1 : 0;

    if (tg.spellId === 'boss_roar') {
      this.events.push({
        type: 'spell_impact',
        side: tg.side,
        spellId: 'boss_roar',
        x: round2(tg.x),
        z: round2(tg.z),
        radius: tg.radius,
        vfx: 'px2/impacts/shockwave-ring',
        color: '#ef4444',
        sfx: 'sfx_roar',
      });
      for (const u of this.units) {
        if (u.side === enemySide && u.alive && pointInShape(u.x, u.z, tg.x, tg.z, tg.shape, tg.radius, tg.length, tg.dirX, tg.dirZ)) {
          this.dealDamage(null, u, 210, 'magic', { fromTamerSpell: true });
          this.applyCc(u, 'stun', 0.9);
        }
      }
      return;
    }

    const isAftershock = tg.spellId === 'cataclysm_aftershock';
    const baseSpellId: SpellId = tg.spellId === 'cataclysm_aftershock' ? 'spell_q_meteor' : tg.spellId;
    const def = SPELL_DEFS[baseSpellId];
    const isQ = def.slot === 'Q';
    const augCataclysm = isQ && this.hasAug(tg.side, 'aug_d_cataclysm') && !isAftershock;
    const dmgMult = isAftershock ? 0.5 : isQ && this.hasAug(tg.side, 'aug_d_cataclysm') ? 1.35 : 1.0;

    this.events.push({
      type: 'spell_impact',
      side: tg.side,
      spellId: tg.spellId,
      x: round2(tg.x),
      z: round2(tg.z),
      radius: tg.radius,
      vfx: def.impactVfx,
      color: def.color,
      sfx: def.sfx,
    });

    if (augCataclysm) {
      this.telegraphs.push({
        id: `tg_after_${this.uidSeq++}`,
        side: tg.side,
        spellId: 'cataclysm_aftershock',
        shape: tg.shape,
        x: tg.x,
        z: tg.z,
        radius: tg.radius * 0.9,
        length: tg.length,
        dirX: tg.dirX,
        dirZ: tg.dirZ,
        remaining: 0.5,
        duration: 0.5,
        vfxKey: 'px2/telegraphs/ground-crack-warn',
      });
    }

    const targets = this.units.filter(
      (u) =>
        u.alive &&
        u.side === (baseSpellId === 'spell_e_warhorn' ? tg.side : enemySide) &&
        pointInShape(u.x, u.z, tg.x, tg.z, tg.shape, tg.radius, tg.length, tg.dirX, tg.dirZ)
    );

    if (baseSpellId === 'spell_q_meteor') {
      for (const u of targets) {
        const pct = u.isBoss ? 0.05 : 0.1;
        const raw = (285 + u.maxHp * pct) * dmgMult;
        this.applyTamerQDamage(tg, u, raw);
        u.status.burnTimer = Math.max(u.status.burnTimer, 3.0);
        u.status.burnDpsPct = Math.max(u.status.burnDpsPct, 0.025);
        u.status.burnSourceSide = tg.side;
        u.status.cleanseDebuffFromQ = true;
        u.status.qDebuffTimer = 1.5;
        this.applyCc(u, 'stun', 0.5);
      }
    } else if (baseSpellId === 'spell_q_blizzard') {
      for (const u of targets) {
        this.applyTamerQDamage(tg, u, 110 * dmgMult);
        this.applyCc(u, 'freeze', 0.9);
        u.status.chillTimer = Math.max(u.status.chillTimer, 2.5);
        u.status.chillPct = Math.max(u.status.chillPct, 0.32);
        u.status.cleanseDebuffFromQ = true;
        u.status.qDebuffTimer = 1.5;
      }
    } else if (baseSpellId === 'spell_q_cross_thunder') {
      for (const u of targets) {
        // Strip 100% shields first — still check Aegis parry!
        if (u.status.aegisParryWindow > 0 && !this.parryAwardedForTelegraph.has(tg.id)) {
          this.parryAwardedForTelegraph.add(tg.id);
          this.awardPerfectParry(u.side, u.x, u.z, 'W1');
        }
        u.shields = [];
        this.applyTamerQDamage(tg, u, 245 * dmgMult);
        this.applyCc(u, 'silence', 1.2);
        u.status.cleanseDebuffFromQ = true;
        u.status.qDebuffTimer = 1.5;
      }
    } else if (baseSpellId === 'spell_e_gravity') {
      for (const u of targets) {
        u.gravityTimer = 1.2;
        u.gravityX = tg.x;
        u.gravityZ = tg.z;
        u.status.chillTimer = Math.max(u.status.chillTimer, 3.0);
        u.status.chillPct = Math.max(u.status.chillPct, 0.35);
        u.status.shredTimer = Math.max(u.status.shredTimer, 3.0);
        u.status.shredPct = Math.max(u.status.shredPct, 0.2);
      }
    } else if (baseSpellId === 'spell_e_warhorn') {
      for (const u of targets) {
        u.status.hasteTimer = Math.max(u.status.hasteTimer, 4.5);
        u.status.hastePct = Math.max(u.status.hastePct, 0.4);
        u.status.powerUpTimer = Math.max(u.status.powerUpTimer, 4.5);
        u.status.powerUpPct = Math.max(u.status.powerUpPct, 0.2);
        u.mana = Math.min(u.maxMana, u.mana + 20);
      }
    } else if (baseSpellId === 'spell_e_curse_rift') {
      this.zones.push({
        side: tg.side,
        kind: 'rift',
        x: tg.x,
        z: tg.z,
        radius: tg.radius,
        length: tg.length,
        dirX: tg.dirX,
        dirZ: tg.dirZ,
        remaining: 4.5,
        tickTimer: 0.2,
        dps: 55,
        sourceUid: 'tamer',
      });
    }
  }

  private applyTamerQDamage(tg: ActiveTelegraph, target: SimUnit, raw: number): void {
    const guarded = target.shields.some((s) => s.fromQSpellGuard) || target.status.aegisParryWindow > 0;
    const adjusted = guarded ? raw * 0.6 : raw;
    if (guarded && !this.parryAwardedForTelegraph.has(tg.id)) {
      this.parryAwardedForTelegraph.add(tg.id);
      this.awardPerfectParry(target.side, target.x, target.z, 'W1');
    }
    this.dealDamage(null, target, adjusted, 'magic', { fromTamerSpell: true });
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
    this.events.push({
      type: 'damage_pop',
      x: round2(target.x),
      z: round2(target.z),
      amount: finalHeal,
      kind: 'heal',
      crit: false,
      counter: false,
    });
  }

  private dealDamage(
    attacker: SimUnit | null,
    target: SimUnit,
    raw: number,
    kind: 'physical' | 'magic' | 'true',
    opts: {
      element?: ElementId;
      isCrit?: boolean;
      fromTamerSpell?: boolean;
      isSkill?: boolean;
    } = {}
  ): number {
    if (!target.alive) return 0;

    let dmg = raw;
    if (attacker) {
      if (attacker.status.powerUpTimer > 0) dmg *= 1 + attacker.status.powerUpPct;
      if (attacker.status.weakenTimer > 0) dmg *= 1 - attacker.status.weakenPct;
      if (attacker.status.polymorphTimer > 0) dmg *= 0.7;
    }

    const attackerSide = attacker?.side;
    const shadowT = attackerSide !== undefined ? this.traitTier(attackerSide, 'shadow') : 0;
    let penPct = shadowT === 1 ? 0.22 : shadowT === 2 ? 0.38 : shadowT === 3 ? 0.54 : 0;
    if (attacker?.hasSoulbane && kind === 'magic') penPct = Math.min(0.8, penPct + 0.25);

    // Butterfly melee dmg reduction
    let dmgTakenMult = 1;
    const bflyDefT = this.traitTier(target.side, 'butterfly');
    if (bflyDefT >= 2 && attacker && attacker.range <= TILE_SIZE * 1.6) {
      dmgTakenMult *= bflyDefT >= 3 ? 0.75 : 0.85;
    }
    if (target.hasYinYang && target.hp > target.maxHp * 0.5) {
      dmgTakenMult *= 0.9;
    }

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
      fromTamerSpell: opts.fromTamerSpell,
    });

    let remaining = finalDamage;
    // Absorb with shields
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

    // Track meter
    if (attacker) {
      if (kind === 'physical') attacker.meter.physical += finalDamage;
      else if (kind === 'magic') attacker.meter.magic += finalDamage;
      else attacker.meter.trueDmg += finalDamage;

      if (attacker.lifesteal > 0 || attacker.status.lifestealBuffTimer > 0) {
        const ls = attacker.lifesteal + (attacker.status.lifestealBuffTimer > 0 ? attacker.status.lifestealBuffPct : 0);
        this.healUnit(attacker, finalDamage * ls, attacker);
      }
    }

    // Damage pop (skip tiny DoT spam rounding noise)
    if (finalDamage >= 12) {
      this.events.push({
        type: 'damage_pop',
        x: round2(target.x + (this.rng.next() - 0.5) * 0.4),
        z: round2(target.z + (this.rng.next() - 0.5) * 0.3),
        amount: finalDamage,
        kind,
        crit: !!opts.isCrit,
        counter: counterApplied,
      });
    }

    // Holy Threshold (< 50% HP)
    if (target.alive && !target.holyUsed && target.element === 'holy' && target.hp > 0 && target.hp <= target.maxHp * 0.5) {
      const ht = this.traitTier(target.side, 'holy');
      if (ht > 0) {
        target.holyUsed = true;
        const pct = ht === 1 ? 0.35 : ht === 2 ? 0.52 : 0.72;
        const shAmt = Math.round(target.maxHp * pct);
        target.shields.push({ amount: shAmt, remaining: 6 });
        target.status.stun = 0;
        target.status.freeze = 0;
        target.status.silence = 0;
        target.status.powerUpTimer = 6;
        target.status.powerUpPct = ht === 1 ? 0.28 : ht === 2 ? 0.42 : 0.58;
      }
    }

    // Bloodblade shield (< 40% HP)
    if (target.items.includes('item_tyrant_bloodblade') && !target.bloodbladeShieldUsed && target.hp > 0 && target.hp <= target.maxHp * 0.4) {
      target.bloodbladeShieldUsed = true;
      target.shields.push({ amount: 250, remaining: 6 });
    }

    // Frostveil cloak (< 40% HP)
    if (target.items.includes('item_frostveil_cloak') && !target.frostveilFreezeUsed && target.hp > 0 && target.hp <= target.maxHp * 0.4) {
      target.frostveilFreezeUsed = true;
      const near = this.findNearestEnemy(target);
      if (near) this.applyCc(near, 'freeze', 1.2);
    }

    // Butterfly 6 dodge-dash (< 40% HP)
    if (target.origin === 'butterfly' && this.traitTier(target.side, 'butterfly') >= 3 && !target.status.dodgeOnceUsed && target.hp > 0 && target.hp <= target.maxHp * 0.4) {
      target.status.dodgeOnceUsed = true;
      target.x = clampWorldX(target.side === 0 ? -4.8 : 4.8);
      target.status.untargetableTimer = 0.7;
    }

    // Shadow execute
    if (attacker && shadowT > 0 && target.hp > 0) {
      const execPct = shadowT === 1 ? 0.11 : shadowT === 2 ? 0.16 : 0.24;
      if (target.hp <= target.maxHp * execPct && !target.isBoss) {
        target.hp = 0;
        if (shadowT >= 2) this.healUnit(attacker, attacker.maxHp * (shadowT >= 3 ? 0.25 : 0.15), attacker);
        if (shadowT >= 3) attacker.mana = Math.min(attacker.maxMana, attacker.mana + 20);
      }
    }

    // Handle death
    if (target.hp <= 0) {
      this.handleDeath(target, attacker);
    }

    return finalDamage;
  }

  private handleDeath(target: SimUnit, killer: SimUnit | null): void {
    // Phoenix self-resurrect
    if (!target.phoenixUsed && target.defId === 'sky_phoenix') {
      target.phoenixUsed = true;
      target.alive = false;
      target.phoenixReviveTimer = 1.5;
      target.animState = 5;
      this.events.push({ type: 'trait_proc', side: target.side, traitId: 'sky', label: 'NIẾT BÀN!', x: round2(target.x), z: round2(target.z) });
      return;
    }

    // Cartoon 6 cheat death
    if (!target.cartoonReviveUsed && target.origin === 'cartoon' && this.traitTier(target.side, 'cartoon') >= 3) {
      target.cartoonReviveUsed = true;
      target.alive = false;
      target.cartoonReviveTimer = 1.0;
      target.animState = 5;
      return;
    }

    target.alive = false;
    target.hp = 0;
    target.animState = 5;
    this.events.push({ type: 'death', uid: target.uid, side: target.side, x: round2(target.x), z: round2(target.z), isSummon: target.isSummon });

    // Spirit on ally death
    if (!target.isSummon) {
      this.spirit[target.side] = Math.min(MAX_SPIRIT, this.spirit[target.side] + SPIRIT_ON_ALLY_DEATH);
    }

    if (killer) {
      killer.meter.kills++;
      // Jungle 6 frenzy on kill
      if (killer.origin === 'jungle' && this.traitTier(killer.side, 'jungle') >= 3) {
        killer.status.powerUpTimer = Math.max(killer.status.powerUpTimer, 4);
        killer.status.powerUpPct = Math.max(killer.status.powerUpPct, 0.25);
      }
      // Fire 6 death explosion
      if (this.traitTier(killer.side, 'fire') >= 3) {
        const boom = Math.round(target.maxHp * 0.18);
        for (const e of this.units) {
          if (e.side !== killer.side && e.alive && dist(e.x, e.z, target.x, target.z) <= TILE_SIZE * 1.8) {
            this.dealDamage(killer, e, boom, 'magic', { element: 'fire' });
          }
        }
      }
    }

    // Summoner augment heal on summon death
    if (target.isSummon && this.hasAug(target.side, 'aug_g_summoner')) {
      const ally = this.units
        .filter((u) => u.side === target.side && u.alive)
        .sort((a, b) => dist(a.x, a.z, target.x, target.z) - dist(b.x, b.z, target.x, target.z))[0];
      if (ally) this.healUnit(ally, 120);
    }

    // Holy 6 team heal on death
    if (target.element === 'holy' && this.traitTier(target.side, 'holy') >= 3) {
      for (const ally of this.units) {
        if (ally.side === target.side && ally.alive) {
          this.healUnit(ally, ally.maxHp * 0.25);
        }
      }
    }
  }

  private findNearestEnemy(unit: SimUnit): SimUnit | null {
    // Check taunt
    if (unit.status.tauntTimer > 0 && unit.status.tauntByUid) {
      const t = this.units.find((u) => u.uid === unit.status.tauntByUid && u.alive);
      if (t) return t;
    }

    let best: SimUnit | null = null;
    let bestD = Infinity;
    for (const e of this.units) {
      if (!e.alive || e.side === unit.side || e.status.untargetableTimer > 0) continue;
      const d = dist(unit.x, unit.z, e.x, e.z);
      if (d < bestD) {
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
    attacker.yaw = Math.atan2(target.x - attacker.x, target.z - attacker.z);

    if (attacker.status.blind > 0 && this.rng.next() < 0.4) {
      return;
    }
    if (target.dodge > 0 && this.rng.next() < target.dodge) {
      return;
    }

    const beastDef = BEAST_DEFS[attacker.defId];
    const ranged = attacker.range > TILE_SIZE * 1.6;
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
    const skyT = this.traitTier(attacker.side, 'sky');
    if (skyT > 0 && attacker.origin === 'sky') {
      const dblChance = skyT === 1 ? 0.17 : skyT === 2 ? 0.32 : 0.48;
      if (this.rng.next() < dblChance && target.alive) {
        this.dealDamage(attacker, target, attacker.ad * 0.7, 'physical', { isCrit: this.rng.next() < attacker.crit });
      }
      if (skyT >= 2 && attacker.attackCount % 4 === 0 && target.alive) {
        this.dealDamage(attacker, target, 90, 'magic', { element: 'lightning' });
      }
    }

    // Rageblade stack
    if (attacker.hasRageblade && attacker.ragebladeStacks < 10) {
      attacker.ragebladeStacks++;
    }

    // Shadowvolt daggers
    if (isCrit && attacker.hasShadowvolt && target.alive) {
      target.status.shredTimer = Math.max(target.status.shredTimer, 3);
      target.status.shredPct = Math.max(target.status.shredPct, 0.15);
      attacker.mana = Math.min(attacker.maxMana, attacker.mana + 4);
    }

    // Frostfire alternating
    if (attacker.hasFrostfire && target.alive) {
      if (attacker.attackCount % 2 === 1) {
        target.status.burnTimer = Math.max(target.status.burnTimer, 3);
        target.status.burnDpsPct = Math.max(target.status.burnDpsPct, 0.02);
        target.status.burnSourceSide = attacker.side;
      } else {
        target.status.chillTimer = Math.max(target.status.chillTimer, 2);
        target.status.chillPct = Math.max(target.status.chillPct, 0.2);
      }
    }

    // Element on-hit traits
    const fireT = this.traitTier(attacker.side, 'fire');
    if (fireT > 0 && attacker.element === 'fire' && target.alive) {
      target.status.burnTimer = Math.max(target.status.burnTimer, 3.0);
      target.status.burnDpsPct = Math.max(target.status.burnDpsPct, fireT === 1 ? 0.036 : fireT === 2 ? 0.062 : 0.095);
      target.status.burnSourceSide = attacker.side;
      target.status.grievousTimer = Math.max(target.status.grievousTimer, 3);
      target.status.grievousPct = Math.max(target.status.grievousPct, 0.3);
    }

    const iceT = this.traitTier(attacker.side, 'ice');
    if (iceT > 0 && attacker.element === 'ice' && target.alive) {
      target.status.chillTimer = Math.max(target.status.chillTimer, 2);
      target.status.chillPct = Math.max(target.status.chillPct, iceT === 1 ? 0.18 : iceT === 2 ? 0.3 : 0.42);
      if (iceT >= 2) {
        target.status.freezeStacks++;
        if (target.status.freezeStacks >= 4) {
          target.status.freezeStacks = 0;
          this.applyCc(target, 'freeze', iceT >= 3 ? 1.6 : 1.2);
          if (iceT >= 3) {
            this.dealDamage(attacker, target, 180, 'true');
          }
        }
      }
    }

    const lightT = this.traitTier(attacker.side, 'lightning');
    if (isCrit && lightT > 0 && target.alive) {
      const bounces = lightT === 1 ? 2 : lightT === 2 ? 3 : 5;
      const bounceDmg = lightT === 1 ? 78 : lightT === 2 ? 145 : 235;
      const others = this.units
        .filter((e) => e.side !== attacker.side && e.alive && e.uid !== target.uid)
        .sort((a, b) => dist(a.x, a.z, target.x, target.z) - dist(b.x, b.z, target.x, target.z))
        .slice(0, bounces);
      for (const o of others) {
        this.dealDamage(attacker, o, bounceDmg, 'magic', { element: 'lightning' });
        if (lightT >= 3) {
          o.status.shredTimer = Math.max(o.status.shredTimer, 3);
          o.status.shredPct = Math.max(o.status.shredPct, 0.2);
        }
      }
    }

    const poisonT = this.traitTier(attacker.side, 'poison');
    if (poisonT > 0 && attacker.element === 'poison' && target.alive) {
      target.status.poisonTimer = Math.max(target.status.poisonTimer, 4);
      target.status.poisonStacks = Math.min(5, target.status.poisonStacks + 1);
      target.status.poisonDpsPerStack = poisonT === 1 ? 14 : poisonT === 2 ? 26 : 42;
      target.status.poisonSourceSide = attacker.side;
      if (poisonT >= 2) {
        target.status.shredTimer = Math.max(target.status.shredTimer, 3);
        target.status.shredPct = Math.max(target.status.shredPct, poisonT >= 3 ? 0.32 : 0.18);
      }
    }

    // Plains 6 thorns reflect
    if (!ranged && target.alive && this.traitTier(target.side, 'plains') >= 3) {
      this.dealDamage(target, attacker, attacker.ad * 0.22, 'magic', { element: 'holy' });
    }

    // Static buckler reactive zap
    if (target.alive && target.hasStaticBuckler) {
      target.hitsTaken++;
      if (target.hitsTaken % 4 === 0) {
        const foes = this.units
          .filter((e) => e.side !== target.side && e.alive)
          .sort((a, b) => dist(a.x, a.z, target.x, target.z) - dist(b.x, b.z, target.x, target.z))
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
    this.spirit[caster.side] = Math.min(MAX_SPIRIT, this.spirit[caster.side] + SPIRIT_ON_SKILL);

    const apMult = caster.ap / 100;
    const starScale = caster.star === 1 ? 1 : caster.star === 2 ? 1.6 : 2.75;
    const canCrit = caster.hasSoulbane;
    const spellCrit = () => canCrit && this.rng.next() < caster.crit;

    this.events.push({
      type: 'cast_skill',
      uid: caster.uid,
      side: caster.side,
      defId: caster.defId,
      skillName: def.skillName,
      element: caster.element,
      vfx: def.vfx[0],
      x: round2(caster.x),
      z: round2(caster.z),
      tx: round2(target.x),
      tz: round2(target.z),
    });

    // Item skill hooks
    if (caster.hasRevivalChalice) {
      this.healUnit(caster, 160, caster);
      const lowAlly = this.units
        .filter((u) => u.side === caster.side && u.alive && u.uid !== caster.uid)
        .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
      if (lowAlly) this.healUnit(lowAlly, 160, caster);
    }
    if (caster.hasTempest) {
      const foes = this.units
        .filter((u) => u.side !== caster.side && u.alive)
        .sort((a, b) => dist(a.x, a.z, caster.x, caster.z) - dist(b.x, b.z, caster.x, caster.z))
        .slice(0, 2);
      for (const f of foes) {
        this.dealDamage(caster, f, 110, 'magic', { element: 'lightning' });
        f.status.poisonTimer = Math.max(f.status.poisonTimer, 4);
        f.status.poisonStacks = Math.min(5, f.status.poisonStacks + 1);
        f.status.poisonDpsPerStack = Math.max(f.status.poisonDpsPerStack, 14);
      }
    }

    const applyMagma = (f: SimUnit) => {
      if (!caster.hasMagmaVenom) return;
      f.status.burnTimer = Math.max(f.status.burnTimer, 3);
      f.status.burnDpsPct = Math.max(f.status.burnDpsPct, (0.45 * caster.ap) / Math.max(100, f.maxHp));
      f.status.grievousTimer = Math.max(f.status.grievousTimer, 3);
      f.status.grievousPct = Math.max(f.status.grievousPct, 0.35);
    };

    const aoeEnemies = (cx: number, cz: number, radiusTiles: number): SimUnit[] =>
      this.units.filter((u) => u.side !== caster.side && u.alive && dist(u.x, u.z, cx, cz) <= radiusTiles * TILE_SIZE);

    const lowAllies = (n: number): SimUnit[] =>
      this.units
        .filter((u) => u.side === caster.side && u.alive)
        .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)
        .slice(0, n);

    // Execute tailored archetype/unit skill logic faithfully matching design.md
    switch (def.id) {
      case 'dino_trex': {
        for (const f of aoeEnemies(caster.x, caster.z, 2.5)) {
          this.applyCc(f, 'stun', 1.2);
          this.dealDamage(caster, f, (460 + (caster.star - 1) * 320) * (caster.star === 3 ? 1.4 : 1) * apMult, 'magic', { isCrit: spellCrit() });
          f.status.burnTimer = 4;
          f.status.burnDpsPct = Math.max(f.status.burnDpsPct, caster.star === 1 ? 0.06 : caster.star === 2 ? 0.08 : 0.12);
          applyMagma(f);
        }
        break;
      }
      case 'ocean_megalodon': {
        for (const f of aoeEnemies(target.x, target.z, 2.2)) {
          f.gravityTimer = 0.5;
          f.gravityX = caster.x;
          f.gravityZ = caster.z;
          this.dealDamage(caster, f, 480 * starScale * apMult, 'magic', { isCrit: spellCrit() });
          if (f.alive && !f.isBoss && f.hp <= f.maxHp * (caster.star === 1 ? 0.15 : caster.star === 2 ? 0.2 : 0.3)) {
            f.hp = 0;
            this.handleDeath(f, caster);
          }
          applyMagma(f);
        }
        break;
      }
      case 'sky_phoenix': {
        for (const f of aoeEnemies(target.x, target.z, 2.5)) {
          this.dealDamage(caster, f, 420 * starScale * apMult, 'magic', { isCrit: spellCrit() });
          applyMagma(f);
        }
        for (const a of this.units) {
          if (a.side === caster.side && a.alive && dist(a.x, a.z, target.x, target.z) <= 2.5 * TILE_SIZE) {
            this.healUnit(a, 260 * starScale * apMult, caster);
          }
        }
        break;
      }
      case 'plains_mammoth': {
        caster.shields.push({ amount: Math.round(500 * starScale), remaining: 5 });
        for (const f of aoeEnemies(caster.x, caster.z, 2.5)) {
          this.dealDamage(caster, f, 360 * starScale * apMult, 'magic', { isCrit: spellCrit() });
          this.applyCc(f, 'freeze', caster.star === 1 ? 1.6 : caster.star === 2 ? 2.2 : 3.2);
          applyMagma(f);
        }
        break;
      }
      case 'toon_trex': {
        const scale = caster.star === 1 ? 0.65 : caster.star === 2 ? 0.9 : 1.4;
        this.spawnSummon(caster.side, 'summon_toon_mosa', caster.x + (caster.side === 0 ? 1.2 : -1.2), caster.z, scale, caster);
        const foes = this.units.filter((u) => u.side !== caster.side && u.alive).slice(0, 2 + caster.star);
        for (const f of foes) {
          this.dealDamage(caster, f, 360 * starScale * apMult, 'magic', { isCrit: spellCrit() });
          f.status.polymorphTimer = 2.0;
          applyMagma(f);
        }
        break;
      }
      default: {
        // Role-based faithful skills with exact BeastDef numbers
        if (def.role === 'tank') {
          const sh = Math.round((200 + def.cost * 30) * starScale);
          caster.shields.push({ amount: sh, remaining: 4 });
          caster.meter.shielded += sh;
          if (def.id === 'ocean_turtle') {
            const ally = lowAllies(1)[0];
            if (ally) ally.shields.push({ amount: sh, remaining: 4 });
          } else if (def.id === 'plains_goat') {
            for (const f of aoeEnemies(caster.x, caster.z, 1.8)) {
              f.status.tauntTimer = 2.5;
              f.status.tauntByUid = caster.uid;
            }
          } else {
            for (const f of aoeEnemies(caster.x, caster.z, 1.8)) {
              this.dealDamage(caster, f, (120 + def.cost * 30) * starScale * apMult, 'magic', { isCrit: spellCrit() });
              if (def.id === 'jungle_bear' || def.id === 'jungle_ape') this.applyCc(f, 'stun', 1.2);
              if (def.id === 'plains_hippo') this.healUnit(caster, 140 * starScale, caster);
              applyMagma(f);
            }
          }
        } else if (def.role === 'support') {
          const targets = lowAllies(2);
          for (const a of targets) {
            this.healUnit(a, (120 + def.cost * 35) * starScale * apMult, caster);
            if (def.id === 'bfly_swallow') {
              a.status.hasteTimer = 3;
              a.status.hastePct = 0.15;
            }
            if (def.id === 'toon_elephant') {
              a.status.stun = 0;
              a.status.poisonTimer = 0;
              a.status.burnTimer = 0;
            }
          }
          if (def.id === 'bfly_luna') {
            const topMana = this.units
              .filter((u) => u.side !== caster.side && u.alive)
              .sort((a, b) => b.mana - a.mana)[0];
            if (topMana) {
              this.dealDamage(caster, topMana, 210 * starScale * apMult, 'magic', { isCrit: spellCrit() });
              topMana.mana = Math.max(0, topMana.mana - (20 + caster.star * 8));
              this.applyCc(topMana, 'silence', 2.0 + caster.star * 0.4);
            }
          } else if (def.id !== 'bfly_swallow') {
            for (const f of aoeEnemies(target.x, target.z, 1.8)) {
              this.dealDamage(caster, f, (100 + def.cost * 25) * starScale * apMult, 'magic', { isCrit: spellCrit() });
              applyMagma(f);
            }
          }
        } else if (def.role === 'assassin') {
          const backTarget =
            this.units
              .filter((u) => u.side !== caster.side && u.alive)
              .sort((a, b) => a.hp - b.hp)[0] ?? target;
          caster.x = clampWorldX(backTarget.x + (caster.side === 0 ? 0.9 : -0.9));
          caster.z = backTarget.z;
          const mult = def.cost === 1 ? 1.7 : def.cost === 2 ? 2.1 : def.cost === 3 ? 2.4 : 2.9;
          this.dealDamage(caster, backTarget, caster.ad * mult * (1 + (caster.star - 1) * 0.4), 'physical', { isCrit: true });
          if (def.id === 'jungle_wolf') {
            caster.status.lifestealBuffTimer = 3;
            caster.status.lifestealBuffPct = 0.3;
          } else if (def.id === 'ocean_orca') {
            this.applyCc(backTarget, 'freeze', 1.5);
            if (!backTarget.alive) caster.mana = Math.min(caster.maxMana, caster.mana + 30);
          } else if (def.id === 'toon_raptor') {
            backTarget.status.polymorphTimer = 2.5;
          } else if (def.id === 'sky_raven') {
            this.applyCc(backTarget, 'blind', 1.5);
          } else if (def.id === 'jungle_tiger') {
            this.applyCc(backTarget, 'stun', 0.6);
          }
          applyMagma(backTarget);
        } else if (def.role === 'mage') {
          const radius = def.cost >= 3 ? 2.0 : 1.5;
          const dmgBase = (135 + def.cost * 35) * starScale * apMult;
          for (const f of aoeEnemies(target.x, target.z, radius)) {
            this.dealDamage(caster, f, dmgBase, 'magic', { isCrit: spellCrit() });
            if (def.element === 'ice') this.applyCc(f, 'freeze', 1.0);
            if (def.element === 'poison') {
              f.status.poisonTimer = 4;
              f.status.poisonStacks = Math.min(5, f.status.poisonStacks + 2);
              f.status.poisonDpsPerStack = Math.max(f.status.poisonDpsPerStack, 18);
            }
            applyMagma(f);
          }
        } else {
          // fighter / marksman
          const hits = def.id === 'plains_deer' || def.id === 'bfly_dragonfly' ? Math.min(4, 1 + caster.star) : 1;
          const baseDmg = (def.role === 'fighter' ? caster.ad * 1.9 : caster.ad * 1.6) * (1 + (caster.star - 1) * 0.35);
          if (hits > 1) {
            const foes = this.units
              .filter((u) => u.side !== caster.side && u.alive)
              .sort((a, b) => dist(b.x, b.z, caster.x, caster.z) - dist(a.x, a.z, caster.x, caster.z))
              .slice(0, hits);
            for (const f of foes) {
              this.dealDamage(caster, f, baseDmg * 0.72, 'magic', { isCrit: spellCrit() });
              applyMagma(f);
            }
          } else {
            for (const f of aoeEnemies(target.x, target.z, 1.5)) {
              this.dealDamage(caster, f, baseDmg, def.role === 'fighter' ? 'physical' : 'magic', { isCrit: isCritDefault(def.id) || spellCrit() });
              applyMagma(f);
            }
            if (def.id === 'dino_spino') {
              target.status.shredTimer = 5;
              target.status.shredPct = 0.25;
              this.healUnit(caster, 90 * starScale, caster);
            } else if (def.id === 'jungle_saber') {
              caster.shields.push({ amount: Math.round(280 * starScale), remaining: 4 });
              caster.status.hasteTimer = 4;
              caster.status.hastePct = 0.35;
            } else if (def.id === 'toon_zebra') {
              caster.status.untargetableTimer = 0.6;
            } else if (def.id === 'dino_ptera') {
              const ally = lowAllies(1)[0];
              if (ally) this.healUnit(ally, 120 * starScale, caster);
            }
          }
        }
      }
    }
  }

  public step(dt: number = TICK_DT): void {
    if (this.finished) return;
    this.t = round2(this.t + dt);
    this.events = [];

    // Overtime trigger
    if (!this.overtime && this.t >= this.overtimeStartSec) {
      this.overtime = true;
      this.events.push({ type: 'overtime', t: this.t });
    }

    // Spirit energy regen + cooldown ticks
    const spiritRate = this.overtime ? SPIRIT_PER_SEC_OVERTIME : SPIRIT_PER_SEC;
    for (const s of [0, 1] as Side[]) {
      let bonus = 0;
      if (this.hasAug(s, 'aug_s_mana_flow')) bonus += 1.5;
      if (this.arenaModifier === 'mod_spirit_spring') bonus += 2;
      if (this.sides[s].pactBonusRounds > 0) bonus += 15;
      this.spirit[s] = Math.min(MAX_SPIRIT, this.spirit[s] + (spiritRate + bonus) * dt);
      for (const slot of ['Q', 'W', 'E'] as SpellSlot[]) {
        this.cooldowns[s][slot] = Math.max(0, this.cooldowns[s][slot] - dt);
      }
    }

    // Periodic Origin/Element timers
    this.oceanTick += dt;
    if (this.oceanTick >= 2.0) {
      this.oceanTick -= 2.0;
      for (const s of [0, 1] as Side[]) {
        const ot = this.traitTier(s, 'ocean');
        if (ot > 0) {
          const manaGain = ot === 1 ? 6 : ot === 2 ? 11 : 18;
          for (const u of this.units) {
            if (u.side === s && u.alive) u.mana = Math.min(u.maxMana, u.mana + manaGain);
          }
        }
      }
    }

    this.poisonRegenTick += dt;
    if (this.poisonRegenTick >= 1.0) {
      this.poisonRegenTick -= 1.0;
      for (const s of [0, 1] as Side[]) {
        const pt = this.traitTier(s, 'poison');
        if (pt > 0) {
          const pct = pt === 1 ? 0.025 : pt === 2 ? 0.045 : 0.075;
          for (const u of this.units) {
            if (u.side === s && u.alive) this.healUnit(u, u.maxHp * pct);
          }
        }
      }
    }

    // Dino roar at 4s and 12s
    if (this.t >= 4.0) {
      for (const s of [0, 1] as Side[]) {
        if (this.dinoRoar4Done[s]) continue;
        this.dinoRoar4Done[s] = true;
        const dtier = this.traitTier(s, 'dino');
        if (dtier > 0) {
          const hpPct = dtier === 1 ? 0.125 : dtier === 2 ? 0.21 : 0.35;
          const adPct = dtier === 1 ? 0.13 : dtier === 2 ? 0.22 : 0.36;
          this.events.push({ type: 'trait_proc', side: s, traitId: 'dino', label: 'GẦM TIỀN SỬ!', x: 0, z: 0 });
          for (const u of this.units) {
            if (u.side === s && u.alive) {
              const addHp = Math.round(u.maxHp * hpPct);
              u.maxHp += addHp;
              u.hp += addHp;
              u.ad = Math.round(u.ad * (1 + adPct));
              if (dtier >= 2) this.healUnit(u, u.maxHp * (dtier >= 3 ? 0.16 : 0.09));
            }
          }
        }
      }
    }
    if (this.t >= 12.0) {
      for (const s of [0, 1] as Side[]) {
        if (this.dinoRoar12Done[s]) continue;
        this.dinoRoar12Done[s] = true;
        if (this.traitTier(s, 'dino') >= 3) {
          for (const u of this.units) {
            if (u.side === s && u.alive && u.origin === 'dino') {
              for (const f of this.units) {
                if (f.side !== s && f.alive && dist(f.x, f.z, u.x, u.z) <= TILE_SIZE * 1.8) {
                  this.applyCc(f, 'stun', 1.4);
                }
              }
            }
          }
        }
      }
    }

    // Cartoon 4+ pump every 5s
    this.cartoonPumpTick += dt;
    if (this.cartoonPumpTick >= 5.0) {
      this.cartoonPumpTick -= 5.0;
      for (const s of [0, 1] as Side[]) {
        if (this.traitTier(s, 'cartoon') >= 2) {
          const ally = this.units.filter((u) => u.side === s && u.alive)[0];
          if (ally) {
            ally.status.powerUpTimer = Math.max(ally.status.powerUpTimer, 4);
            ally.status.powerUpPct = Math.max(ally.status.powerUpPct, 0.25);
          }
        }
      }
    }

    // PvE Boss Giganotosaurus telegraph roar
    if (this.isPve) {
      const boss = this.units.find((u) => u.isBoss && u.alive);
      if (boss) {
        this.bossRoarTimer -= dt;
        if (this.bossRoarTimer <= 0) {
          this.bossRoarTimer = 6.5;
          const tgId = `tg_boss_${this.uidSeq++}`;
          this.telegraphs.push({
            id: tgId,
            side: 1,
            spellId: 'boss_roar',
            shape: 'circle',
            x: boss.x,
            z: boss.z,
            radius: 2.0,
            length: 4.0,
            dirX: -1,
            dirZ: 0,
            remaining: 1.0,
            duration: 1.0,
            vfxKey: 'px2/telegraphs/boss-roar-wave',
          });
        }
      }
    }

    // Update telegraphs
    for (let i = this.telegraphs.length - 1; i >= 0; i--) {
      const tg = this.telegraphs[i];
      tg.remaining -= dt;
      if (tg.remaining <= 0) {
        this.telegraphs.splice(i, 1);
        this.detonateTelegraph(tg);
      }
    }

    // Update persistent zones (Curse Rift)
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const zn = this.zones[i];
      zn.remaining -= dt;
      zn.tickTimer -= dt;
      if (zn.tickTimer <= 0) {
        zn.tickTimer = 0.5;
        for (const u of this.units) {
          if (u.side !== zn.side && u.alive && pointInShape(u.x, u.z, zn.x, zn.z, 'line', zn.radius, zn.length, 1, 0)) {
            this.dealDamage(null, u, zn.dps * 0.5, 'magic', { fromTamerSpell: true });
            u.status.weakenTimer = Math.max(u.status.weakenTimer, 0.7);
            u.status.weakenPct = Math.max(u.status.weakenPct, 0.35);
            u.status.grievousTimer = Math.max(u.status.grievousTimer, 0.7);
            u.status.grievousPct = Math.max(u.status.grievousPct, 0.6);
          }
        }
      }
      if (zn.remaining <= 0) this.zones.splice(i, 1);
    }

    // Update units
    for (const u of this.units) {
      // Handle revives
      if (!u.alive) {
        if (u.phoenixReviveTimer > 0) {
          u.phoenixReviveTimer -= dt;
          if (u.phoenixReviveTimer <= 0) {
            u.alive = true;
            u.hp = Math.round(u.maxHp * (u.star === 1 ? 0.55 : u.star === 2 ? 0.75 : 1));
            u.animState = 0;
          }
        } else if (u.cartoonReviveTimer > 0) {
          u.cartoonReviveTimer -= dt;
          if (u.cartoonReviveTimer <= 0) {
            u.alive = true;
            u.hp = Math.round(u.maxHp * 0.35);
            u.animState = 0;
            for (const f of this.units) {
              if (f.side !== u.side && f.alive && dist(f.x, f.z, u.x, u.z) <= TILE_SIZE * 1.8) {
                this.dealDamage(u, f, 280, 'magic', { element: u.element });
              }
            }
          }
        }
        continue;
      }

      // Tick status durations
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
      st.aegisParryWindow = Math.max(0, st.aegisParryWindow - dt);
      st.qDebuffTimer = Math.max(0, st.qDebuffTimer - dt);

      // Tick shields
      for (let i = u.shields.length - 1; i >= 0; i--) {
        u.shields[i].remaining -= dt;
        if (u.shields[i].remaining <= 0) u.shields.splice(i, 1);
      }

      // DoTs
      if (st.burnTimer > 0) {
        st.burnTimer -= dt;
        this.dealDamage(null, u, u.maxHp * st.burnDpsPct * dt, 'true', { fromTamerSpell: true });
        if (!u.alive) continue;
      }
      if (st.poisonTimer > 0 && st.poisonStacks > 0) {
        st.poisonTimer -= dt;
        this.dealDamage(null, u, st.poisonStacks * st.poisonDpsPerStack * dt, 'magic', { fromTamerSpell: true });
        if (!u.alive) continue;
      }

      // Item passive ticks
      if (u.hasSunfire) {
        u.sunfireTick -= dt;
        if (u.sunfireTick <= 0) {
          u.sunfireTick = 1.0;
          const near = this.findNearestEnemy(u);
          if (near && dist(near.x, near.z, u.x, u.z) <= TILE_SIZE * 2.2) {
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

      // Gravity well pull
      if (u.gravityTimer > 0) {
        u.gravityTimer -= dt;
        const dx = u.gravityX - u.x;
        const dz = u.gravityZ - u.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.2) {
          const pull = Math.min(d, 3.6 * dt);
          u.x = clampWorldX(u.x + (dx / d) * pull);
          u.z = clampWorldZ(u.z + (dz / d) * pull);
        }
      }

      if (u.animTimer > 0) {
        u.animTimer -= dt;
        if (u.animTimer <= 0) u.animState = 0;
      }

      // CC check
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

      const d = dist(u.x, u.z, target.x, target.z);
      if (d > u.range) {
        // Move toward target + soft separation so units never stack identically
        const speedMult = this.overtime ? 1.6 : st.hasteTimer > 0 ? 1.25 : 1.0;
        const slowMult = st.chillTimer > 0 ? 1 - st.chillPct * 0.5 : 1.0;
        const stepLen = u.moveSpeed * speedMult * slowMult * dt;
        let vx = (target.x - u.x) / Math.max(0.01, d);
        let vz = (target.z - u.z) / Math.max(0.01, d);

        for (const other of this.units) {
          if (other === u || !other.alive) continue;
          const odx = u.x - other.x;
          const odz = u.z - other.z;
          const od = Math.hypot(odx, odz);
          if (od > 0.001 && od < 0.95) {
            const push = (0.95 - od) * 0.9;
            vx += (odx / od) * push;
            vz += (odz / od) * push;
          }
        }
        const vl = Math.hypot(vx, vz) || 1;
        u.x = clampWorldX(u.x + (vx / vl) * stepLen);
        u.z = clampWorldZ(u.z + (vz / vl) * stepLen);
        u.yaw = Math.atan2(target.x - u.x, target.z - u.z);
        u.animState = 1;
      } else {
        // Attack or Cast
        let effAs = u.baseAs;
        if (u.hasRageblade) effAs *= 1 + u.ragebladeStacks * 0.04;
        if (st.hasteTimer > 0) effAs *= 1 + st.hastePct;
        if (st.chillTimer > 0) effAs *= Math.max(0.35, 1 - st.chillPct);
        if (this.overtime) effAs *= 2.0;

        u.attackCooldown -= dt;
        if (u.mana >= u.maxMana && st.silence <= 0) {
          this.castUnitSkill(u, target);
          u.attackCooldown = 1 / Math.max(0.35, effAs);
        } else if (u.attackCooldown <= 0) {
          this.performBasicAttack(u, target);
          u.attackCooldown = 1 / Math.max(0.35, effAs);
        }
      }
    }

    // Check victory condition
    const p1Alive = this.units.filter((u) => u.side === 0 && (u.alive || u.phoenixReviveTimer > 0 || u.cartoonReviveTimer > 0));
    const p2Alive = this.units.filter((u) => u.side === 1 && (u.alive || u.phoenixReviveTimer > 0 || u.cartoonReviveTimer > 0));

    if (p1Alive.length === 0 || p2Alive.length === 0 || this.t >= COMBAT_MAX_SEC) {
      this.finishCombat(p1Alive, p2Alive);
    }
  }

  private finishCombat(p1Alive: SimUnit[], p2Alive: SimUnit[]): void {
    this.finished = true;
    let winnerSide: Side | 'draw' = 'draw';
    if (p1Alive.length > 0 && p2Alive.length === 0) winnerSide = 0;
    else if (p2Alive.length > 0 && p1Alive.length === 0) winnerSide = 1;

    const dmgFromP1 = p1Alive.reduce((s, u) => s + unitSurvivorDamage(u.cost, u.star, u.isSummon), 0);
    const dmgFromP2 = p2Alive.reduce((s, u) => s + unitSurvivorDamage(u.cost, u.star, u.isSummon), 0);

    const bossUnit = this.units.find((u) => u.isBoss);
    this.result = {
      winnerSide,
      durationSec: this.t,
      survivorsP1: p1Alive.length,
      survivorsP2: p2Alive.length,
      survivorDmgP1: dmgFromP1,
      survivorDmgP2: dmgFromP2,
      pveCleared: this.isPve ? p2Alive.length === 0 : undefined,
      pveBossSlain: this.isPve && bossUnit ? !bossUnit.alive : false,
      damageMeter: this.units.map((u) => ({ ...u.meter })).sort((a, b) => b.physical + b.magic + b.trueDmg - (a.physical + a.magic + a.trueDmg)),
      perfectParries: [...this.perfectParries] as [number, number],
      spellsCast: [...this.spellsCast] as [number, number],
    };

    this.events.push({
      type: 'round_end',
      winnerSide,
      damage: [dmgFromP2, dmgFromP1],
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
        u.side,
        u.defId,
        u.star,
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
      ];
    });

    return {
      t: this.t,
      overtime: this.overtime,
      isPve: this.isPve,
      spirit: [Math.round(this.spirit[0]), Math.round(this.spirit[1])],
      cooldowns: [
        { Q: round2(this.cooldowns[0].Q), W: round2(this.cooldowns[0].W), E: round2(this.cooldowns[0].E) },
        { Q: round2(this.cooldowns[1].Q), W: round2(this.cooldowns[1].W), E: round2(this.cooldowns[1].E) },
      ],
      units: unitTuples,
      telegraphs: this.telegraphs.map((t) => ({ ...t, remaining: round2(t.remaining) })),
      events: this.events,
      damageMeter: this.units
        .filter((u) => !u.isSummon)
        .map((u) => ({ ...u.meter }))
        .sort((a, b) => b.physical + b.magic + b.trueDmg - (a.physical + a.magic + a.trueDmg))
        .slice(0, 14),
    };
  }
}

function isCritDefault(defId: string): boolean {
  return defId === 'toon_zebra';
}
