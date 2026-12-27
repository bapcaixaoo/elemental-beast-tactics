export type SigilId =
  | 'sigil_fire'
  | 'sigil_ice'
  | 'sigil_lightning'
  | 'sigil_poison'
  | 'sigil_shadow'
  | 'sigil_holy';

export type CombinedItemId =
  | 'item_frostfire_blades'
  | 'item_storm_rageblade'
  | 'item_magma_venom_staff'
  | 'item_tyrant_bloodblade'
  | 'item_sunfire_aegis'
  | 'item_static_buckler'
  | 'item_elderwood_heart'
  | 'item_frostveil_cloak'
  | 'item_holy_glacier_plate'
  | 'item_tempest_scepter'
  | 'item_shadowvolt_daggers'
  | 'item_seraph_wings'
  | 'item_soulbane_orb'
  | 'item_revival_chalice'
  | 'item_yinyang_crown';

export type ItemId = SigilId | CombinedItemId;

export interface ItemStats {
  ad?: number;
  hp?: number;
  as?: number; // bonus ratio e.g. 0.15 = +15%
  ap?: number;
  crit?: number; // bonus ratio e.g. 0.15 = +15%
  armor?: number;
  mr?: number;
  lifesteal?: number;
  startMana?: number;
  adPct?: number;
  dmgAmp?: number;
}

export interface ItemDef {
  id: ItemId;
  name: string;
  isCombined: boolean;
  recipe?: [SigilId, SigilId];
  color: string;
  icon: string;
  stats: ItemStats;
  statsLabel: string;
  passive?: string;
}

export const SIGIL_IDS: SigilId[] = [
  'sigil_fire',
  'sigil_ice',
  'sigil_lightning',
  'sigil_poison',
  'sigil_shadow',
  'sigil_holy',
];

