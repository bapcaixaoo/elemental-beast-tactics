import type { ElementId, OriginId } from '../constants.js';
import type { IconKey } from './icons.js';

export type ArenaModifierId =
  | 'mod_balanced'
  | 'mod_forge'
  | 'mod_elemental_nexus'
  | 'mod_evolution_pool'
  | 'mod_royal_vault'
  | 'mod_blazing_arena';

export interface ArenaModifierDef {
  id: ArenaModifierId;
  name: string;
  icon: IconKey;
  color: string;
  skyTint: string;
  desc: string;
}

export const ARENA_MODIFIERS: Record<ArenaModifierId, ArenaModifierDef> = {
  mod_balanced: {
    id: 'mod_balanced',
    name: 'Thánh Địa Cân Bằng',
    icon: 'ui_augment_hex',
    color: '#38bdf8',
    skyTint: '#2563eb',
    desc: 'Luật chuẩn mực: 4 Ô Linh Khí Lục Giác & Boss mỗi 5 Level (Vòng Cuối Lv.25).',
  },
  mod_forge: {
    id: 'mod_forge',
    name: 'Lò Rèn Cổ Đại',
    icon: 'ui_augment_forge',
    color: '#f97316',
    skyTint: '#ea580c',
    desc: 'Mỗi người chơi khởi đầu với thêm +1 Mảnh Trang Bị ngẫu nhiên.',
  },
  mod_elemental_nexus: {
    id: 'mod_elemental_nexus',
    name: 'Mạch Nguyên Tố',
    icon: 'ui_stars',
    color: '#22d3ee',
    skyTint: '#0891b2',
    desc: 'Sinh thêm +2 Ô Nguyên Tố đặc biệt trên nửa sân phe Ta!',
  },
  mod_evolution_pool: {
    id: 'mod_evolution_pool',
    name: 'Hồ Tiến Hóa',
    icon: 'ui_star',
    color: '#4ade80',
    skyTint: '#16a34a',
    desc: 'Nhận thêm 1 lượt Roll miễn phí mỗi đầu Level.',
  },
  mod_royal_vault: {
    id: 'mod_royal_vault',
    name: 'Kho Báu Hoàng Gia',
    icon: 'ui_gold',
    color: '#facc15',
    skyTint: '#ca8a04',
    desc: 'Mỗi người chơi khởi đầu với +5 Vàng để bứt tốc kinh tế sớm.',
  },
  mod_blazing_arena: {
    id: 'mod_blazing_arena',
    name: 'Đấu Trường Nhiệt Huyết',
    icon: 'ui_exclamations',
    color: '#f43f5e',
    skyTint: '#be123c',
    desc: 'Cuồng Nộ Overtime kích hoạt sớm từ giây 32 và cả đội +10% Tốc Đánh.',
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
    name: 'Khủng Long Lửa',
    difficulty: 'Dễ',
    focusTraits: ['dino', 'fire'],
    coreBeasts: ['dino_raptor', 'dino_trike', 'dino_dilo', 'dino_ptera', 'dino_spino', 'dino_trex', 'apex_giganoto'],
    summary: 'Gồng trâu tuyến đầu, giây 4 bùng nổ MaxHP/STVL rồi Thần Long Giganotosaurus 7G (2 Slot) dọn sân.',
    color: '#ef4444',
  },
  {
    id: 'comp_ocean_lightning',
    name: 'Thủy Tộc Sét',
    difficulty: 'Trung bình',
    focusTraits: ['ocean', 'lightning'],
    coreBeasts: ['ocean_turtle', 'ocean_stonefish', 'ocean_piranha', 'ocean_plesio', 'ocean_orca', 'ocean_megalodon'],
    summary: 'Hồi Mana liên tục, triệu hồi Cá Đuối và xả chiêu chuỗi sét áp đảo.',
    color: '#06b6d4',
  },
  {
    id: 'comp_jungle_shadow',
    name: 'Thú Rừng Bóng Tối',
    difficulty: 'Trung bình',
    focusTraits: ['jungle', 'shadow'],
    coreBeasts: ['jungle_wolf', 'jungle_boar', 'jungle_bear', 'jungle_tiger', 'jungle_ape', 'jungle_saber'],
    summary: 'Tốc đánh cao, hút máu mạnh, nhảy xuyên tuyến sau lục giác kết liễu carry.',
    color: '#10b981',
  },
  {
    id: 'comp_plains_holy',
    name: 'Thảo Nguyên Ánh Sáng',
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
  icon: IconKey;
  desc: string;
}

export const SESSION_ACHIEVEMENTS: AchievementDef[] = [
  { id: 'ach_first_3star', name: 'Đỉnh Cao Tinh Tú', icon: 'ui_stars', desc: 'Lần đầu hợp thể Linh Thú 3★ trong trận.' },
  { id: 'ach_colossus_king', name: 'Chúa Tể Cự Thú', icon: 'ui_augment_colossus', desc: 'Triển khai Thần Long Giganotosaurus 7G (Cự Thú 2 Slot duy nhất) ra chiến trường.' },
  { id: 'ach_final_boss_25', name: 'Chinh Phục Thần Thú Lv.25', icon: 'ui_crown', desc: 'Đánh bại Vòng Cuối Siêu Khó Level 25 — Đại Chiến Thần Thú Tối Thượng.' },
  { id: 'ach_endless_20', name: 'Bất Khuất Vô Tận', icon: 'ui_trophy', desc: 'Vượt qua Level 20 trong chế độ Vô Hạn.' },
  { id: 'ach_comeback', name: 'Lật Kèo Sinh Tử', icon: 'ui_heart', desc: 'Vượt qua thêm 3+ Level sau khi HP đội tụt xuống <= 25 HP.' },
  { id: 'ach_win_streak', name: 'Chuỗi Bất Bại', icon: 'ui_exclamations', desc: 'Đạt chuỗi thắng 6 Level liên tiếp.' },
  { id: 'ach_boss_slayer', name: 'Sát Thần Cự Boss', icon: 'ui_alert', desc: 'Hạ gục 3+ Boss Cự Thú (Level 5, 10, 15...).' },
  { id: 'ach_trait_6', name: 'Hội Tụ Cực Đại', icon: 'ui_hearts', desc: 'Kích hoạt thành công mốc 6 của một Tộc hoặc Hệ.' },
];
