import type { ElementId, OriginId } from '../constants.js';

export interface TraitDef {
  id: OriginId | ElementId;
  kind: 'origin' | 'element';
  name: string;
  subtitle: string;
  color: string;
  icon: string;
  thresholds: [number, number, number];
  bonuses: [string, string, string];
  identity: string;
}

export const ORIGIN_DEFS: Record<OriginId, TraitDef> = {
  dino: {
    id: 'dino',
    kind: 'origin',
    name: 'Khủng Long',
    subtitle: 'Bản Năng Tiền Sử',
    color: '#ef4444',
    icon: '🦖',
    thresholds: [2, 4, 6],
    bonuses: [
      'Giây 4: Gầm +12.5% MaxHP & +13% STVL',
      '+21% MaxHP, +22% STVL, hồi 9% MaxHP',
      '+35% MaxHP, +36% STVL, hồi 16% & gầm lần 2 giây 12 Choáng 1.4s',
    ],
    identity: 'Bùng nổ giữa giao tranh, áp đảo kèo dài',
  },
  ocean: {
    id: 'ocean',
    kind: 'origin',
    name: 'Đại Dương',
    subtitle: 'Thủy Triều Dâng Trào',
    color: '#06b6d4',
    icon: '🌊',
    thresholds: [2, 4, 6],
    bonuses: [
      'Cả đội hồi +6 Mana mỗi 2s',
      '+11 Mana/2s, +22 AP + triệu hồi 1 Cá Đuối Hải Thần',
      '+18 Mana/2s, +34 AP + 2 Cá Đuối + Sóng Thần (160 ST phép)',
    ],
    identity: 'Xoay chiêu cực nhanh, kiểm soát tuyến đầu',
  },
  jungle: {
    id: 'jungle',
    kind: 'origin',
    name: 'Rừng Săn Mồi',
    subtitle: 'Đàn Sói Đi Săn',
    color: '#10b981',
    icon: '🐺',
    thresholds: [2, 4, 6],
    bonuses: [
      '+12% Tốc Đánh, +6% Hút Máu',
      '+22% Tốc Đánh, +12% Hút Máu + triệu hồi 1 Sói Bóng Đêm',
      '+38% Tốc Đánh, +20% Hút Máu + 2 Sói + Cuồng Nộ khi hạ gục',
    ],
    identity: 'Càn quét snowball, ám sát tuyến sau',
  },
  butterfly: {
    id: 'butterfly',
    kind: 'origin',
    name: 'Cánh Bướm',
    subtitle: 'Phấn Hoa Huyễn Ảnh',
    color: '#ec4899',
    icon: '🦋',
    thresholds: [2, 4, 6],
    bonuses: [
      '+9% Né Tránh, +12 AP',
      '+15% Né Tránh, +22 AP, giảm 15% ST cận chiến địch',
      '+24% Né Tránh, +40 AP, giảm 25% ST địch + lướt an toàn dưới 40% HP',
    ],
    identity: 'Khó chạm, cấu rỉa phép dẻo dai',
  },
  sky: {
    id: 'sky',
    kind: 'origin',
    name: 'Bầu Trời',
    subtitle: 'Không Kích Tốc Hành',
    color: '#60a5fa',
    icon: '🦅',
    thresholds: [2, 4, 6],
    bonuses: [
      '+1 Tầm Đánh (tầm xa), +17% Đánh Kép',
      '+1 Tầm Đánh, +32% Đánh Kép + đòn thứ 4 tạo Lốc Nhỏ (90 ST phép)',
      '+2 Tầm Đánh, +48% Đánh Kép + triệu hồi 1 Linh Ưng Tốc Chiến',
    ],
    identity: 'Bắn rỉa tầm cực xa, áp chế tướng chậm',
  },
  plains: {
    id: 'plains',
    kind: 'origin',
    name: 'Thảo Nguyên',
    subtitle: 'Bầy Đàn Kiên Cố',
    color: '#eab308',
    icon: '🦏',
    thresholds: [2, 4, 6],
    bonuses: [
      'Khiên 18% MaxHP đầu trận, +15 Giáp/KP',
      'Khiên 30% MaxHP, +30 Giáp/KP + triệu hồi 1 Cừu Tuyết Hộ Mệnh',
      'Khiên 46% MaxHP, +50 Giáp/KP + 2 Cừu + Phản 22% ST cận chiến',
    ],
    identity: 'Bức tường thép chống dồn sát thương',
  },
  cartoon: {
    id: 'cartoon',
    kind: 'origin',
    name: 'Ảo Ảnh Hoạt Hình',
    subtitle: 'Đột Biến Biếm Họa',
    color: '#f472b6',
    icon: '✨',
    thresholds: [2, 4, 6],
    bonuses: [
      'Triệu hồi 1 Spino Chibi (52% chỉ số tướng mạnh nhất)',
      'Spino Chibi 72% + mỗi 5s Bơm Bóng 1 thú nhà (+25% HP/STVL)',
      '2 Spino Chibi (100%) + 1 lần né chết hóa Gà Con nổ 280 ST & sống lại 35% HP',
    ],
    identity: 'Độc bản vui nhộn, lật kèo đầy bất ngờ',
  },
};

