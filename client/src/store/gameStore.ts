import { create } from 'zustand';
import type { DamageMeterEntry, IconKey, OwnedUnit, RoomStateSnapshot, ShopSlot } from '@ebt/shared';

export type ConnStatus = 'connecting' | 'waking' | 'connected' | 'disconnected' | 'error';
export type CodexTab = 'beasts' | 'traits' | 'items' | 'rules';

export interface BannerData {
  id: number;
  title: string;
  subtitle: string;
  color: string;
  icon: IconKey;
}

export interface HoveredUnitInfo {
  unit: OwnedUnit;
  screenX: number;
  screenY: number;
}

const HIGH_SCORE_KEY = 'ebt_coop_highscore_v1';
const HALL_OF_FAME_KEY = 'ebt_hall_of_fame_v2';

export interface HallOfFameRecord {
  bestLevel: number;
  finalBossClears: number;
  fastestLv25Sec: number | null;
  recentRuns: Array<{
    date: number;
    mode: 'solo' | 'coop';
    reachedLevel: number;
    victoryFinal: boolean;
    durationSec: number;
    mvpDefId: string | null;
  }>;
}

function readHallOfFame(): HallOfFameRecord {
  try {
    const raw = localStorage.getItem(HALL_OF_FAME_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<HallOfFameRecord>;
      return {
        bestLevel: Number(parsed.bestLevel) || 0,
        finalBossClears: Number(parsed.finalBossClears) || 0,
        fastestLv25Sec: typeof parsed.fastestLv25Sec === 'number' ? parsed.fastestLv25Sec : null,
        recentRuns: Array.isArray(parsed.recentRuns) ? parsed.recentRuns.slice(0, 5) : [],
      };
    }
  } catch {
    // ignore
  }
  return { bestLevel: readHighScore(), finalBossClears: 0, fastestLv25Sec: null, recentRuns: [] };
}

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
  codexCostFilter: number;
  showDamageMeter: boolean;
  audioMuted: boolean;
  pingMode: boolean;
  highScore: number;
  hallOfFame: HallOfFameRecord;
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
  setCodexOpen: (open: boolean, tab?: CodexTab, costFilter?: number) => void;
  setShowDamageMeter: (v: boolean) => void;
  setAudioMuted: (m: boolean) => void;
  setPingMode: (v: boolean) => void;
  updateHighScore: (level: number) => void;
  pushBanner: (b: Omit<BannerData, 'id'>) => void;
  resetMatchState: (clearRoom?: boolean) => void;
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
  codexCostFilter: 0,
  showDamageMeter: true,
  audioMuted: readBool('ebt_muted', false),
  pingMode: false,
  highScore: readHighScore(),
  hallOfFame: readHallOfFame(),
  banner: null,

  setConnStatus: (connStatus, wakeMessage = '') => set({ connStatus, wakeMessage }),
  setRoomState: (roomState) => {
    const prev = get().roomState;
    if (roomState) {
      // Automatically wipe transient match state when a new matchEpoch begins!
      const isNewMatch = prev && prev.matchEpoch !== roomState.matchEpoch;
      if (isNewMatch) {
        get().resetMatchState(false);
      }
      const me = roomState.players[roomState.mySide];
      set({
        roomState,
        myShop: me.shop,
        myGold: me.gold,
        myInterest: me.interest,
        myFreeRolls: me.freeRolls,
        myShopLocked: me.shopLocked,
        ...(roomState.phase === 'prep' ? { combatClock: 0, combatOvertime: false } : {}),
      });

      const enteringSummary =
        (roomState.phase === 'game_over' || roomState.phase === 'victory_final') &&
        prev?.phase !== roomState.phase &&
        roomState.matchSummary;
      if (enteringSummary && roomState.matchSummary) {
        const sum = roomState.matchSummary;
        if (sum.reachedLevel > get().highScore) {
          get().updateHighScore(sum.reachedLevel);
        }
        const curHof = get().hallOfFame;
        const nextHof: HallOfFameRecord = {
          bestLevel: Math.max(curHof.bestLevel, sum.reachedLevel),
          finalBossClears: curHof.finalBossClears + (sum.victoryFinal ? 1 : 0),
          fastestLv25Sec: sum.victoryFinal
            ? curHof.fastestLv25Sec === null
              ? sum.durationSec
              : Math.min(curHof.fastestLv25Sec, sum.durationSec)
            : curHof.fastestLv25Sec,
          recentRuns: [
            {
              date: Date.now(),
              mode: sum.mode,
              reachedLevel: sum.reachedLevel,
              victoryFinal: sum.victoryFinal,
              durationSec: sum.durationSec,
              mvpDefId: sum.mvp?.defId ?? null,
            },
            ...curHof.recentRuns,
          ].slice(0, 5),
        };
        try {
          localStorage.setItem(HALL_OF_FAME_KEY, JSON.stringify(nextHof));
        } catch {
          // ignore
        }
        set({ hallOfFame: nextHof });
      }
    } else {
      get().resetMatchState(true);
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
  setCodexOpen: (codexOpen, tab, costFilter) =>
    set((s) => ({
      codexOpen,
      codexTab: tab ?? s.codexTab,
      codexCostFilter: costFilter !== undefined ? costFilter : codexOpen ? s.codexCostFilter : 0,
    })),
  setShowDamageMeter: (showDamageMeter) => set({ showDamageMeter }),
  setAudioMuted: (audioMuted) => {
    try { localStorage.setItem('ebt_muted', audioMuted ? '1' : '0'); } catch { /* ignore */ }
    set({ audioMuted });
  },
  setPingMode: (pingMode) => set({ pingMode }),
  updateHighScore: (level) => {
    const best = Math.max(get().highScore, Math.floor(level));
    try { localStorage.setItem(HIGH_SCORE_KEY, String(best)); } catch { /* ignore */ }
    set({ highScore: best });
  },
  pushBanner: (b) => {
    if (bannerTimer) clearTimeout(bannerTimer);
    set({ banner: { ...b, id: bannerSeq++ } });
    bannerTimer = setTimeout(() => {
      bannerTimer = null;
      set({ banner: null });
    }, 2600);
  },
  resetMatchState: (clearRoom = false) => {
    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    if (bannerTimer) {
      clearTimeout(bannerTimer);
      bannerTimer = null;
    }
    set({
      combatClock: 0,
      combatOvertime: false,
      damageMeter: [],
      toastError: null,
      banner: null,
      draggingItemIndex: null,
      draggingRemover: false,
      selectedUnitUid: null,
      hoveredUnit: null,
      hoveredTooltip: null,
      codexCostFilter: 0,
      pingMode: false,
      ...(clearRoom
        ? {
            roomState: null,
            myShop: [],
            myGold: 0,
            myInterest: 0,
            myFreeRolls: 0,
            myShopLocked: false,
          }
        : {}),
    });
  },
}));

/** Clean standalone helper to wipe match/UI store state & timers on End Game / Reset / Unmount */
export function resetGameStore(clearRoom = false): void {
  useGameStore.getState().resetMatchState(clearRoom);
}