export const ITEM_DEFS: Record<ItemId, ItemDef> = {
  // 6 Base Sigils
  sigil_fire: {
    id: 'sigil_fire',
    name: 'Ấn Hỏa',
    isCombined: false,
    color: '#f97316',
    icon: '🔥',
    stats: { ad: 12 },
    statsLabel: '+12 STVL',
  },
  sigil_ice: {
    id: 'sigil_ice',
    name: 'Ấn Băng',
    isCombined: false,
    color: '#38bdf8',
    icon: '❄️',
    stats: { hp: 150 },
    statsLabel: '+150 HP',
  },
  sigil_lightning: {
    id: 'sigil_lightning',
    name: 'Ấn Lôi',
    isCombined: false,
    color: '#eab308',
    icon: '⚡',
    stats: { as: 0.15 },
    statsLabel: '+15% Tốc Đánh',
  },
  sigil_poison: {
    id: 'sigil_poison',
    name: 'Ấn Độc',
    isCombined: false,
    color: '#22c55e',
    icon: '☠️',
    stats: { ap: 15 },
    statsLabel: '+15 AP',
  },
  sigil_shadow: {
    id: 'sigil_shadow',
    name: 'Ấn Hắc Ám',
    isCombined: false,
    color: '#a855f7',
    icon: '🌑',
    stats: { crit: 0.15 },
    statsLabel: '+15% Chí Mạng',
  },
  sigil_holy: {
    id: 'sigil_holy',
    name: 'Ấn Thánh Quang',
    isCombined: false,
    color: '#fde047',
    icon: '✨',
    stats: { armor: 20, mr: 20 },
    statsLabel: '+20 Giáp & KP',
  },

  // 15 Combined Items
  item_frostfire_blades: {
    id: 'item_frostfire_blades',
    name: 'Song Kiếm Băng Hỏa',
    isCombined: true,
    recipe: ['sigil_fire', 'sigil_ice'],
    color: '#fb923c',
    icon: '⚔️',
    stats: { ad: 18, hp: 220 },
    statsLabel: '+18 STVL, +220 HP',
    passive: 'Đòn đánh luân phiên Thiêu Đốt (2% MaxHP) & Tê Cóng (-20% TĐ).',
  },
  item_storm_rageblade: {
    id: 'item_storm_rageblade',
    name: 'Cuồng Đao Sấm Sét',
    isCombined: true,
    recipe: ['sigil_fire', 'sigil_lightning'],
    color: '#f59e0b',
    icon: '🗡️',
    stats: { ad: 20, as: 0.25 },
    statsLabel: '+20 STVL, +25% TĐ',
    passive: 'Mỗi đòn đánh cộng dồn +4% Tốc Đánh (tối đa 10 tầng).',
  },
  item_magma_venom_staff: {
    id: 'item_magma_venom_staff',
    name: 'Trượng Dung Nham Độc',
    isCombined: true,
    recipe: ['sigil_fire', 'sigil_poison'],
    color: '#84cc16',
    icon: '🪄',
    stats: { ad: 18, ap: 25 },
    statsLabel: '+18 STVL, +25 AP',
    passive: 'Kỹ năng đốt thêm 45% AP trong 3s & giảm 35% hồi máu.',
  },
  item_tyrant_bloodblade: {
    id: 'item_tyrant_bloodblade',
    name: 'Huyết Kiếm Bạo Chúa',
    isCombined: true,
    recipe: ['sigil_fire', 'sigil_shadow'],
    color: '#dc2626',
    icon: '🩸',
    stats: { ad: 24, crit: 0.2, lifesteal: 0.22 },
    statsLabel: '+24 STVL, +20% CM, +22% Hút Máu',
    passive: 'Dưới 40% HP nhận khiên 250 (1 lần/trận).',
  },
  item_sunfire_aegis: {
    id: 'item_sunfire_aegis',
    name: 'Chiến Giáp Thái Dương',
    isCombined: true,
    recipe: ['sigil_fire', 'sigil_holy'],
    color: '#fbbf24',
    icon: '🛡️',
    stats: { ad: 18, armor: 32, mr: 32 },
    statsLabel: '+18 STVL, +32 Giáp/KP',
    passive: 'Mỗi giây đốt 1 địch gần nhất 3% MaxHP mục tiêu.',
  },
  item_static_buckler: {
    id: 'item_static_buckler',
    name: 'Khiên Tĩnh Điện',
    isCombined: true,
    recipe: ['sigil_ice', 'sigil_lightning'],
    color: '#38bdf8',
    icon: '🔰',
    stats: { hp: 240, as: 0.22 },
    statsLabel: '+240 HP, +22% TĐ',
    passive: 'Bị đánh 4 lần phóng sét lan 3 địch (95 ST) + Tê Cóng.',
  },
  item_elderwood_heart: {
    id: 'item_elderwood_heart',
    name: 'Trái Tim Rừng Già',
    isCombined: true,
    recipe: ['sigil_ice', 'sigil_poison'],
    color: '#10b981',
    icon: '💚',
    stats: { hp: 320, ap: 20 },
    statsLabel: '+320 HP, +20 AP',
    passive: 'Hồi 4.5% MaxHP mỗi 2s & tăng 15% hiệu quả hồi máu.',
  },
  item_frostveil_cloak: {
    id: 'item_frostveil_cloak',
    name: 'Áo Choàng Hàn Đêm',
    isCombined: true,
    recipe: ['sigil_ice', 'sigil_shadow'],
    color: '#818cf8',
    icon: '🧥',
    stats: { hp: 250, crit: 0.2 },
    statsLabel: '+250 HP, +20% CM',
    passive: 'Miễn 1 khống chế đầu tiên; dưới 40% HP đóng băng địch gần 1.2s.',
  },
  item_holy_glacier_plate: {
    id: 'item_holy_glacier_plate',
    name: 'Đại Giáp Băng Thánh',
    isCombined: true,
    recipe: ['sigil_ice', 'sigil_holy'],
    color: '#67e8f9',
    icon: '🧊',
    stats: { hp: 300, armor: 35, mr: 35 },
    statsLabel: '+300 HP, +35 Giáp/KP',
    passive: 'Đầu trận nhận Khiên 18% MaxHP (8s), -20% ST chí mạng nhận.',
  },
  item_tempest_scepter: {
    id: 'item_tempest_scepter',
    name: 'Quyền Trượng Bão Độc',
    isCombined: true,
    recipe: ['sigil_lightning', 'sigil_poison'],
    color: '#a3e635',
    icon: '⚡',
    stats: { as: 0.22, ap: 25 },
    statsLabel: '+22% TĐ, +25 AP',
    passive: 'Kỹ năng nổ tia sét độc vào 2 địch (110 ST + 1 Nọc Độc).',
  },
  item_shadowvolt_daggers: {
    id: 'item_shadowvolt_daggers',
    name: 'Song Chủy Thủ Ảnh Lôi',
    isCombined: true,
    recipe: ['sigil_lightning', 'sigil_shadow'],
    color: '#c084fc',
    icon: '🔪',
    stats: { as: 0.22, crit: 0.25 },
    statsLabel: '+22% TĐ, +25% CM',
    passive: 'Chí mạng giảm 15% Giáp/KP mục tiêu (3s) & +4 Mana.',
  },
  item_seraph_wings: {
    id: 'item_seraph_wings',
    name: 'Cánh Thần Tốc Chiến',
    isCombined: true,
    recipe: ['sigil_lightning', 'sigil_holy'],
    color: '#fde047',
    icon: '🪽',
    stats: { as: 0.25, armor: 28, mr: 28, startMana: 25 },
    statsLabel: '+25% TĐ, +28 Giáp/KP',
    passive: 'Đầu trận +25 Mana & +25% Tốc Di Chuyển trong 5s.',
  },
  item_soulbane_orb: {
    id: 'item_soulbane_orb',
    name: 'Pháp Cầu Diệt Hồn',
    isCombined: true,
    recipe: ['sigil_poison', 'sigil_shadow'],
    color: '#9333ea',
    icon: '🔮',
    stats: { ap: 28, crit: 0.2 },
    statsLabel: '+28 AP, +20% CM',
    passive: 'Kỹ năng có thể Chí Mạng & xuyên 25% Kháng Phép.',
  },
  item_revival_chalice: {
    id: 'item_revival_chalice',
    name: 'Chén Thánh Hồi Sinh',
    isCombined: true,
    recipe: ['sigil_poison', 'sigil_holy'],
    color: '#4ade80',
    icon: '🏆',
    stats: { ap: 25, armor: 30, mr: 30 },
    statsLabel: '+25 AP, +30 Giáp/KP',
    passive: 'Tung chiêu hồi 160 HP cho bản thân & 1 đồng minh thấp máu nhất.',
  },
  item_yinyang_crown: {
    id: 'item_yinyang_crown',
    name: 'Vương Miện Âm Dương',
    isCombined: true,
    recipe: ['sigil_shadow', 'sigil_holy'],
    color: '#facc15',
    icon: '👑',
    stats: { crit: 0.2, armor: 30, mr: 30, adPct: 0.15, ap: 15, dmgAmp: 0.15 },
    statsLabel: '+20% CM, +30 Giáp/KP',
    passive: '+15% STVL, +15 AP, +15% ST gây ra & -10% ST nhận khi > 50% HP.',
  },
};

export const COMBINED_ITEM_IDS: CombinedItemId[] = (Object.keys(ITEM_DEFS) as ItemId[]).filter(
  (id): id is CombinedItemId => ITEM_DEFS[id].isCombined
);

export function isSigil(id: ItemId): id is SigilId {
  return !ITEM_DEFS[id].isCombined;
}

const RECIPE_MAP = new Map<string, CombinedItemId>();
for (const cid of COMBINED_ITEM_IDS) {
  const rec = ITEM_DEFS[cid].recipe;
  if (!rec) continue;
  RECIPE_MAP.set([rec[0], rec[1]].sort().join('+'), cid);
}

/** Order-independent sigil fusion. Returns null if identical or invalid. */
export function combineSigils(a: ItemId, b: ItemId): CombinedItemId | null {
  if (!isSigil(a) || !isSigil(b) || a === b) return null;
  return RECIPE_MAP.get([a, b].sort().join('+')) ?? null;
}
