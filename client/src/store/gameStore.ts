import { create } from 'zustand';
import type {
  DamageMeterEntry,
  ItemId,
  OwnedUnit,
  RoomStateSnapshot,
  SpellSlot,
} from '@ebt/shared';

export type ConnStatus = 'connecting' | 'waking' | 'connected' | 'disconnected' | 'error';
export type GraphicsQuality = 'pretty' | 'lite';
export type CompendiumTab = 'traits' | 'items' | 'evolutions' | 'comps';

export interface EvolutionBannerData {
  id: number;
  title: string;
  subtitle: string;
  color: string;
  kind: 'evolve' | 'parry' | 'overtime' | 'modifier' | 'sudden_death';
}

export interface HoveredUnitInfo {
  unit: OwnedUnit;
  screenX: number;
  screenY: number;
  isEnemy?: boolean;
}

interface GameStore {
  connStatus: ConnStatus;
  wakeMessage: string;
  roomState: RoomStateSnapshot | null;
  toastError: string | null;

  // Low-frequency combat HUD slice (NEVER 60fps positions!)
  combatClock: number;
  combatOvertime: boolean;
  combatSpirit: number;
  combatCooldowns: Record<SpellSlot, number>;
  damageMeter: DamageMeterEntry[];

  // UI interactions
  activeSpellSlot: SpellSlot | null;
  draggingItemIndex: number | null;
  draggingRemover: boolean;
  selectedUnitUid: string | null;
  hoveredUnit: HoveredUnitInfo | null;
  hoveredItemPreview: { text: string; color: string; x: number; y: number } | null;
  compendiumOpen: boolean;
  compendiumTab: CompendiumTab;
  pinnedCompId: string | null;
  banner: EvolutionBannerData | null;

  // Settings
  graphicsQuality: GraphicsQuality;
  bgmMuted: boolean;
  sfxMuted: boolean;
  bgmVolume: number;
  sfxVolume: number;
  showChat: boolean;

  // Actions
  setConnStatus: (s: ConnStatus, wakeMessage?: string) => void;
  setRoomState: (s: RoomStateSnapshot | null) => void;
  showError: (msg: string) => void;
  setCombatHud: (
    clock: number,
    overtime: boolean,
    spirit: number,
    cooldowns: Record<SpellSlot, number>,
    damageMeter: DamageMeterEntry[]
  ) => void;
  setActiveSpellSlot: (slot: SpellSlot | null) => void;
  setDraggingItemIndex: (idx: number | null) => void;
  setDraggingRemover: (v: boolean) => void;
  setSelectedUnitUid: (uid: string | null) => void;
  setHoveredUnit: (info: HoveredUnitInfo | null) => void;
  setHoveredItemPreview: (p: { text: string; color: string; x: number; y: number } | null) => void;
  setCompendiumOpen: (open: boolean, tab?: CompendiumTab) => void;
  setPinnedCompId: (id: string | null) => void;
  pushBanner: (b: Omit<EvolutionBannerData, 'id'>) => void;
  clearBanner: () => void;
  setGraphicsQuality: (q: GraphicsQuality) => void;
  setBgmMuted: (m: boolean) => void;
  setSfxMuted: (m: boolean) => void;
  setBgmVolume: (v: number) => void;
  setSfxVolume: (v: number) => void;
  setShowChat: (v: boolean) => void;
}

let bannerSeq = 1;
let toastTimer: ReturnType<typeof setTimeout> | null = null;
let bannerTimer: ReturnType<typeof setTimeout> | null = null;

function readBool(key: string, fallback: boolean): boolean {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : v === '1';
  } catch {
    return fallback;
  }
}

function readNum(key: string, fallback: number): number {
  try {
    const v = localStorage.getItem(key);
    if (v === null) return fallback;
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : fallback;
  } catch {
    return fallback;
  }
}

export const useGameStore = create<GameStore>((set) => ({
  connStatus: 'connecting',
  wakeMessage: '',
  roomState: null,
  toastError: null,

  combatClock: 0,
  combatOvertime: false,
  combatSpirit: 30,
  combatCooldowns: { Q: 0, W: 0, E: 0 },
  damageMeter: [],

  activeSpellSlot: null,
  draggingItemIndex: null,
  draggingRemover: false,
  selectedUnitUid: null,
  hoveredUnit: null,
  hoveredItemPreview: null,
  compendiumOpen: false,
  compendiumTab: 'traits',
  pinnedCompId: null,
  banner: null,

  graphicsQuality: readBool('ebt_lite', false) ? 'lite' : 'pretty',
  bgmMuted: readBool('ebt_bgm_mute', false),
  sfxMuted: readBool('ebt_sfx_mute', false),
  bgmVolume: readNum('ebt_bgm_vol', 0.35),
  sfxVolume: readNum('ebt_sfx_vol', 0.55),
  showChat: false,

  setConnStatus: (connStatus, wakeMessage = '') => set({ connStatus, wakeMessage }),
  setRoomState: (roomState) => set({ roomState }),
  showError: (msg) => {
    if (toastTimer) clearTimeout(toastTimer);
    set({ toastError: msg });
    toastTimer = setTimeout(() => set({ toastError: null }), 2600);
  },
  setCombatHud: (combatClock, combatOvertime, combatSpirit, combatCooldowns, damageMeter) =>
    set({ combatClock, combatOvertime, combatSpirit, combatCooldowns, damageMeter }),
  setActiveSpellSlot: (activeSpellSlot) => set({ activeSpellSlot }),
  setDraggingItemIndex: (draggingItemIndex) => set({ draggingItemIndex, draggingRemover: false }),
  setDraggingRemover: (draggingRemover) => set({ draggingRemover, draggingItemIndex: null }),
  setSelectedUnitUid: (selectedUnitUid) => set({ selectedUnitUid }),
  setHoveredUnit: (hoveredUnit) => set({ hoveredUnit }),
  setHoveredItemPreview: (hoveredItemPreview) => set({ hoveredItemPreview }),
  setCompendiumOpen: (compendiumOpen, tab) =>
    set((s) => ({ compendiumOpen, compendiumTab: tab ?? s.compendiumTab })),
  setPinnedCompId: (pinnedCompId) => set({ pinnedCompId }),
  pushBanner: (b) => {
    if (bannerTimer) clearTimeout(bannerTimer);
    set({ banner: { ...b, id: bannerSeq++ } });
    bannerTimer = setTimeout(() => set({ banner: null }), 2600);
  },
  clearBanner: () => set({ banner: null }),
  setGraphicsQuality: (graphicsQuality) => {
    try { localStorage.setItem('ebt_lite', graphicsQuality === 'lite' ? '1' : '0'); } catch { /* ignore */ }
    set({ graphicsQuality });
  },
  setBgmMuted: (bgmMuted) => {
    try { localStorage.setItem('ebt_bgm_mute', bgmMuted ? '1' : '0'); } catch { /* ignore */ }
    set({ bgmMuted });
  },
  setSfxMuted: (sfxMuted) => {
    try { localStorage.setItem('ebt_sfx_mute', sfxMuted ? '1' : '0'); } catch { /* ignore */ }
    set({ sfxMuted });
  },
  setBgmVolume: (bgmVolume) => {
    try { localStorage.setItem('ebt_bgm_vol', String(bgmVolume)); } catch { /* ignore */ }
    set({ bgmVolume });
  },
  setSfxVolume: (sfxVolume) => {
    try { localStorage.setItem('ebt_sfx_vol', String(sfxVolume)); } catch { /* ignore */ }
    set({ sfxVolume });
  },
  setShowChat: (showChat) => set({ showChat }),
}));
