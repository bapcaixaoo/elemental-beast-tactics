import type { ElementId, OriginId } from '../constants.js';
import type { IconKey } from './icons.js';

export interface TraitDef {
  id: OriginId | ElementId;
  kind: 'origin' | 'element';
  name: string;
  shortName: string;
  subtitle: string;
  color: string;
  icon: IconKey;
  thresholds: [number, number, number];
  bonuses: [string, string, string];
  identity: string;
}

export const ORIGIN_DEFS: Record<OriginId, TraitDef> = {
  dino: {
    id: 'dino',
    kind: 'origin',
    name: 'Khủng Long',
    shortName: 'Khủng Long',
    subtitle: 'Gầm tăng máu & công',
    color: '#ef4444',
    icon: 'trait_dino',
    thresholds: [2, 4, 6],
    bonuses: [
      'Giây 4: +12.5% MaxHP & +13% STVL',
      '+21% MaxHP, +22% STVL & hồi 9% MaxHP',
      '+35% MaxHP, +36% STVL, hồi 16% & giây 12 gầm Choáng 1.4s',
    ],
    identity: 'Càng đánh càng khỏe, áp đảo giao tranh dài',
  },
  ocean: {
    id: 'ocean',
    kind: 'origin',
    name: 'Thủy Tộc',
    shortName: 'Thủy Tộc',
    subtitle: 'Hồi năng lượng nhanh',
    color: '#06b6d4',
    icon: 'trait_ocean',
    thresholds: [2, 4, 6],
    bonuses: [
      'Cả đội hồi +6 Mana mỗi 2s',
      '+11 Mana/2s, +22 AP & gọi 1 Cá Đuối',
      '+18 Mana/2s, +34 AP, gọi 2 Cá Đuối & Sóng Thần (160 ST phép)',
    ],
    identity: 'Tung chiêu liên tục, kiểm soát tuyến đầu',
  },
  jungle: {
    id: 'jungle',
    kind: 'origin',
    name: 'Thú Rừng',
    shortName: 'Thú Rừng',
    subtitle: 'Đánh nhanh & hút máu',
    color: '#10b981',
    icon: 'trait_jungle',
    thresholds: [2, 4, 6],
    bonuses: [
      '+12% Tốc Đánh & +6% Hút Máu',
      '+22% Tốc Đánh, +12% Hút Máu & gọi 1 Sói Đêm',
      '+38% Tốc Đánh, +20% Hút Máu, gọi 2 Sói & Cuồng Nộ khi hạ địch',
    ],
    identity: 'Càn lướt nhanh, ám sát tuyến sau',
  },
  butterfly: {
    id: 'butterfly',
    kind: 'origin',
    name: 'Cánh Bướm',
    shortName: 'Cánh Bướm',
    subtitle: 'Né đòn & sát thương phép',
    color: '#ec4899',
    icon: 'trait_butterfly',
    thresholds: [2, 4, 6],
    bonuses: [
      '+9% Né Tránh & +12 AP',
      '+15% Né Tránh, +22 AP & giảm 15% ST cận chiến địch',
      '+24% Né Tránh, +40 AP, giảm 25% ST địch & lướt né dưới 40% HP',
    ],
    identity: 'Khó chạm, cấu rỉa phép dẻo dai',
  },
  sky: {
    id: 'sky',
    kind: 'origin',
    name: 'Chim Trời',
    shortName: 'Chim Trời',
    subtitle: 'Tầm xa & đánh kép',
    color: '#60a5fa',
    icon: 'trait_sky',
    thresholds: [2, 4, 6],
    bonuses: [
      '+1 Tầm Đánh (tầm xa) & +17% Đánh Kép',
      '+1 Tầm Đánh, +32% Đánh Kép & đòn thứ 4 tạo Lốc (90 ST phép)',
      '+2 Tầm Đánh, +48% Đánh Kép & gọi 1 Chim Ưng',
    ],
    identity: 'Bắn xa liên tục, khắc chế tướng chậm',
  },
  plains: {
    id: 'plains',
    kind: 'origin',
    name: 'Thảo Nguyên',
    shortName: 'Thảo Nguyên',
    subtitle: 'Giáp dày & tạo khiên',
    color: '#eab308',
    icon: 'trait_plains',
    thresholds: [2, 4, 6],
    bonuses: [
      'Đầu trận Khiên 18% MaxHP & +15 Giáp/KP',
      'Khiên 30% MaxHP, +30 Giáp/KP & gọi 1 Cừu Tuyết',
      'Khiên 46% MaxHP, +50 Giáp/KP, gọi 2 Cừu & phản 22% ST cận chiến',
    ],
    identity: 'Tuyến đầu cực trâu, chống dồn sát thương',
  },
  cartoon: {
    id: 'cartoon',
    kind: 'origin',
    name: 'Hoạt Hình',
    shortName: 'Hoạt Hình',
    subtitle: 'Triệu hồi & biến hóa',
    color: '#f472b6',
    icon: 'trait_cartoon',
    thresholds: [2, 4, 6],
    bonuses: [
      'Gọi 1 Spino Nhí (52% chỉ số tướng mạnh nhất)',
      'Spino Nhí 72% & mỗi 5s phóng to 1 thú (+25% HP/STVL)',
      '2 Spino Nhí (100%) & 1 lần né chết nổ 280 ST rồi hồi 35% HP',
    ],
    identity: 'Vui nhộn, nhiều quân & dễ lật kèo',
  },
};

