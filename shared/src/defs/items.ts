import type { IconKey } from './icons.js';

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
  | 'item_yinyang_crown'
  | 'item_inferno_greatsword'
  | 'item_eternal_glacier_armor'
  | 'item_thunderlord_twinblades'
  | 'item_emerald_overlord_staff'
  | 'item_abyssal_reaper_scythe'
  | 'item_celestial_sanctuary_shield';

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
  shortName: string;
  isCombined: boolean;
  recipe?: [SigilId, SigilId];
  color: string;
  icon: IconKey;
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
  // 6 Base Components
  sigil_fire: {
    id: 'sigil_fire',
    name: 'Ngọc Lửa',
    shortName: 'Lửa',
    isCombined: false,
    color: '#f97316',
    icon: 'sigil_lua',
    stats: { ad: 12 },
    statsLabel: '+12 STVL',
  },
  sigil_ice: {
    id: 'sigil_ice',
    name: 'Mảnh Băng',
    shortName: 'Băng',
    isCombined: false,
    color: '#38bdf8',
    icon: 'sigil_bang',
    stats: { hp: 150 },
    statsLabel: '+150 HP',
  },
  sigil_lightning: {
    id: 'sigil_lightning',
    name: 'Lõi Sét',
    shortName: 'Sét',
    isCombined: false,
    color: '#eab308',
    icon: 'sigil_set',
    stats: { as: 0.15 },
    statsLabel: '+15% Tốc Đánh',
  },
  sigil_poison: {
    id: 'sigil_poison',
    name: 'Bình Độc',
    shortName: 'Độc',
    isCombined: false,
    color: '#22c55e',
    icon: 'sigil_doc',
    stats: { ap: 15 },
    statsLabel: '+15 AP',
  },
  sigil_shadow: {
    id: 'sigil_shadow',
    name: 'Bùa Tối',
    shortName: 'Tối',
    isCombined: false,
    color: '#a855f7',
    icon: 'sigil_toi',
    stats: { crit: 0.15 },
    statsLabel: '+15% Chí Mạng',
  },
  sigil_holy: {
    id: 'sigil_holy',
    name: 'Ấn Sáng',
    shortName: 'Sáng',
    isCombined: false,
    color: '#fde047',
    icon: 'sigil_sang',
    stats: { armor: 20, mr: 20 },
    statsLabel: '+20 Giáp & KP',
  },

  // 15 Combined Items (A + B)
  item_frostfire_blades: {
    id: 'item_frostfire_blades',
    name: 'Kiếm Lửa Băng',
    shortName: 'Kiếm Lửa Băng',
    isCombined: true,
    recipe: ['sigil_fire', 'sigil_ice'],
    color: '#fb923c',
    icon: 'item_kiem_lua_bang',
    stats: { ad: 18, hp: 220 },
    statsLabel: '+18 STVL, +220 HP',
    passive: 'Đòn đánh luân phiên đốt 2% MaxHP và làm chậm -20% Tốc Đánh.',
  },
  item_storm_rageblade: {
    id: 'item_storm_rageblade',
    name: 'Đao Tăng Tốc',
    shortName: 'Đao Tăng Tốc',
    isCombined: true,
    recipe: ['sigil_fire', 'sigil_lightning'],
    color: '#f59e0b',
    icon: 'item_dao_tang_toc',
    stats: { ad: 20, as: 0.25 },
    statsLabel: '+20 STVL, +25% TĐ',
    passive: 'Mỗi đòn đánh cộng +4% Tốc Đánh (tối đa 10 tầng).',
  },
  item_magma_venom_staff: {
    id: 'item_magma_venom_staff',
    name: 'Gậy Đốt Độc',
    shortName: 'Gậy Đốt Độc',
    isCombined: true,
    recipe: ['sigil_fire', 'sigil_poison'],
    color: '#84cc16',
    icon: 'item_gay_dot_doc',
    stats: { ad: 18, ap: 25 },
    statsLabel: '+18 STVL, +25 AP',
    passive: 'Chiêu đốt thêm 45% AP trong 3s và giảm 35% hồi máu.',
  },
  item_tyrant_bloodblade: {
    id: 'item_tyrant_bloodblade',
    name: 'Kiếm Hút Máu',
    shortName: 'Kiếm Hút Máu',
    isCombined: true,
    recipe: ['sigil_fire', 'sigil_shadow'],
    color: '#dc2626',
    icon: 'item_kiem_hut_mau',
    stats: { ad: 24, crit: 0.2, lifesteal: 0.22 },
    statsLabel: '+24 STVL, +20% CM, +22% Hút Máu',
    passive: 'Dưới 40% HP tạo Khiên 250 (1 lần/trận).',
  },
  item_sunfire_aegis: {
    id: 'item_sunfire_aegis',
    name: 'Áo Giáp Lửa',
    shortName: 'Áo Giáp Lửa',
    isCombined: true,
    recipe: ['sigil_fire', 'sigil_holy'],
    color: '#fbbf24',
    icon: 'item_ao_giap_lua',
    stats: { ad: 18, armor: 32, mr: 32 },
    statsLabel: '+18 STVL, +32 Giáp/KP',
    passive: 'Mỗi giây đốt 1 địch gần nhất 3% MaxHP mục tiêu.',
  },
  item_static_buckler: {
    id: 'item_static_buckler',
    name: 'Khiên Giật Sét',
    shortName: 'Khiên Giật Sét',
    isCombined: true,
    recipe: ['sigil_ice', 'sigil_lightning'],
    color: '#38bdf8',
    icon: 'item_khien_giat_set',
    stats: { hp: 240, as: 0.22 },
    statsLabel: '+240 HP, +22% TĐ',
    passive: 'Bị đánh 4 lần giật sét 3 địch (95 ST) và làm chậm.',
  },
  item_elderwood_heart: {
    id: 'item_elderwood_heart',
    name: 'Tim Hồi Máu',
    shortName: 'Tim Hồi Máu',
    isCombined: true,
    recipe: ['sigil_ice', 'sigil_poison'],
    color: '#10b981',
    icon: 'item_tim_hoi_mau',
    stats: { hp: 320, ap: 20 },
    statsLabel: '+320 HP, +20 AP',
    passive: 'Hồi 4.5% MaxHP mỗi 2s và tăng +15% hiệu quả hồi máu.',
  },
  item_frostveil_cloak: {
    id: 'item_frostveil_cloak',
    name: 'Găng Kháng Choáng',
    shortName: 'Găng Kháng Choáng',
    isCombined: true,
    recipe: ['sigil_ice', 'sigil_shadow'],
    color: '#818cf8',
    icon: 'item_gang_khang_choang',
    stats: { hp: 250, crit: 0.2 },
    statsLabel: '+250 HP, +20% CM',
    passive: 'Chặn 1 khống chế đầu; dưới 40% HP đóng băng địch gần 1.2s.',
  },
  item_holy_glacier_plate: {
    id: 'item_holy_glacier_plate',
    name: 'Giáp Khiên Băng',
    shortName: 'Giáp Khiên Băng',
    isCombined: true,
    recipe: ['sigil_ice', 'sigil_holy'],
    color: '#67e8f9',
    icon: 'item_giap_khien_bang',
    stats: { hp: 300, armor: 35, mr: 35 },
    statsLabel: '+300 HP, +35 Giáp/KP',
    passive: 'Đầu trận tạo Khiên 18% MaxHP (8s), giảm 20% ST chí mạng nhận.',
  },
  item_tempest_scepter: {
    id: 'item_tempest_scepter',
    name: 'Trượng Sét Độc',
    shortName: 'Trượng Sét Độc',
    isCombined: true,
    recipe: ['sigil_lightning', 'sigil_poison'],
    color: '#a3e635',
    icon: 'item_truong_set_doc',
    stats: { as: 0.22, ap: 25 },
    statsLabel: '+22% TĐ, +25 AP',
    passive: 'Tung chiêu bắn sét độc 2 địch (110 ST + 1 tầng Độc).',
  },
  item_shadowvolt_daggers: {
    id: 'item_shadowvolt_daggers',
    name: 'Nỏ Xuyên Giáp',
    shortName: 'Nỏ Xuyên Giáp',
    isCombined: true,
    recipe: ['sigil_lightning', 'sigil_shadow'],
    color: '#c084fc',
    icon: 'item_no_xuyen_giap',
    stats: { as: 0.22, crit: 0.25 },
    statsLabel: '+22% TĐ, +25% CM',
    passive: 'Đòn chí mạng trừ 15% Giáp/KP mục tiêu (3s) và hồi +4 Mana.',
  },
  item_seraph_wings: {
    id: 'item_seraph_wings',
    name: 'Giày Tăng Tốc',
    shortName: 'Giày Tăng Tốc',
    isCombined: true,
    recipe: ['sigil_lightning', 'sigil_holy'],
    color: '#fde047',
    icon: 'item_giay_tang_toc',
    stats: { as: 0.25, armor: 28, mr: 28, startMana: 25 },
    statsLabel: '+25% TĐ, +28 Giáp/KP',
    passive: 'Đầu trận +25 Mana và +25% tốc chạy trong 5s.',
  },
  item_soulbane_orb: {
    id: 'item_soulbane_orb',
    name: 'Cầu Phép Chí Mạng',
    shortName: 'Cầu Phép CM',
    isCombined: true,
    recipe: ['sigil_poison', 'sigil_shadow'],
    color: '#9333ea',
    icon: 'item_cau_phep_chi_mang',
    stats: { ap: 28, crit: 0.2 },
    statsLabel: '+28 AP, +20% CM',
    passive: 'Kỹ năng có thể Chí Mạng và xuyên 25% Kháng Phép.',
  },
  item_revival_chalice: {
    id: 'item_revival_chalice',
    name: 'Chén Hồi Máu',
    shortName: 'Chén Hồi Máu',
    isCombined: true,
    recipe: ['sigil_poison', 'sigil_holy'],
    color: '#4ade80',
    icon: 'item_chen_hoi_mau',
    stats: { ap: 25, armor: 30, mr: 30 },
    statsLabel: '+25 AP, +30 Giáp/KP',
    passive: 'Tung chiêu hồi 160 HP cho bản thân và 1 đồng minh thấp máu nhất.',
  },
  item_yinyang_crown: {
    id: 'item_yinyang_crown',
    name: 'Vương Miện Toàn Năng',
    shortName: 'Vương Miện',
    isCombined: true,
    recipe: ['sigil_shadow', 'sigil_holy'],
    color: '#facc15',
    icon: 'item_vuong_mien_toan_nang',
    stats: { crit: 0.2, armor: 30, mr: 30, adPct: 0.15, ap: 15, dmgAmp: 0.15 },
    statsLabel: '+20% CM, +30 Giáp/KP',
    passive: '+15% STVL, +15 AP, +15% ST gây ra; giảm 10% ST nhận khi trên 50% HP.',
  },

  // 6 Identical-Component (A + A) Combined Items -> Full 21-item matrix (6*7/2)
  item_inferno_greatsword: {
    id: 'item_inferno_greatsword',
    name: 'Đại Kiếm Lửa',
    shortName: 'Đại Kiếm Lửa',
    isCombined: true,
    recipe: ['sigil_fire', 'sigil_fire'],
    color: '#ea580c',
    icon: 'item_dai_kiem_lua',
    stats: { ad: 36, adPct: 0.18 },
    statsLabel: '+36 STVL, +18% STVL',
    passive: 'Mỗi đòn thứ 3 nổ cầu lửa 1 ô gây 135% STVL và đốt 3s.',
  },
  item_eternal_glacier_armor: {
    id: 'item_eternal_glacier_armor',
    name: 'Giáp Băng Phản Đòn',
    shortName: 'Giáp Băng',
    isCombined: true,
    recipe: ['sigil_ice', 'sigil_ice'],
    color: '#0284c7',
    icon: 'item_giap_bang_phan_don',
    stats: { hp: 520 },
    statsLabel: '+520 HP',
    passive: 'Bị đánh phản 28 ST Băng + làm chậm; dưới 50% HP tạo Khiên 22% MaxHP.',
  },
  item_thunderlord_twinblades: {
    id: 'item_thunderlord_twinblades',
    name: 'Rìu Sét Liên Hoàn',
    shortName: 'Rìu Sét',
    isCombined: true,
    recipe: ['sigil_lightning', 'sigil_lightning'],
    color: '#ca8a04',
    icon: 'item_riu_set_lien_hoan',
    stats: { as: 0.42 },
    statsLabel: '+42% Tốc Đánh',
    passive: 'Mỗi đòn thứ 3 giật sét 2 địch (105 ST) và hồi +6 Mana.',
  },
  item_emerald_overlord_staff: {
    id: 'item_emerald_overlord_staff',
    name: 'Bom Độc Phép',
    shortName: 'Bom Độc Phép',
    isCombined: true,
    recipe: ['sigil_poison', 'sigil_poison'],
    color: '#16a34a',
    icon: 'item_bom_doc_phep',
    stats: { ap: 55 },
    statsLabel: '+55 AP',
    passive: 'Tung chiêu nổ 2 tầng Độc (32 ST/s, 4s) và giảm 40% hồi máu vùng 1 ô.',
  },
  item_abyssal_reaper_scythe: {
    id: 'item_abyssal_reaper_scythe',
    name: 'Lưỡi Hái Kết Liễu',
    shortName: 'Lưỡi Hái',
    isCombined: true,
    recipe: ['sigil_shadow', 'sigil_shadow'],
    color: '#7c3aed',
    icon: 'item_luoi_hai_ket_lieu',
    stats: { crit: 0.4, dmgAmp: 0.15 },
    statsLabel: '+40% Chí Mạng, +15% ST',
    passive: 'Chí mạng gây thêm +20% ST Chuẩn và kết liễu quái thường dưới 12% HP.',
  },
  item_celestial_sanctuary_shield: {
    id: 'item_celestial_sanctuary_shield',
    name: 'Khiên Giải Khống Chế',
    shortName: 'Khiên Giải CC',
    isCombined: true,
    recipe: ['sigil_holy', 'sigil_holy'],
    color: '#d97706',
    icon: 'item_khien_giai_khong_che',
    stats: { armor: 52, mr: 52 },
    statsLabel: '+52 Giáp & KP',
    passive: 'Mỗi 4s tạo Khiên 12% MaxHP (4s) và giải Choáng/Đóng Băng/Câm Lặng.',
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

/** Order-independent sigil fusion for ALL 6x7/2 = 21 pairs (including identical A + A). */
export function combineSigils(a: ItemId, b: ItemId): CombinedItemId | null {
  if (!isSigil(a) || !isSigil(b)) return null;
  return RECIPE_MAP.get([a, b].sort().join('+')) ?? null;
}

/** Symmetric alias for combineSigils. */
export const combineItems = combineSigils;
