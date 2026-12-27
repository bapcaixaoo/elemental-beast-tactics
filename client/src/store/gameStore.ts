import { create } from 'zustand';
import type { DamageMeterEntry, OwnedUnit, RoomStateSnapshot, ShopSlot } from '@ebt/shared';

export type ConnStatus = 'connecting' | 'waking' | 'connected' | 'disconnected' | 'error';
export type CodexTab = 'beasts' | 'traits' | 'items' | 'rules';

export interface BannerData {
  id: number;
  title: string;
  subtitle: string;
  color: string;
  emote: string;
}

export interface HoveredUnitInfo {
  unit: OwnedUnit;
  screenX: number;
  screenY: number;
}

const HIGH_SCORE_KEY = 'ebt_coop_highscore_v1';

function readBool(key: string, fallback: boolean): boolean {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : v === '1';
  } catch {
    return fallback;
  }
}

function readHighScore(): number {
  try {
    const v = Number(localStorage.getItem(HIGH_SCORE_KEY));
    return Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
  } catch {
    return 0;
  }
}

interface GameStore {
  connStatus: ConnStatus;
  wakeMessage: string;
  roomState: RoomStateSnapshot | null;
  toastError: string | null;

  // Low-frequency combat HUD slice (throttled to ~2 Hz)
  combatClock: number;
  combatOvertime: boolean;
  damageMeter: DamageMeterEntry[];

  // Dedicated flat shop slice (updated by shop_delta so pressing Roll D never re-renders unrelated UI or 3D!)
  myShop: ShopSlot[];
  myGold: number;
  myInterest: number;
  myFreeRolls: number;
  myShopLocked: boolean;

  // UI interactions
  draggingItemIndex: number | null;
  draggingRemover: boolean;
  selectedUnitUid: string | null;
  hoveredUnit: HoveredUnitInfo | null;
  hoveredTooltip: { text: string; color: string; x: number; y: number } | null;
  codexOpen: boolean;
  codexTab: CodexTab;
  showDamageMeter: boolean;
  audioMuted: boolean;
  highScore: number;
  banner: BannerData | null;

  setConnStatus: (s: ConnStatus, wakeMessage?: string) => void;
  setRoomState: (s: RoomStateSnapshot | null) => void;
  applyShopDelta: (d: { shop: ShopSlot[]; gold: number; interest: number; freeRolls: number; shopLocked: boolean }) => void;
  showError: (msg: string) => void;
  setCombatHud: (clock: number, overtime: boolean, damageMeter?: DamageMeterEntry[]) => void;
  setDraggingItemIndex: (idx: number | null) => void;
  setDraggingRemover: (v: boolean) => void;
  setSelectedUnitUid: (uid: string | null) => void;
  setHoveredUnit: (info: HoveredUnitInfo | null) => void;
  setHoveredTooltip: (p: { text: string; color: string; x: number; y: number } | null) => void;
  setCodexOpen: (open: boolean, tab?: CodexTab) => void;
  setShowDamageMeter: (v: boolean) => void;
  setAudioMuted: (m: boolean) => void;
  updateHighScore: (level: number) => void;
  pushBanner: (b: Omit<BannerData, 'id'>) => void;
}

let bannerSeq = 1;
let toastTimer: ReturnType<typeof setTimeout> | null = null;
let bannerTimer: ReturnType<typeof setTimeout> | null = null;

export const useGameStore = create<GameStore>((set, get) => ({
  connStatus: 'connecting',
  wakeMessage: '',
  roomState: null,
  toastError: null,

  combatClock: 0,
  combatOvertime: false,
  damageMeter: [],

  myShop: [],
  myGold: 0,
  myInterest: 0,
  myFreeRolls: 0,
  myShopLocked: false,

  draggingItemIndex: null,
  draggingRemover: false,
  selectedUnitUid: null,
  hoveredUnit: null,
  hoveredTooltip: null,
  codexOpen: false,
  codexTab: 'beasts',
  showDamageMeter: true,
  audioMuted: readBool('ebt_muted', false),
  highScore: readHighScore(),
  banner: null,

  setConnStatus: (connStatus, wakeMessage = '') => set({ connStatus, wakeMessage }),
  setRoomState: (roomState) => {
    if (roomState) {
      const me = roomState.players[roomState.mySide];
      set({
        roomState,
        myShop: me.shop,
        myGold: me.gold,
        myInterest: me.interest,
        myFreeRolls: me.freeRolls,
        myShopLocked: me.shopLocked,
      });
      if (roomState.level > get().highScore && roomState.phase === 'game_over') {
        get().updateHighScore(roomState.level);
      }
    } else {
      set({ roomState: null, myShop: [], myGold: 0, myInterest: 0, myFreeRolls: 0, myShopLocked: false });
    }
  },
  applyShopDelta: (d) =>
    set({
      myShop: d.shop,
      myGold: d.gold,
      myInterest: d.interest,
      myFreeRolls: d.freeRolls,
      myShopLocked: d.shopLocked,
    }),
  showError: (msg) => {
    if (toastTimer) clearTimeout(toastTimer);
    set({ toastError: msg });
    toastTimer = setTimeout(() => set({ toastError: null }), 2400);
  },
  setCombatHud: (combatClock, combatOvertime, damageMeter) =>
    set((s) => ({
      combatClock,
      combatOvertime,
      damageMeter: damageMeter ?? s.damageMeter,
    })),
  setDraggingItemIndex: (draggingItemIndex) => set({ draggingItemIndex, draggingRemover: false }),
  setDraggingRemover: (draggingRemover) => set({ draggingRemover, draggingItemIndex: null }),
  setSelectedUnitUid: (selectedUnitUid) => set({ selectedUnitUid }),
  setHoveredUnit: (hoveredUnit) => set({ hoveredUnit }),
  setHoveredTooltip: (hoveredTooltip) => set({ hoveredTooltip }),
  setCodexOpen: (codexOpen, tab) => set((s) => ({ codexOpen, codexTab: tab ?? s.codexTab })),
  setShowDamageMeter: (showDamageMeter) => set({ showDamageMeter }),
  setAudioMuted: (audioMuted) => {
    try { localStorage.setItem('ebt_muted', audioMuted ? '1' : '0'); } catch { /* ignore */ }
    set({ audioMuted });
  },
  updateHighScore: (level) => {
    const best = Math.max(get().highScore, Math.floor(level));
    try { localStorage.setItem(HIGH_SCORE_KEY, String(best)); } catch { /* ignore */ }
    set({ highScore: best });
  },
  pushBanner: (b) => {
    if (bannerTimer) clearTimeout(bannerTimer);
    set({ banner: { ...b, id: bannerSeq++ } });
    bannerTimer = setTimeout(() => set({ banner: null }), 2700);
  },
}));
