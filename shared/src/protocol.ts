import type { ElementalHexTile, ElementId, OriginId } from './constants.js';
import type { ArenaModifierId } from './defs/arenaModifiers.js';
import type { AugmentId } from './defs/augments.js';
import type { ItemId } from './defs/items.js';

export type GameMode = 'solo' | 'coop';
export type GamePhase =
  | 'lobby'
  | 'augment'
  | 'prep'
  | 'combat'
  | 'round_result'
  | 'victory_final'
  | 'game_over';
export type Side = 0 | 1;

export interface OwnedUnit {
  uid: string;
  defId: string;
  star: 1 | 2 | 3;
  location: 'board' | 'bench';
  col: number; // 0..9 (ally prep row 5..9)
  row: number; // 5..9 on board
  benchIndex: number; // 0..11 on bench
  items: ItemId[];
}

export interface PreviewEnemyUnit {
  uid: string;
  defId: string;
  star: 1 | 2 | 3;
  col: number; // 0..9
  row: number; // 0..4
  isBoss: boolean;
  items: ItemId[];
}

export interface ShopSlot {
  defId: string | null;
  bought: boolean;
}

export interface PlayerMatchStats {
  levelsWon: number;
  levelsLost: number;
  maxStreak: number;
  evolutions2Star: number;
  evolutions3Star: number;
  bossesSlain: number;
  goldGifted: number;
  used2Colossi: boolean;
  droppedBelow25AtLevel: number | null;
  survivedLowHpLevels: number;
  hitTrait6: boolean;
  totalDamageDealt: number;
  unitDamageTotals: Record<
    string,
    { defId: string; star: 1 | 2 | 3; physical: number; magic: number; trueDmg: number; kills: number }
  >;
  achievements: string[];
}

