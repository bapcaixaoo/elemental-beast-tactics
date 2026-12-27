import type { ElementId, OriginId } from '../constants.js';

export type ArenaModifierId =
  | 'mod_balanced'
  | 'mod_forge'
  | 'mod_spirit_spring'
  | 'mod_evolution_pool'
  | 'mod_royal_vault'
  | 'mod_blazing_arena';

export interface ArenaModifierDef {
  id: ArenaModifierId;
  name: string;
  icon: string;
  color: string;
  skyTint: string;
  desc: string;
}

export const ARENA_MODIFIERS: Record<ArenaModifierId, ArenaModifierDef> = {
  mod_balanced: {
    id: 'mod_balanced',
    name: 'Thánh Địa Cân Bằng',
    icon: '⚖️',
    color: '#38bdf8',
    skyTint: '#2563eb',
    desc: 'Luật chơi chuẩn mực: Không có biến dị bổ sung.',
  },
  mod_forge: {
    id: 'mod_forge',
    name: 'Lò Rèn Cổ Đại',
    icon: '🔥',
    color: '#f97316',
    skyTint: '#ea580c',
    desc: 'Cả hai người chơi khởi đầu với thêm +1 Ấn Nguyên Tố ngẫu nhiên.',
  },
  mod_spirit_spring: {
    id: 'mod_spirit_spring',
    name: 'Suối Linh Lực',
    icon: '💠',
    color: '#22d3ee',
    skyTint: '#0891b2',
    desc: 'Khởi đầu giao tranh +15 Linh Lực và tốc độ hồi Linh Lực +2/s.',
  },
  mod_evolution_pool: {
    id: 'mod_evolution_pool',
    name: 'Hồ Tiến Hóa',
    icon: '🧬',
    color: '#4ade80',
    skyTint: '#16a34a',
    desc: 'Cả hai nhận thêm 1 lượt Roll miễn phí mỗi đầu Round.',
  },
  mod_royal_vault: {
    id: 'mod_royal_vault',
    name: 'Kho Báu Hoàng Gia',
    icon: '👑',
    color: '#facc15',
    skyTint: '#ca8a04',
    desc: 'Cả hai khởi đầu với +4 Vàng để bứt tốc kinh tế sớm.',
  },
  mod_blazing_arena: {
    id: 'mod_blazing_arena',
    name: 'Đấu Trường Nhiệt Huyết',
    icon: '⚡',
    color: '#f43f5e',
    skyTint: '#be123c',
    desc: 'Cuồng Nộ Overtime kích hoạt sớm từ giây 19 và cả đội +8% Tốc Đánh.',
  },
};

export const ALL_ARENA_MODIFIER_IDS: ArenaModifierId[] = Object.keys(ARENA_MODIFIERS) as ArenaModifierId[];

export interface StarterCompDef {
  id: string;
  name: string;
  difficulty: 'Dễ' | 'Trung bình' | 'Khó';
  focusTraits: (OriginId | ElementId)[];
  coreBeasts: string[];
  summary: string;
  color: string;
}

export const STARTER_COMPS: StarterCompDef[] = [
  {
    id: 'comp_dino_fire',
    name: 'Khủng Long Hỏa Ngục',
    difficulty: 'Dễ',
    focusTraits: ['dino', 'fire'],
    coreBeasts: ['dino_raptor', 'dino_trike', 'dino_dilo', 'dino_ptera', 'dino_spino', 'dino_trex'],
    summary: 'Gồng trâu tuyến đầu, giây 4 bùng nổ MaxHP/STVL rồi T-Rex dọn sân.',
    color: '#ef4444',
  },
  {
    id: 'comp_ocean_lightning',
    name: 'Đại Dương Sấm Sét',
    difficulty: 'Trung bình',
    focusTraits: ['ocean', 'lightning'],
    coreBeasts: ['ocean_turtle', 'ocean_stonefish', 'ocean_piranha', 'ocean_plesio', 'ocean_orca', 'ocean_megalodon'],
    summary: 'Hồi Mana liên tục, triệu hồi Cá Đuối và xả chiêu chuỗi sét áp đảo.',
    color: '#06b6d4',
  },
  {
    id: 'comp_jungle_shadow',
    name: 'Sói Rừng Ám Sát',
    difficulty: 'Trung bình',
    focusTraits: ['jungle', 'shadow'],
    coreBeasts: ['jungle_wolf', 'jungle_boar', 'jungle_bear', 'jungle_tiger', 'jungle_ape', 'jungle_saber'],
    summary: 'Tốc đánh cao, hút máu mạnh, nhảy xuyên tuyến sau kết liễu carry.',
    color: '#10b981',
  },
  {
    id: 'comp_plains_holy',
    name: 'Thảo Nguyên Thánh Khiên',
    difficulty: 'Dễ',
    focusTraits: ['plains', 'holy'],
    coreBeasts: ['plains_skunk', 'plains_goat', 'plains_rhino', 'plains_deer', 'plains_hippo', 'plains_mammoth'],
    summary: 'Khiên cực dày, triệu hồi Cừu Tuyết khiêu khích và phản đòn kiên cố.',
    color: '#eab308',
  },
];

export interface AchievementDef {
  id: string;
  name: string;
  icon: string;
  desc: string;
}

export const SESSION_ACHIEVEMENTS: AchievementDef[] = [
  { id: 'ach_first_3star', name: 'Đỉnh Cao Tiến Hóa', icon: '🌟', desc: 'Lần đầu hợp thể Linh Thú 3★ trong trận.' },
  { id: 'ach_parry_master', name: 'Bậc Thầy Phản Đòn', icon: '🛡️', desc: 'Thực hiện thành công 2+ Phản Đòn Hoàn Hảo.' },
  { id: 'ach_comeback', name: 'Lật Kèo Sinh Tử', icon: '🔥', desc: 'Giành chiến thắng khi từng rơi xuống <= 25 HP.' },
  { id: 'ach_win_streak', name: 'Chuỗi Bất Bại', icon: '⚔️', desc: 'Đạt chuỗi thắng 4 Round liên tiếp.' },
  { id: 'ach_boss_slayer', name: 'Sát Long Kho Báu', icon: '💎', desc: 'Hạ gục BOSS Giganotosaurus tại Round 11.' },
  { id: 'ach_trait_6', name: 'Hội Tụ Cực Đại', icon: '👑', desc: 'Kích hoạt thành công mốc 6 của một Tộc hoặc Hệ.' },
];