export const ELEMENT_DEFS: Record<ElementId, TraitDef> = {
  fire: {
    id: 'fire',
    kind: 'element',
    name: 'Lửa',
    shortName: 'Lửa',
    subtitle: 'Đốt máu & giảm hồi máu',
    color: '#f97316',
    icon: 'trait_fire',
    thresholds: [2, 4, 6],
    bonuses: [
      'Đốt 3.6% MaxHP, +8% STVL/+10 AP & -30% hồi máu',
      'Đốt 6.2% MaxHP & +22% STVL/+22 AP',
      'Đốt 9.5% MaxHP & hạ địch nổ lan 18% MaxHP',
    ],
    identity: 'Khắc Độc (+12%) & khắc đội trâu máu',
  },
  ice: {
    id: 'ice',
    kind: 'element',
    name: 'Băng',
    shortName: 'Băng',
    subtitle: 'Làm chậm & đóng băng',
    color: '#38bdf8',
    icon: 'trait_ice',
    thresholds: [2, 4, 6],
    bonuses: [
      'Đòn đánh làm chậm -18% Tốc Đánh trong 2s',
      '-30% Tốc Đánh & đủ 4 tầng Đóng Băng 1.2s',
      '-42% Tốc Đánh, Đóng Băng 1.6s & vỡ băng gây 180 ST chuẩn',
    ],
    identity: 'Khắc Lửa (+12%) & khắc đội đánh nhanh',
  },
  lightning: {
    id: 'lightning',
    kind: 'element',
    name: 'Sét',
    shortName: 'Sét',
    subtitle: 'Chí mạng & giật sét lan',
    color: '#facc15',
    icon: 'trait_lightning',
    thresholds: [2, 4, 6],
    bonuses: [
      '+22% Chí Mạng; chí mạng giật sét 2 địch (78 ST)',
      '+38% Chí Mạng; sét lan 3 địch (145 ST)',
      '+56% Chí Mạng; sét lan 5 địch (235 ST) & -20% Giáp/KP',
    ],
    identity: 'Khắc Băng (+12%), sát thương lan mạnh',
  },
  poison: {
    id: 'poison',
    kind: 'element',
    name: 'Độc',
    shortName: 'Độc',
    subtitle: 'Trúng độc & hồi máu đội',
    color: '#22c55e',
    icon: 'trait_poison',
    thresholds: [2, 4, 6],
    bonuses: [
      'Độc tối đa 5 tầng (14 ST/s) & cả đội hồi 2.5% HP/s',
      'Độc 26 ST/s, -18% Giáp/KP & hồi 4.5% HP/s',
      'Độc 42 ST/s, -32% Giáp/KP & hồi 7.5% HP/s',
    ],
    identity: 'Khắc Sét (+12%), mạnh khi đánh lâu dài',
  },
  shadow: {
    id: 'shadow',
    kind: 'element',
    name: 'Bóng Tối',
    shortName: 'Bóng Tối',
    subtitle: 'Xuyên giáp & kết liễu',
    color: '#a855f7',
    icon: 'trait_shadow',
    thresholds: [2, 4, 6],
    bonuses: [
      'Xuyên 22% Giáp/KP & kết liễu địch dưới 11% HP',
      'Xuyên 38% Giáp/KP, kết liễu 16% HP & hồi 15% HP',
      'Xuyên 54% Giáp/KP, kết liễu 24% HP, hồi 25% HP & 20 Mana',
    ],
    identity: 'Khắc chế qua lại Ánh Sáng (+10%), dứt điểm nhanh',
  },
  holy: {
    id: 'holy',
    kind: 'element',
    name: 'Ánh Sáng',
    shortName: 'Ánh Sáng',
    subtitle: 'Tạo khiên & phản công',
    color: '#fde047',
    icon: 'trait_holy',
    thresholds: [2, 4, 6],
    bonuses: [
      'Dưới 50% HP: Khiên 35% MaxHP, giải khống chế & +28% STVL/AP',
      'Khiên 52% MaxHP, giải khống chế & +42% STVL/AP',
      'Khiên 72% MaxHP, +58% STVL/AP & hồi 25% HP đội khi ngã',
    ],
    identity: 'Khắc chế qua lại Bóng Tối (+10%), lật kèo tốt',
  },
};

export const ALL_ORIGINS: OriginId[] = ['dino', 'ocean', 'jungle', 'butterfly', 'sky', 'plains', 'cartoon'];
export const ALL_ELEMENTS: ElementId[] = ['fire', 'ice', 'lightning', 'poison', 'shadow', 'holy'];
export const ALL_TRAITS: Record<OriginId | ElementId, TraitDef> = {
  ...ORIGIN_DEFS,
  ...ELEMENT_DEFS,
};

export function getTraitTier(count: number, thresholds: [number, number, number] = [2, 4, 6]): 0 | 1 | 2 | 3 {
  if (count >= thresholds[2]) return 3;
  if (count >= thresholds[1]) return 2;
  if (count >= thresholds[0]) return 1;
  return 0;
}