export const ELEMENT_DEFS: Record<ElementId, TraitDef> = {
  fire: {
    id: 'fire',
    kind: 'element',
    name: 'Hỏa',
    subtitle: 'Thiêu Đốt',
    color: '#f97316',
    icon: '🔥',
    thresholds: [2, 4, 6],
    bonuses: [
      'Thiêu Đốt 3.6% MaxHP, +8% STVL/+10 AP & -30% hồi máu',
      'Thiêu Đốt 6.2% MaxHP + +22% STVL/+22 AP',
      'Thiêu Đốt 9.5% MaxHP + hạ gục nổ lan 18% MaxHP',
    ],
    identity: 'Khắc chế Độc (+12%) & đội hình Tank',
  },
  ice: {
    id: 'ice',
    kind: 'element',
    name: 'Băng',
    subtitle: 'Tê Cóng',
    color: '#38bdf8',
    icon: '❄️',
    thresholds: [2, 4, 6],
    bonuses: [
      'Đòn đánh Tê Cóng (-18% Tốc Đánh 2s)',
      '-30% Tốc Đánh + 4 tầng Đóng Băng 1.2s',
      '-42% Tốc Đánh + Đóng Băng 1.6s & vỡ băng gây 180 ST chuẩn',
    ],
    identity: 'Khắc chế Hỏa (+12%) & đội hình Tốc Đánh cao',
  },
  lightning: {
    id: 'lightning',
    kind: 'element',
    name: 'Lôi',
    subtitle: 'Chuỗi Sét',
    color: '#facc15',
    icon: '⚡',
    thresholds: [2, 4, 6],
    bonuses: [
      '+22% Chí Mạng; chí mạng giật sét 2 mục tiêu (78 ST)',
      '+38% Chí Mạng; sét nảy 3 mục tiêu (145 ST)',
      '+56% Chí Mạng; sét nảy 5 mục tiêu (235 ST) & -20% Giáp/KP',
    ],
    identity: 'Khắc chế Băng (+12%), sát thương lan bùng nổ',
  },
  poison: {
    id: 'poison',
    kind: 'element',
    name: 'Độc & Tự Nhiên',
    subtitle: 'Nọc Độc & Tái Sinh',
    color: '#22c55e',
    icon: '🌿',
    thresholds: [2, 4, 6],
    bonuses: [
      'Nọc Độc tối đa 5 tầng (14 ST/s) + cả đội hồi 2.5% HP/s',
      'Nọc Độc 26 ST/s + -18% Giáp/KP + hồi 4.5% HP/s',
      'Nọc Độc 42 ST/s + -32% Giáp/KP + hồi 7.5% HP/s',
    ],
    identity: 'Khắc chế Lôi (+12%), bào mòn giao tranh dài',
  },
  shadow: {
    id: 'shadow',
    kind: 'element',
    name: 'Hắc Ám',
    subtitle: 'Xuyên Giáp & Kết Liễu',
    color: '#a855f7',
    icon: '🌑',
    thresholds: [2, 4, 6],
    bonuses: [
      'Xuyên 22% Giáp/KP; kết liễu địch dưới 11% HP',
      'Xuyên 38% Giáp/KP; kết liễu 16% HP + hồi 15% HP',
      'Xuyên 54% Giáp/KP; kết liễu 24% HP + hồi 25% HP & 20 Mana',
    ],
    identity: 'Tương khắc Thánh Quang (+10%), dứt điểm gọn',
  },
  holy: {
    id: 'holy',
    kind: 'element',
    name: 'Thánh Quang',
    subtitle: 'Thánh Hộ',
    color: '#fde047',
    icon: '☀️',
    thresholds: [2, 4, 6],
    bonuses: [
      'Dưới 50% HP: Khiên 35% MaxHP + Thanh Tẩy + +28% STVL/AP',
      'Khiên 52% MaxHP + Thanh Tẩy + +42% STVL/AP',
      'Khiên 72% MaxHP + Thanh Tẩy + +58% STVL/AP & hồi 25% HP đội khi ngã',
    ],
    identity: 'Tương khắc Hắc Ám (+10%), phản công cực mạnh',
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
