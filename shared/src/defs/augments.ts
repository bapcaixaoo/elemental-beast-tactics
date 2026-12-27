import type { IconKey } from './icons.js';

export type AugmentTier = 'silver' | 'gold' | 'diamond';

export type AugmentId =
  | 'aug_s_treasury'
  | 'aug_s_hex_blessing'
  | 'aug_s_anvil'
  | 'aug_s_sprout'
  | 'aug_s_vanguard'
  | 'aug_g_emblem'
  | 'aug_g_colossus'
  | 'aug_g_evolution'
  | 'aug_g_merchant'
  | 'aug_g_summoner'
  | 'aug_d_sovereign'
  | 'aug_d_golden'
  | 'aug_d_star_forge'
  | 'aug_d_legend'
  | 'aug_d_pact';

export interface AugmentDef {
  id: AugmentId;
  tier: AugmentTier;
  name: string;
  icon: IconKey;
  color: string;
  desc: string;
}

export const AUGMENT_DEFS: Record<AugmentId, AugmentDef> = {
  // 5 Silver
  aug_s_treasury: {
    id: 'aug_s_treasury',
    tier: 'silver',
    name: 'Kho Bạc Rừng Xanh',
    icon: 'ui_gold',
    color: '#cbd5e1',
    desc: 'Nhận ngay 10G và tối đa lãi suất tăng lên +6G (tại 60G).',
  },
  aug_s_hex_blessing: {
    id: 'aug_s_hex_blessing',
    tier: 'silver',
    name: 'Phước Lành Lục Giác',
    icon: 'ui_augment_hex',
    color: '#cbd5e1',
    desc: 'Sinh thêm +1 Ô Nguyên Tố đặc biệt & tăng +25% hiệu quả mọi Ô Nguyên Tố.',
  },
  aug_s_anvil: {
    id: 'aug_s_anvil',
    tier: 'silver',
    name: 'Búa Rèn Nguyên Tố',
    icon: 'ui_augment_forge',
    color: '#cbd5e1',
    desc: 'Nhận ngay 1 Mảnh Trang Bị ngẫu nhiên + 1 Búa Tách Trang Bị + 4G.',
  },
  aug_s_sprout: {
    id: 'aug_s_sprout',
    tier: 'silver',
    name: 'Mầm Non Tiến Hóa',
    icon: 'ui_star',
    color: '#cbd5e1',
    desc: 'Tất cả Linh Thú 2★ nhận thêm +180 HP và +16 STVL.',
  },
  aug_s_vanguard: {
    id: 'aug_s_vanguard',
    tier: 'silver',
    name: 'Tiên Phong Dũng Mãnh',
    icon: 'status_shield',
    color: '#cbd5e1',
    desc: 'Linh Thú ở 2 hàng tuyến đầu (Hàng 5–6) nhận +25 Giáp/KP & Khiên 12% MaxHP đầu trận.',
  },

  // 5 Gold
  aug_g_emblem: {
    id: 'aug_g_emblem',
    tier: 'gold',
    name: 'Ấn Ký Đại Cổ Thần',
    icon: 'ui_augment_emblem',
    color: '#fbbf24',
    desc: '+1 mốc cho Tộc/Hệ đang có nhiều tướng nhất trên sân + nhận 1 tướng 3G cùng Tộc/Hệ.',
  },
  aug_g_colossus: {
    id: 'aug_g_colossus',
    tier: 'gold',
    name: 'Bản Năng Cự Thú',
    icon: 'ui_augment_colossus',
    color: '#fbbf24',
    desc: 'Cự Thú 2 Slot (Giganotosaurus 7G) và các tướng 5G–9G nhận +22% MaxHP, +18% STVL & giảm 15% Mana tối đa.',
  },
  aug_g_evolution: {
    id: 'aug_g_evolution',
    tier: 'gold',
    name: 'Tiến Hóa Đột Phá',
    icon: 'ui_stars',
    color: '#fbbf24',
    desc: 'Mọi thú tiến hóa 3D nhận +18% Tốc Đánh & +18 AP khi đạt 2★/3★; nhận 2 lượt Roll miễn phí.',
  },
  aug_g_merchant: {
    id: 'aug_g_merchant',
    tier: 'gold',
    name: 'Thương Nhân Khéo Léo',
    icon: 'ui_gold',
    color: '#fbbf24',
    desc: 'Nhận ngay +12 EXP và mỗi đầu Level nhận 1 lượt Roll miễn phí.',
  },
  aug_g_summoner: {
    id: 'aug_g_summoner',
    tier: 'gold',
    name: 'Hội Đồng Triệu Hồi',
    icon: 'ui_hearts',
    color: '#fbbf24',
    desc: 'Thú Triệu Hồi nhận +35% MaxHP, +30% STVL và khi ngã hồi 140 HP cho đồng minh gần nhất.',
  },

  // 5 Diamond
  aug_d_sovereign: {
    id: 'aug_d_sovereign',
    tier: 'diamond',
    name: 'Vương Quyền Thuần Thú',
    icon: 'ui_crown',
    color: '#38bdf8',
    desc: 'Tăng +1 giới hạn Slot đội hình (tối đa 15 Slot ở Lv 14!) + nhận 1 Mảnh Trang Bị ngẫu nhiên.',
  },
  aug_d_golden: {
    id: 'aug_d_golden',
    tier: 'diamond',
    name: 'Kho Báu Hoàng Kim',
    icon: 'ui_trophy',
    color: '#38bdf8',
    desc: 'Nhận ngay 24G, 1 Trang Bị Hoàn Chỉnh ngẫu nhiên & 1 tướng 4G ngẫu nhiên.',
  },
  aug_d_star_forge: {
    id: 'aug_d_star_forge',
    tier: 'diamond',
    name: 'Lò Rèn Tinh Tú',
    icon: 'ui_augment_forge',
    color: '#38bdf8',
    desc: 'Nhận ngay +12G, 3 lượt Roll miễn phí; mọi linh thú 3★ nhận +20% Sát Thương & +20% Tốc Đánh.',
  },
  aug_d_legend: {
    id: 'aug_d_legend',
    tier: 'diamond',
    name: 'Đỉnh Cao Huyền Thoại',
    icon: 'ui_augment_diamond',
    color: '#38bdf8',
    desc: 'Nhận ngay 1 tướng 5G ngẫu nhiên; mọi tướng 4G–9G nhận +280 HP, +25 AP & +20% STVL.',
  },
  aug_d_pact: {
    id: 'aug_d_pact',
    tier: 'diamond',
    name: 'Khế Ước Bất Diệt',
    icon: 'ui_heart',
    color: '#38bdf8',
    desc: 'Lần đầu HP đội xuống <= 0, sống sót ở 10 HP, nhận +20G & +25% Sát Thương toàn đội trong 2 Level kế.',
  },
};

export const AUGMENTS_BY_TIER: Record<AugmentTier, AugmentId[]> = {
  silver: ['aug_s_treasury', 'aug_s_hex_blessing', 'aug_s_anvil', 'aug_s_sprout', 'aug_s_vanguard'],
  gold: ['aug_g_emblem', 'aug_g_colossus', 'aug_g_evolution', 'aug_g_merchant', 'aug_g_summoner'],
  diamond: ['aug_d_sovereign', 'aug_d_golden', 'aug_d_star_forge', 'aug_d_legend', 'aug_d_pact'],
};

export const ALL_AUGMENT_IDS: AugmentId[] = Object.keys(AUGMENT_DEFS) as AugmentId[];
