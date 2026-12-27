import type { ElementId, OriginId } from './constants.js';
import type { ArenaModifierId } from './defs/arenaModifiers.js';
import type { AugmentId } from './defs/augments.js';
import type { ItemId } from './defs/items.js';
import type { SpellId, SpellShape, SpellSlot } from './defs/spells.js';

export type GamePhase = 'lobby' | 'augment' | 'prep' | 'combat' | 'round_result' | 'game_over';
export type BotDifficulty = 'novice' | 'tactical' | 'master';
export type Side = 0 | 1;

export interface OwnedUnit {
  uid: string;
  defId: string;
  star: 1 | 2 | 3;
  location: 'board' | 'bench';
  col: number; // 0..3 for P1, 4..7 for P2 (relative slot)
  row: number; // 0..5
  benchIndex: number; // 0..7
  items: ItemId[];
}

export interface ShopSlot {
  defId: string | null;
  bought: boolean;
}

export interface PlayerPublicState {
  side: Side;
  name: string;
  avatarId: string;
  isBot: boolean;
  botDifficulty?: BotDifficulty;
  connected: boolean;
  hp: number;
  maxHp: number;
  gold: number;
  interest: number;
  streak: number; // positive = win streak, negative = loss streak
  level: number;
  xp: number;
  xpReq: number;
  maxBoardUnits: number;
  boardUnits: number;
  ready: boolean;
  shopLocked: boolean;
  freeRolls: number;
  augments: AugmentId[];
  emblemTrait: (OriginId | ElementId) | null;
  spells: Record<SpellSlot, SpellId>;
  spirit: number;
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

export interface PlayerMatchStats {
  roundsWon: number;
  roundsLost: number;
  maxStreak: number;
  evolutions2Star: number;
  evolutions3Star: number;
  perfectParries: number;
  spellsCast: number;
  pveBossSlain: boolean;
  droppedBelow25: boolean;
  hitTrait6: boolean;
  unitDamageTotals: Record<string, { defId: string; star: 1 | 2 | 3; physical: number; magic: number; trueDmg: number; kills: number }>;
  achievements: string[];
}

export interface ChatEntry {
  id: string;
  sender: string;
  side: Side | 'system';
  text: string;
  at: number;
}

export interface RoomStateSnapshot {
  roomId: string;
  mode: 'pvp' | 'solo';
  phase: GamePhase;
  round: number;
  isPveRound: boolean;
  isSuddenDeath: boolean;
  arenaModifier: ArenaModifierId;
  phaseEndsAt: number; // server timestamp ms
  phaseDurationSec: number;
  players: [PlayerPublicState, PlayerPublicState];
  winnerSide: Side | null;
  lastRoundSummary: RoundResultSummary | null;
  matchSummary: MatchSummary | null;
  chat: ChatEntry[];
  poolRemaining: number;
  mySide: Side;
}

export interface RoundResultSummary {
  round: number;
  winnerSide: Side | 'draw';
  damageDealt: [number, number];
  isPve: boolean;
  pveCleared?: [boolean, boolean];
  rewardsNote?: string;
}

export interface MatchSummary {
  winnerSide: Side;
  totalRounds: number;
  durationSec: number;
  arenaModifier: ArenaModifierId;
  mvp: {
    side: Side;
    defId: string;
    star: 1 | 2 | 3;
    totalDamage: number;
    kills: number;
  } | null;
  players: [
    {
      name: string;
      avatarId: string;
      hp: number;
      finalTraits: Array<{ id: OriginId | ElementId; count: number; tier: 0 | 1 | 2 | 3 }>;
      finalBoard: OwnedUnit[];
      augments: AugmentId[];
      stats: PlayerMatchStats;
    },
    {
      name: string;
      avatarId: string;
      hp: number;
      finalTraits: Array<{ id: OriginId | ElementId; count: number; tier: 0 | 1 | 2 | 3 }>;
      finalBoard: OwnedUnit[];
      augments: AugmentId[];
      stats: PlayerMatchStats;
    },
  ];
}

/**
 * Compact combat unit tuple for 10 Hz delta streaming:
 * [uid, side, defId, star, x, z, yaw, hp, maxHp, shield, mana, maxMana, animState, flags, items, isSummon]
 * animState: 0=idle, 1=move, 2=attack, 3=cast, 4=hurt, 5=dead
 * flags bitmask: 1=stun, 2=freeze, 4=silence, 8=burn, 16=poison, 32=chill, 64=taunt, 128=haste, 256=polymorph, 512=untargetable, 1024=powerup
 */
export type UnitTuple = [
  string, // 0: uid
  Side, // 1: side
  string, // 2: defId
  1 | 2 | 3, // 3: star
  number, // 4: x (world X, rounded 2 dec)
  number, // 5: z (world Z, rounded 2 dec)
  number, // 6: yaw (rad, rounded 2 dec)
  number, // 7: hp
  number, // 8: maxHp
  number, // 9: shield
  number, // 10: mana
  number, // 11: maxMana
  0 | 1 | 2 | 3 | 4 | 5, // 12: animState
  number, // 13: status flags bitmask
  ItemId[], // 14: items
  0 | 1, // 15: isSummon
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

export interface ActiveTelegraph {
  id: string;
  side: Side;
  spellId: SpellId | 'boss_roar' | 'cataclysm_aftershock';
  shape: SpellShape;
  x: number;
  z: number;
  radius: number;
  length: number;
  dirX: number;
  dirZ: number;
  remaining: number;
  duration: number;
  vfxKey: string;
}

export interface DamageMeterEntry {
  uid: string;
  defId: string;
  star: 1 | 2 | 3;
  side: Side;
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
  | { type: 'cast_skill'; uid: string; side: Side; defId: string; skillName: string; element: ElementId; vfx: string; x: number; z: number; tx: number; tz: number }
  | { type: 'spell_telegraph'; id: string; side: Side; spellId: SpellId | 'boss_roar' | 'cataclysm_aftershock'; x: number; z: number; shape: SpellShape; radius: number; delay: number; vfx: string }
  | { type: 'spell_impact'; side: Side; spellId: SpellId | 'boss_roar' | 'cataclysm_aftershock'; x: number; z: number; radius: number; vfx: string; color: string; sfx: string }
  | { type: 'perfect_parry'; side: Side; x: number; z: number; bonusSpirit: number; spellCode: string }
  | { type: 'damage_pop'; x: number; z: number; amount: number; kind: 'physical' | 'magic' | 'true' | 'heal' | 'shield'; crit: boolean; counter: boolean }
  | { type: 'death'; uid: string; side: Side; x: number; z: number; isSummon: boolean }
  | { type: 'trait_proc'; side: Side; traitId: OriginId | ElementId; label: string; x: number; z: number }
  | { type: 'overtime'; t: number }
  | { type: 'loot_drop'; side: Side; x: number; z: number; kind: 'sigil' | 'item' | 'gold' }
  | { type: 'star_up'; side: Side; uid: string; defId: string; star: 2 | 3; evolved: boolean; x: number; z: number }
  | { type: 'evolve'; side: Side; defId: string; name: string; star: 2 | 3; oldModel: string; newModel: string; x: number; z: number }
  | { type: 'round_end'; winnerSide: Side | 'draw'; damage: [number, number] };

export interface CombatFrameSnapshot {
  t: number;
  overtime: boolean;
  isPve: boolean;
  spirit: [number, number];
  cooldowns: [Record<SpellSlot, number>, Record<SpellSlot, number>];
  units: UnitTuple[];
  telegraphs: ActiveTelegraph[];
  events: CombatEvent[];
  damageMeter: DamageMeterEntry[];
  chestOpened?: [boolean, boolean];
}

// Client -> Server messages
export type ClientMsg =
  | { type: 'hello'; roomId?: string; sessionToken?: string; name?: string; avatarId?: string; create?: 'pvp' | 'solo'; botDifficulty?: BotDifficulty }
  | { type: 'update_profile'; name?: string; avatarId?: string }
  | { type: 'toggle_ready' }
  | { type: 'start_solo'; botDifficulty: BotDifficulty }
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
  | { type: 'set_spell'; slot: SpellSlot; spellId: SpellId }
  | { type: 'cast_spell'; slot: SpellSlot; x: number; z: number; targetUid?: string }
  | { type: 'send_emote'; emoteId: string }
  | { type: 'send_chat'; text: string }
  | { type: 'rematch' };

// Server -> Client messages
export type ServerMsg =
  | { type: 'welcome'; roomId: string; sessionToken: string; mySide: Side }
  | { type: 'state'; state: RoomStateSnapshot }
  | { type: 'combat'; frame: CombatFrameSnapshot }
  | { type: 'event'; event: CombatEvent }
  | { type: 'error'; message: string; code?: string }
  | { type: 'room_closed'; reason: string };