export interface PlayerPublicState {
  side: Side;
  active: boolean;
  name: string;
  avatarId: string;
  connected: boolean;
  hp: number;
  maxHp: number;
  gold: number;
  interest: number;
  streak: number;
  level: number;
  xp: number;
  xpReq: number;
  usedBoardSlots: number;
  maxBoardSlots: number;
  ready: boolean;
  shopLocked: boolean;
  freeRolls: number;
  augments: AugmentId[];
  emblemTrait: (OriginId | ElementId) | null;
  board: OwnedUnit[];
  bench: OwnedUnit[];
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

export type CombatEndReason = 'enemies_eliminated' | 'allies_eliminated' | 'timeout';

export interface RoundResultSummary {
  level: number;
  winnerSide: 0 | 1 | 'draw'; // 0 = Ally win, 1 = Enemy win
  endReason: CombatEndReason;
  survivingAllies: number;
  survivingEnemies: number;
  damageTaken: number;
  hpHealed: number;
  isBoss: boolean;
  isFinalBoss?: boolean;
  rewardsNote?: string;
}

export interface MatchSummary {
  mode: GameMode;
  reachedLevel: number;
  bossesSlain: number;
  durationSec: number;
  arenaModifier: ArenaModifierId;
  victoryFinal: boolean;
  jointTraits: Array<{ id: OriginId | ElementId; count: number; tier: 0 | 1 | 2 | 3 }>;
  mvp: {
    side: Side;
    defId: string;
    star: 1 | 2 | 3;
    totalDamage: number;
    kills: number;
  } | null;
  players: [
    {
      active: boolean;
      name: string;
      avatarId: string;
      totalDamage: number;
      finalTraits: Array<{ id: OriginId | ElementId; count: number; tier: 0 | 1 | 2 | 3 }>;
      finalBoard: OwnedUnit[];
      augments: AugmentId[];
      stats: PlayerMatchStats;
    },
    {
      active: boolean;
      name: string;
      avatarId: string;
      totalDamage: number;
      finalTraits: Array<{ id: OriginId | ElementId; count: number; tier: 0 | 1 | 2 | 3 }>;
      finalBoard: OwnedUnit[];
      augments: AugmentId[];
      stats: PlayerMatchStats;
    },
  ];
}

export interface MonsterUnlockCheck {
  label: string;
  current: number;
  target: number;
  done: boolean;
}

export interface MonsterUnlockStatus {
  id: string;
  unlocked: boolean;
  checks: MonsterUnlockCheck[];
}

export interface MonsterUnlocksSnapshot {
  unlockedIds: string[];
  maxWaveCleared: number;
  teamTotalKills: number;
  teamThreeStarsCreated: number;
  teamCombinedItemsEquipped: number;
  maxPlayerLevel: number;
  activeTraitCount: number;
  hasMaxTierTrait: boolean;
  monsters: MonsterUnlockStatus[];
}

export interface RoomStateSnapshot {
  roomId: string;
  mode: GameMode;
  phase: GamePhase;
  level: number; // Endless level: 1, 2, 3, ...
  teamHp: number;
  teamMaxHp: number;
  isBossLevel: boolean;
  isFinalBoss: boolean;
  endlessUnlocked: boolean;
  matchEpoch: number;
  bossTitle: string | null;
  bossesSlain: number;
  arenaModifier: ArenaModifierId;
  elementalHexes: ElementalHexTile[];
  nextEnemyWave: PreviewEnemyUnit[];
  phaseEndsAt: number;
  phaseDurationSec: number;
  players: [PlayerPublicState, PlayerPublicState];
  lastRoundSummary: RoundResultSummary | null;
  matchSummary: MatchSummary | null;
  monsterUnlocks: MonsterUnlocksSnapshot;
  poolRemaining: number;
  mySide: Side;
}

/**
 * Compact combat unit tuple for 10 Hz delta streaming:
 * [0:uid, 1:team(0=ally,1=enemy), 2:ownerSide(0=P1,1=P2,2=Enemy), 3:defId, 4:star,
 *  5:col, 6:row, 7:x, 8:z, 9:yaw, 10:hp, 11:maxHp, 12:shield, 13:mana, 14:maxMana,
 *  15:animState, 16:flags, 17:items, 18:isSummon, 19:isBoss]
 */
export type UnitTuple = [
  string, // 0: uid
  0 | 1, // 1: team (0=ally, 1=enemy)
  0 | 1 | 2, // 2: ownerSide (0=P1, 1=P2, 2=Enemy)
  string, // 3: defId
  1 | 2 | 3, // 4: star
  number, // 5: col (0..7)
  number, // 6: row (0..7)
  number, // 7: x
  number, // 8: z
  number, // 9: yaw (rad)
  number, // 10: hp
  number, // 11: maxHp
  number, // 12: shield
  number, // 13: mana
  number, // 14: maxMana
  0 | 1 | 2 | 3 | 4 | 5, // 15: animState
  number, // 16: status flags bitmask
  ItemId[], // 17: items
  0 | 1, // 18: isSummon
  0 | 1, // 19: isBoss
];

export const UNIT_FLAG = {
  STUN: 1,
  FREEZE: 2,
  SILENCE: 4,
  BURN: 8,
  POISON: 16,
  CHILL: 32,
  TAUNT: 64,
  HASTE: 128,
  POLYMORPH: 256,
  UNTARGETABLE: 512,
  POWERUP: 1024,
} as const;

export interface DamageMeterEntry {
  uid: string;
  defId: string;
  star: 1 | 2 | 3;
  team: 0 | 1;
  ownerSide: 0 | 1 | 2;
  physical: number;
  magic: number;
  trueDmg: number;
  healing: number;
  shielded: number;
  kills: number;
  isSummon: boolean;
}

export type CombatEvent =
  | { type: 'attack'; fromUid: string; toUid: string; element: ElementId; ranged: boolean; projectileVfx?: string; x: number; z: number; tx: number; tz: number }
  | { type: 'cast_skill'; uid: string; team: 0 | 1; defId: string; star: 1 | 2 | 3; skillName: string; element: ElementId; vfx: string; x: number; z: number; tx: number; tz: number }
  | { type: 'boss_stomp_warn'; x: number; z: number; radiusHex: number; delay: number }
  | { type: 'boss_stomp_hit'; x: number; z: number; radiusHex: number }
  | { type: 'damage_pop'; targetUid?: string; x: number; z: number; amount: number; kind: 'physical' | 'magic' | 'true' | 'heal' | 'shield'; crit: boolean; counter: boolean }
  | { type: 'death'; uid: string; team: 0 | 1; x: number; z: number; isSummon: boolean; isBoss: boolean }
  | { type: 'trait_proc'; team: 0 | 1; traitId: OriginId | ElementId; label: string; x: number; z: number }
  | { type: 'overtime'; t: number }
  | { type: 'loot_drop'; x: number; z: number; kind: 'sigil' | 'item' | 'gold' }
  | { type: 'star_up'; side: Side; uid: string; defId: string; star: 2 | 3; evolved: boolean; x: number; z: number; onBench: boolean }
  | { type: 'evolve'; side: Side; defId: string; name: string; star: 2 | 3; oldModel: string; newModel: string; x: number; z: number }
  | { type: 'unit_sold'; side: Side; x: number; z: number; gold: number }
  | { type: 'gold_gift'; fromSide: Side; toSide: Side; amount: number }
  | { type: 'hex_ping'; side: Side; col: number; row: number; x: number; z: number; label: string; kind: 'assist' | 'target' | 'position' }
  | { type: 'apex_arrival'; side: Side; defId: string; name: string; star: 1 | 2 | 3; x: number; z: number; isTwoSlot: boolean; cost?: 7 | 9 }
  | { type: 'monster_unlocked'; defId: string; name: string; subtitle: string; unlockedCount: number; totalMonsters: number }
  | { type: 'team_synergy_max'; traitId: OriginId | ElementId; label: string }
  | { type: 'round_end'; winnerSide: 0 | 1 | 'draw'; damageTaken: number; endReason?: CombatEndReason };

export interface CombatFrameSnapshot {
  t: number;
  level: number;
  overtime: boolean;
  isBossLevel: boolean;
  units: UnitTuple[];
  events: CombatEvent[];
  damageMeter?: DamageMeterEntry[];
}

// Client -> Server messages
export type ClientMsg =
  | { type: 'hello'; roomId?: string; sessionToken?: string; name?: string; avatarId?: string; create?: GameMode }
  | { type: 'update_profile'; name?: string; avatarId?: string }
  | { type: 'toggle_ready' }
  | { type: 'start_solo' }
  | { type: 'create_coop' }
  | { type: 'buy_shop'; index: number }
  | { type: 'roll_shop' }
  | { type: 'toggle_shop_lock' }
  | { type: 'buy_xp' }
  | { type: 'move_unit'; uid: string; toLocation: 'board' | 'bench'; col?: number; row?: number; benchIndex?: number }
  | { type: 'sell_unit'; uid: string }
  | { type: 'equip_item'; itemIndex: number; uid: string }
  | { type: 'use_remover'; uid: string }
  | { type: 'pick_augment'; augmentId: AugmentId }
  | { type: 'reroll_augment' }
  | { type: 'send_gold'; amount: 10 | 25 }
  | { type: 'send_emote'; emoteId: string }
  | { type: 'ping_hex'; col: number; row: number; kind?: 'assist' | 'target' | 'position' }
  | { type: 'continue_endless' }
  | { type: 'leave_match' }
  | { type: 'rematch' };

// Server -> Client messages
export type ServerMsg =
  | { type: 'welcome'; roomId: string; sessionToken: string; mySide: Side }
  | { type: 'state'; state: RoomStateSnapshot }
  | { type: 'shop_delta'; shop: ShopSlot[]; gold: number; interest: number; freeRolls: number; shopLocked: boolean }
  | { type: 'combat'; frame: CombatFrameSnapshot }
  | { type: 'event'; event: CombatEvent }
  | { type: 'error'; message: string; code?: string }
  | { type: 'room_closed'; reason: string };
