import * as THREE from 'three';
import {
  BENCH_SIZE,
  benchToWorld,
  hexToWorld,
  isAllyPrepHex,
  worldToBench,
  worldToHex,
  type HexCoord,
} from '@ebt/shared';
import { useGameStore } from '../store/gameStore';
import { AudioManager } from '../audio/AudioManager';

export interface InputCallbacks {
  sendBuyShop: (index: number) => void;
  sendRoll: () => void;
  sendBuyXp: () => void;
  sendSellUnit: (uid: string) => void;
  sendMoveUnit: (uid: string, toLocation: 'board' | 'bench', col?: number, row?: number, benchIndex?: number) => void;
  sendEquipItem: (itemIndex: number, uid: string) => void;
  sendUseRemover: (uid: string) => void;
  sendToggleReady: () => void;
  sendPingHex: (col: number, row: number) => void;
  onHoverUnitChange: (uid: string | null, sx: number, sy: number) => void;
  onHighlightHex: (pos: { x: number; z: number } | null, color?: number) => void;
  onShowValidDrops: (show: boolean) => void;
}

/** O(1) Plane(y=0) -> cubeRound Hex Raycaster (ZERO intersectObjects(scene.children)!) */
export class InputController {
  private raycaster = new THREE.Raycaster();
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private hitPoint = new THREE.Vector3();
  private ndc = new THREE.Vector2();

  private canvas: HTMLCanvasElement;
  private camera: THREE.PerspectiveCamera;
  private cb: InputCallbacks;
  private hoveredUid: string | null = null;
  private dragStartUid: string | null = null;
  private dragStartX = 0;
  private dragStartY = 0;

  constructor(canvas: HTMLCanvasElement, camera: THREE.PerspectiveCamera, cb: InputCallbacks) {
    this.canvas = canvas;
    this.camera = camera;
    this.cb = cb;
    this.bind();
  }

