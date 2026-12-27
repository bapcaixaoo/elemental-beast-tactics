export type AugmentTier = 'silver' | 'gold' | 'diamond';

export type AugmentId =
  | 'aug_s_treasury'
  | 'aug_s_mana_flow'
  | 'aug_s_anvil'
  | 'aug_s_sprout'
  | 'aug_s_vanguard'
  | 'aug_g_emblem'
  | 'aug_g_spellmaster'
  | 'aug_g_evolution'
  | 'aug_g_merchant'
  | 'aug_g_summoner'
  | 'aug_d_sovereign'
  | 'aug_d_golden'
  | 'aug_d_cataclysm'
  | 'aug_d_legend'
  | 'aug_d_pact';

export interface AugmentDef {
  id: AugmentId;
  tier: AugmentTier;
  name: string;
  icon: string;
  color: string;
  desc: string;
}

export const AUGMENT_DEFS: Record<AugmentId, AugmentDef> = {
  // 5 Silver
  aug_s_treasury: {
    id: 'aug_s_treasury',
    tier: 'silver',
    name: 'Kho Bạc Rừng Xanh',
    icon: '💰',
    color: '#cbd5e1',
    desc: 'Nhận ngay 8G và tối đa lãi suất tăng lên +6G (tại 60G).',
  },
  aug_s_mana_flow: {
    id: 'aug_s_mana_flow',
    tier: 'silver',
    name: 'Linh Lực Tuôn Trào',
    icon: '💠',
    color: '#cbd5e1',
    desc: 'Bắt đầu giao tranh với 45 Linh Lực (thay vì 30) và nạp thêm +1.5/s.',
  },
  aug_s_anvil: {
    id: 'aug_s_anvil',
    tier: 'silver',
    name: 'Búa Rèn Nguyên Tố',
    icon: '🔨',
    color: '#cbd5e1',
    desc: 'Nhận ngay 1 Ấn Nguyên Tố ngẫu nhiên + 1 Búa Tách Trang Bị + 3G.',
  },
  aug_s_sprout: {
    id: 'aug_s_sprout',
    tier: 'silver',
    name: 'Mầm Non Tiến Hóa',
    icon: '🌱',
    color: '#cbd5e1',
    desc: 'Tất cả Linh Thú 2★ của bạn nhận thêm +140 HP và +12 STVL.',
  },
  aug_s_vanguard: {
    id: 'aug_s_vanguard',
    tier: 'silver',
    name: 'Tiên Phong Dũng Mãnh',
    icon: '🛡️',
    color: '#cbd5e1',
    desc: 'Linh Thú ở 2 cột tuyến đầu nhận +25 Giáp/KP & Khiên 12% MaxHP đầu trận.',
  },

  // 5 Gold
  aug_g_emblem: {
    id: 'aug_g_emblem',
    tier: 'gold',
    name: 'Ấn Ký Đại Cổ Thần',
    icon: '🏅',
    color: '#fbbf24',
    desc: '+1 mốc cho Tộc/Hệ đang có nhiều tướng nhất trên sân + nhận 1 tướng 3G cùng Tộc/Hệ.',
  },
  aug_g_spellmaster: {
    id: 'aug_g_spellmaster',
    tier: 'gold',
    name: 'Bậc Thầy Phép Thuần Thú',
    icon: '📜',
    color: '#fbbf24',
    desc: 'Giảm 20% tiêu hao Linh Lực và 20% hồi chiêu cho cả 3 Phép Q, W, E.',
  },
  aug_g_evolution: {
    id: 'aug_g_evolution',
    tier: 'gold',
    name: 'Tiến Hóa Đột Phá',
    icon: '🧬',
    color: '#fbbf24',
    desc: 'Mọi thú tiến hóa 3D nhận +18% Tốc Đánh & +15 AP khi đạt 2★/3★; nhận 2 lượt Roll miễn phí.',
  },
  aug_g_merchant: {
    id: 'aug_g_merchant',
    tier: 'gold',
    name: 'Thương Nhân Khéo Léo',
    icon: '⚖️',
    color: '#fbbf24',
    desc: 'Nhận ngay +10 EXP và mỗi đầu round nhận 1 lượt Roll miễn phí.',
  },
  aug_g_summoner: {
    id: 'aug_g_summoner',
    tier: 'gold',
    name: 'Hội Đồng Triệu Hồi',
    icon: '🐾',
    color: '#fbbf24',
    desc: 'Thú Triệu Hồi nhận +35% MaxHP, +30% STVL và khi ngã hồi 120 HP cho đồng minh gần nhất.',
  },

  // 5 Diamond
  aug_d_sovereign: {
    id: 'aug_d_sovereign',
    tier: 'diamond',
    name: 'Vương Quyền Thuần Thú Sư',
    icon: '👑',
    color: '#38bdf8',
    desc: 'Tăng +1 giới hạn số thú ra sân (tối đa 10 thú ở Lv 9!) + nhận 1 Ấn ngẫu nhiên.',
  },
  aug_d_golden: {
    id: 'aug_d_golden',
    tier: 'diamond',
    name: 'Kho Báu Hoàng Kim',
    icon: '💎',
    color: '#38bdf8',
    desc: 'Nhận ngay 22G, 1 Trang Bị Hoàn Chỉnh ngẫu nhiên & 1 tướng 4G ngẫu nhiên.',
  },
  aug_d_cataclysm: {
    id: 'aug_d_cataclysm',
    tier: 'diamond',
    name: 'Thiên Tai Song Trùng',
    icon: '☄️',
    color: '#38bdf8',
    desc: 'Phép Q gây thêm +35% sát thương và sau 0.5s kích hoạt dư chấn 50% sức mạnh.',
  },
  aug_d_legend: {
    id: 'aug_d_legend',
    tier: 'diamond',
    name: 'Đỉnh Cao Huyền Thoại',
    icon: '🌟',
    color: '#38bdf8',
    desc: 'Nhận ngay 1 tướng 5G ngẫu nhiên; mọi tướng 4G–5G nhận +250 HP, +25 AP & +20% STVL.',
  },
  aug_d_pact: {
    id: 'aug_d_pact',
    tier: 'diamond',
    name: 'Khế Ước Bất Diệt',
    icon: '🔥',
    color: '#38bdf8',
    desc: 'Lần đầu HP xuống <= 0, sống sót ở 1 HP, nhận +18G & +15 Linh Lực/s trong 2 round kế.',
  },
};

export const AUGMENTS_BY_TIER: Record<AugmentTier, AugmentId[]> = {
  silver: ['aug_s_treasury', 'aug_s_mana_flow', 'aug_s_anvil', 'aug_s_sprout', 'aug_s_vanguard'],
  gold: ['aug_g_emblem', 'aug_g_spellmaster', 'aug_g_evolution', 'aug_g_merchant', 'aug_g_summoner'],
  diamond: ['aug_d_sovereign', 'aug_d_golden', 'aug_d_cataclysm', 'aug_d_legend', 'aug_d_pact'],
};

export const ALL_AUGMENT_IDS: AugmentId[] = Object.keys(AUGMENT_DEFS) as AugmentId[];
