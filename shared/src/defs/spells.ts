export type SpellSlot = 'Q' | 'W' | 'E';
export type SpellId =
  | 'spell_q_meteor'
  | 'spell_q_blizzard'
  | 'spell_q_cross_thunder'
  | 'spell_w_aegis'
  | 'spell_w_cleanse'
  | 'spell_w_rescue'
  | 'spell_e_gravity'
  | 'spell_e_warhorn'
  | 'spell_e_curse_rift';

export type SpellShape = 'circle' | 'cross' | 'cone' | 'line' | 'ally';

export interface TamerSpellDef {
  id: SpellId;
  slot: SpellSlot;
  code: string; // Q1, W1, E1...
  name: string;
  cost: number;
  cooldown: number;
  delay: number; // telegraph delay seconds
  shape: SpellShape;
  radius: number; // tiles
  length?: number; // for line/cone/cross
  color: string;
  icon: string;
  summary: string;
  telegraphVfx: string | null;
  impactVfx: string;
  sfx: string;
}

export const SPELL_DEFS: Record<SpellId, TamerSpellDef> = {
  spell_q_meteor: {
    id: 'spell_q_meteor',
    slot: 'Q',
    code: 'Q1',
    name: 'Thiên Thạch Viêm Long',
    cost: 35,
    cooldown: 9,
    delay: 1.05,
    shape: 'circle',
    radius: 1.8,
    color: '#f97316',
    icon: '☄️',
    summary: 'Giáng thiên thạch gây 285 ST phép + 10% MaxHP, Thiêu Đốt 3s & hất tung 0.5s.',
    telegraphVfx: 'px2/telegraphs/meteor-shadow',
    impactVfx: 'px2/fire/meteor-strike',
    sfx: 'sfx_meteor',
  },
  spell_q_blizzard: {
    id: 'spell_q_blizzard',
    slot: 'Q',
    code: 'Q2',
    name: 'Bão Tuyết Ngưng Đọng',
    cost: 30,
    cooldown: 8,
    delay: 0.9,
    shape: 'circle',
    radius: 2.0,
    color: '#38bdf8',
    icon: '🌨️',
    summary: 'Gây 110 ST phép Băng, Đóng Băng 0.9s và chậm -32% Tốc Đánh trong 2.5s.',
    telegraphVfx: 'px2/telegraphs/aoe-circle-warn',
    impactVfx: 'px2/ice/blizzard',
    sfx: 'sfx_storm',
  },
  spell_q_cross_thunder: {
    id: 'spell_q_cross_thunder',
    slot: 'Q',
    code: 'Q3',
    name: 'Thập Tự Lôi Phạt',
    cost: 32,
    cooldown: 8,
    delay: 0.85,
    shape: 'cross',
    radius: 0.75,
    length: 5.0,
    color: '#facc15',
    icon: '⚡',
    summary: 'Chữ thập 5×1: Phá sạch 100% Khiên trước khi gây 245 ST Lôi & Câm Lặng 1.2s.',
    telegraphVfx: 'px2/telegraphs/aoe-cross-warn',
    impactVfx: 'px2/lightning/thunderclap',
    sfx: 'sfx_shield_break',
  },
  spell_w_aegis: {
    id: 'spell_w_aegis',
    slot: 'W',
    code: 'W1',
    name: 'Thánh Khiên Hộ Mệnh',
    cost: 28,
    cooldown: 9,
    delay: 0.1,
    shape: 'circle',
    radius: 2.0,
    color: '#fde047',
    icon: '🛡️',
    summary: 'Tức thì tạo khiên 300 + 8% MaxHP (3s), giảm 40% ST Phép Q. Đỡ trúng Q = Phản Đòn (+15 Linh Lực)!',
    telegraphVfx: null,
    impactVfx: 'px2/holy/aegis-ward',
    sfx: 'sfx_shield_up',
  },
  spell_w_cleanse: {
    id: 'spell_w_cleanse',
    slot: 'W',
    code: 'W2',
    name: 'Suối Nguồn Thanh Tẩy',
    cost: 26,
    cooldown: 8,
    delay: 0.1,
    shape: 'circle',
    radius: 2.2,
    color: '#34d399',
    icon: '💧',
    summary: 'Tức thì xóa mọi khống chế/độc/cháy, hồi 260 HP. Giải trúng Q = Phản Đòn (+15 Linh Lực)!',
    telegraphVfx: null,
    impactVfx: 'px2/holy/healing-circle',
    sfx: 'sfx_sync',
  },
  spell_w_rescue: {
    id: 'spell_w_rescue',
    slot: 'W',
    code: 'W3',
    name: 'Dịch Chuyển Cứu Thú',
    cost: 25,
    cooldown: 7,
    delay: 0.1,
    shape: 'ally',
    radius: 1.2,
    color: '#38bdf8',
    icon: '🌀',
    summary: 'Tức thì kéo 1 đồng minh về tuyến sau an toàn, hồi 340 HP, khiên 220 (2.5s), +25 Mana & né mục tiêu 1s.',
    telegraphVfx: null,
    impactVfx: 'px2/arcane/teleport-in',
    sfx: 'sfx_sync',
  },
  spell_e_gravity: {
    id: 'spell_e_gravity',
    slot: 'E',
    code: 'E1',
    name: 'Hố Đen Trọng Lực',
    cost: 34,
    cooldown: 12,
    delay: 0.95,
    shape: 'circle',
    radius: 2.2,
    color: '#8b5cf6',
    icon: '🕳️',
    summary: 'Hút toàn bộ địch về tâm trong 1.2s, chậm 50% & giảm 20% Giáp/KP (3s).',
    telegraphVfx: 'px2/telegraphs/aoe-circle-loop',
    impactVfx: 'px2/arcane/gravity-well',
    sfx: 'sfx_stomp',
  },
  spell_e_warhorn: {
    id: 'spell_e_warhorn',
    slot: 'E',
    code: 'E2',
    name: 'Kèn Hiệu Cuồng Chiến',
    cost: 30,
    cooldown: 11,
    delay: 0.6,
    shape: 'cone',
    radius: 2.6,
    length: 4.0,
    color: '#f59e0b',
    icon: '📯',
    summary: 'Ban đồng minh trong quạt +40% Tốc Đánh, +20% STVL/AP & +20 Mana (4.5s).',
    telegraphVfx: 'px2/telegraphs/aoe-cone-warn',
    impactVfx: 'px2/status/power-up-aura',
    sfx: 'sfx_rally',
  },
  spell_e_curse_rift: {
    id: 'spell_e_curse_rift',
    slot: 'E',
    code: 'E3',
    name: 'Vết Nứt Hắc Ám',
    cost: 30,
    cooldown: 10,
    delay: 0.9,
    shape: 'line',
    radius: 0.85,
    length: 6.0,
    color: '#a855f7',
    icon: '🌌',
    summary: 'Vết nứt 1×6 trong 4.5s: địch -35% ST gây ra, -60% hồi máu & 55 ST phép/s.',
    telegraphVfx: 'px2/telegraphs/aoe-line-warn',
    impactVfx: 'px2/shadow/void-rift',
    sfx: 'sfx_sync',
  },
};

export const SPELLS_BY_SLOT: Record<SpellSlot, SpellId[]> = {
  Q: ['spell_q_meteor', 'spell_q_blizzard', 'spell_q_cross_thunder'],
  W: ['spell_w_aegis', 'spell_w_cleanse', 'spell_w_rescue'],
  E: ['spell_e_gravity', 'spell_e_warhorn', 'spell_e_curse_rift'],
};

export const DEFAULT_SPELLS: Record<SpellSlot, SpellId> = {
  Q: 'spell_q_meteor',
  W: 'spell_w_aegis',
  E: 'spell_e_gravity',
};

export const ALL_SPELL_IDS: SpellId[] = Object.keys(SPELL_DEFS) as SpellId[];