  private getGroundPoint(clientX: number, clientY: number): THREE.Vector3 | null {
    const rect = this.canvas.getBoundingClientRect();
    this.ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.ndc, this.camera);
    return this.raycaster.ray.intersectPlane(this.groundPlane, this.hitPoint);
  }

  private findMyUnitAt(worldX: number, worldZ: number): string | null {
    const st = useGameStore.getState().roomState;
    if (!st) return null;
    const me = st.players[st.mySide];

    const benchIdx = worldToBench(worldX, worldZ);
    if (benchIdx !== null) {
      const bu = me.bench.find((x) => x.benchIndex === benchIdx);
      if (bu) return bu.uid;
    }

    if (st.phase === 'prep') {
      const h = worldToHex(worldX, worldZ);
      if (h) {
        const u = me.board.find((x) => x.col === h.col && x.row === h.row);
        if (u) return u.uid;
      }
    }
    return null;
  }

  private getHoveredHex(worldX: number, worldZ: number): HexCoord | null {
    return worldToHex(worldX, worldZ);
  }

  private onPointerMove = (e: PointerEvent) => {
    const pt = this.getGroundPoint(e.clientX, e.clientY);
    if (!pt) {
      this.hoveredUid = null;
      this.cb.onHoverUnitChange(null, 0, 0);
      this.cb.onHighlightHex(null);
      return;
    }

    const store = useGameStore.getState();
    const st = store.roomState;
    const uid = this.findMyUnitAt(pt.x, pt.z);
    if (uid !== this.hoveredUid) this.hoveredUid = uid;
    this.cb.onHoverUnitChange(uid, e.clientX, e.clientY);

    const h = this.getHoveredHex(pt.x, pt.z);
    if (h && st) {
      const wp = hexToWorld(h.col, h.row);
      const valid = st.phase === 'prep' && isAllyPrepHex(h.col, h.row, st.mySide, st.mode);
      this.cb.onHighlightHex(wp, valid ? 0x22d3ee : 0x94a3b8);
      return;
    }
    const bi = worldToBench(pt.x, pt.z);
    if (bi !== null && bi < BENCH_SIZE) {
      this.cb.onHighlightHex(benchToWorld(bi), 0xfacc15);
    } else {
      this.cb.onHighlightHex(null);
    }
  };

  private onPointerDown = (e: PointerEvent) => {
    AudioManager.unlock();
    const store = useGameStore.getState();
    const st = store.roomState;
    if (!st) return;

    if (e.button === 2) {
      store.setSelectedUnitUid(null);
      store.setDraggingItemIndex(null);
      store.setDraggingRemover(false);
      store.setPingMode(false);
      this.cb.onShowValidDrops(false);
      return;
    }
    if (e.button !== 0) return;

    const pt = this.getGroundPoint(e.clientX, e.clientY);
    if (!pt) return;

    // Co-op Tactical Hex Ping: Alt + Click OR Ping Mode [Q]
    if (e.altKey || store.pingMode) {
      const h = worldToHex(pt.x, pt.z);
      if (h) {
        this.cb.sendPingHex(h.col, h.row);
        store.setPingMode(false);
        return;
      }
    }

    const clickedUid = this.findMyUnitAt(pt.x, pt.z);

    // Equip item / remover click target (board+bench in prep, bench-only in combat)
    if (store.draggingItemIndex !== null && clickedUid) {
      this.cb.sendEquipItem(store.draggingItemIndex, clickedUid);
      store.setDraggingItemIndex(null);
      AudioManager.playSfx('ui_drop');
      return;
    }
    if (store.draggingRemover && clickedUid) {
      this.cb.sendUseRemover(clickedUid);
      store.setDraggingRemover(false);
      AudioManager.playSfx('ui_drop');
      return;
    }

    if (st.phase !== 'prep' && st.phase !== 'combat') return;

    // Click-to-select & click-to-move/swap
    if (store.selectedUnitUid) {
      const bi = worldToBench(pt.x, pt.z);
      if (bi !== null) {
        this.cb.sendMoveUnit(store.selectedUnitUid, 'bench', undefined, undefined, bi);
        AudioManager.playSfx('sfx_place');
        store.setSelectedUnitUid(null);
        this.cb.onShowValidDrops(false);
        return;
      }

      if (st.phase === 'prep') {
        const h = worldToHex(pt.x, pt.z);
        if (h && isAllyPrepHex(h.col, h.row, st.mySide, st.mode)) {
          this.cb.sendMoveUnit(store.selectedUnitUid, 'board', h.col, h.row);
          AudioManager.playSfx('sfx_place');
        }
      }
      store.setSelectedUnitUid(null);
      this.cb.onShowValidDrops(false);
    } else if (clickedUid) {
      store.setSelectedUnitUid(clickedUid);
      this.dragStartUid = clickedUid;
      this.dragStartX = e.clientX;
      this.dragStartY = e.clientY;
      this.cb.onShowValidDrops(st.phase === 'prep');
      AudioManager.playSfx('ui_select');
    }
  };

  private onPointerUp = (e: PointerEvent) => {
    if (!this.dragStartUid) return;
    const moved = Math.hypot(e.clientX - this.dragStartX, e.clientY - this.dragStartY);
    const uid = this.dragStartUid;
    this.dragStartUid = null;
    if (moved < 10) return;

    const store = useGameStore.getState();
    const st = store.roomState;
    if (!st || (st.phase !== 'prep' && st.phase !== 'combat')) return;
    const pt = this.getGroundPoint(e.clientX, e.clientY);
    if (!pt) return;

    const bi = worldToBench(pt.x, pt.z);
    if (bi !== null) {
      this.cb.sendMoveUnit(uid, 'bench', undefined, undefined, bi);
      AudioManager.playSfx('sfx_place');
      store.setSelectedUnitUid(null);
      this.cb.onShowValidDrops(false);
      return;
    }

    if (st.phase === 'prep') {
      const h = worldToHex(pt.x, pt.z);
      if (h && isAllyPrepHex(h.col, h.row, st.mySide, st.mode)) {
        this.cb.sendMoveUnit(uid, 'board', h.col, h.row);
        AudioManager.playSfx('sfx_place');
        store.setSelectedUnitUid(null);
        this.cb.onShowValidDrops(false);
      }
    }
  };

  private onContextMenu = (e: MouseEvent) => e.preventDefault();

  private onKeyDown = (e: KeyboardEvent) => {
    if (e.repeat) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    AudioManager.unlock();
    const store = useGameStore.getState();
    const key = e.key.toLowerCase();

    if (key === 'escape') {
      store.setSelectedUnitUid(null);
      store.setDraggingItemIndex(null);
      store.setDraggingRemover(false);
      store.setPingMode(false);
      store.setCodexOpen(false);
      this.cb.onShowValidDrops(false);
      return;
    }

    // Codex Book hotkey works in Lobby AND In-Match!
    if (key === 'b' || key === 'i') {
      store.setCodexOpen(!store.codexOpen);
      AudioManager.playSfx(store.codexOpen ? 'ui_close' : 'ui_open');
      return;
    }

    if (key === 'm') {
      store.setAudioMuted(!store.audioMuted);
      AudioManager.applyVolumes();
      return;
    }
    if (key === 'n') {
      AudioManager.nextBgm();
      return;
    }
    if (key === 'f') {
      if (!document.fullscreenElement) void document.documentElement.requestFullscreen?.();
      else void document.exitFullscreen?.();
      return;
    }

    const st = store.roomState;
    if (!st || st.phase === 'lobby' || st.phase === 'game_over' || st.phase === 'victory_final') return;

    if (key === 'q') {
      store.setPingMode(!store.pingMode);
      AudioManager.playSfx('ui_select');
      return;
    }

    if (key === ' ') {
      e.preventDefault();
      if (st.phase === 'prep') {
        this.cb.sendToggleReady();
        AudioManager.playSfx('ui_confirm');
      }
      return;
    }

    // Economy & Bench shortcuts UNLOCKED in BOTH prep and combat!
    if (st.phase === 'prep' || st.phase === 'combat') {
      if (['1', '2', '3', '4', '5'].includes(key)) {
        this.cb.sendBuyShop(Number(key) - 1);
        return;
      }
      if (key === 'd') {
        this.cb.sendRoll();
        return;
      }
      if (key === 'g') {
        this.cb.sendBuyXp();
        return;
      }
      if (key === 'e' || key === 'x') {
        const uid = this.hoveredUid ?? store.selectedUnitUid;
        if (!uid) return;
        const me = st.players[st.mySide];
        const unit = [...me.board, ...me.bench].find((u) => u.uid === uid);
        if (!unit) return;
        if (st.phase === 'combat' && unit.location !== 'bench') {
          store.showError('Trong giao tranh chỉ bán được thú trên Hàng Chờ!');
          return;
        }
        if (unit.star === 3 && !e.shiftKey) {
          store.showError('Giữ Shift + E/X để bán Linh Thú 3★!');
          return;
        }
        this.cb.sendSellUnit(uid);
        store.setSelectedUnitUid(null);
        this.cb.onShowValidDrops(false);
      }
    }
  };

  private bind(): void {
    this.canvas.addEventListener('pointermove', this.onPointerMove);
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointerup', this.onPointerUp);
    this.canvas.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('keydown', this.onKeyDown);
  }

  public dispose(): void {
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('keydown', this.onKeyDown);
  }
}
