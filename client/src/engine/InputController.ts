import * as THREE from 'three';
import {
  BENCH_SIZE,
  SPELL_DEFS,
  TILE_SIZE,
  benchToWorld,
  boardToWorld,
  worldToBench,
  worldToBoard,
  type SpellSlot,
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
  sendCastSpell: (slot: SpellSlot, x: number, z: number, targetUid?: string) => void;
  onHoverUnitChange: (uid: string | null, sx: number, sy: number) => void;
  onHighlightBoard: (pos: { x: number; z: number } | null, rangeTiles?: number, spellColor?: string) => void;
}

/** O(1) Mathematical Plane(y=0) raycaster — strictly NO intersectObjects(scene.children, true)! */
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
    const bCell = worldToBoard(worldX, worldZ);
    if (bCell) {
      const u = me.board.find((x) => x.col === bCell.col && x.row === bCell.row);
      if (u) return u.uid;
    }
    const benchIdx = worldToBench(worldX, worldZ, st.mySide);
    if (benchIdx !== null) {
      const u = me.bench.find((x) => x.benchIndex === benchIdx);
      if (u) return u.uid;
    }
    return null;
  }

  private onPointerMove = (e: PointerEvent) => {
    const pt = this.getGroundPoint(e.clientX, e.clientY);
    if (!pt) {
      this.hoveredUid = null;
      this.cb.onHoverUnitChange(null, 0, 0);
      this.cb.onHighlightBoard(null);
      return;
    }
    const store = useGameStore.getState();
    if (store.activeSpellSlot && store.roomState) {
      const spId = store.roomState.players[store.roomState.mySide].spells[store.activeSpellSlot];
      const sp = SPELL_DEFS[spId];
      this.cb.onHighlightBoard({ x: pt.x, z: pt.z }, sp?.radius ?? 1.8, sp?.color ?? '#f97316');
      return;
    }

    const uid = this.findMyUnitAt(pt.x, pt.z);
    if (uid !== this.hoveredUid) {
      this.hoveredUid = uid;
    }
    this.cb.onHoverUnitChange(uid, e.clientX, e.clientY);

    const bCell = worldToBoard(pt.x, pt.z);
    if (bCell && store.roomState) {
      const wp = boardToWorld(bCell.col, bCell.row);
      this.cb.onHighlightBoard({ x: wp.x, z: wp.z });
    } else if (store.roomState) {
      const bi = worldToBench(pt.x, pt.z, store.roomState.mySide);
      if (bi !== null && bi < BENCH_SIZE) {
        const bp = benchToWorld(store.roomState.mySide, bi);
        this.cb.onHighlightBoard({ x: bp.x, z: bp.z });
      } else {
        this.cb.onHighlightBoard(null);
      }
    }
  };

  private onPointerDown = (e: PointerEvent) => {
    AudioManager.unlock();
    const store = useGameStore.getState();
    const st = store.roomState;
    if (!st) return;

    // Right click cancels targeting / selection
    if (e.button === 2) {
      store.setActiveSpellSlot(null);
      store.setSelectedUnitUid(null);
      store.setDraggingItemIndex(null);
      store.setDraggingRemover(false);
      this.cb.onHighlightBoard(null);
      return;
    }
    if (e.button !== 0) return;

    const pt = this.getGroundPoint(e.clientX, e.clientY);
    if (!pt) return;

    // Active Tamer Spell cast
    if (store.activeSpellSlot && st.phase === 'combat') {
      this.cb.sendCastSpell(store.activeSpellSlot, pt.x, pt.z);
      store.setActiveSpellSlot(null);
      this.cb.onHighlightBoard(null);
      return;
    }

    // Equip item / remover click target
    const clickedUid = this.findMyUnitAt(pt.x, pt.z);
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

    if (st.phase !== 'prep') return;

    // Click-to-select & click-to-move/swap (great on laptop trackpads!)
    if (store.selectedUnitUid) {
      const bCell = worldToBoard(pt.x, pt.z);
      if (bCell) {
        const minCol = st.mySide === 0 ? 0 : 4;
        const maxCol = st.mySide === 0 ? 3 : 7;
        if (bCell.col >= minCol && bCell.col <= maxCol) {
          this.cb.sendMoveUnit(store.selectedUnitUid, 'board', bCell.col, bCell.row);
          AudioManager.playSfx('sfx_place');
        }
        store.setSelectedUnitUid(null);
        return;
      }
      const bi = worldToBench(pt.x, pt.z, st.mySide);
      if (bi !== null) {
        this.cb.sendMoveUnit(store.selectedUnitUid, 'bench', undefined, undefined, bi);
        AudioManager.playSfx('sfx_place');
        store.setSelectedUnitUid(null);
        return;
      }
      store.setSelectedUnitUid(null);
    } else if (clickedUid) {
      store.setSelectedUnitUid(clickedUid);
      this.dragStartUid = clickedUid;
      this.dragStartX = e.clientX;
      this.dragStartY = e.clientY;
      AudioManager.playSfx('ui_select');
    }
  };

  private onPointerUp = (e: PointerEvent) => {
    if (!this.dragStartUid) return;
    const moved = Math.hypot(e.clientX - this.dragStartX, e.clientY - this.dragStartY);
    const uid = this.dragStartUid;
    this.dragStartUid = null;
    if (moved < 10) return; // Keep click-to-select behavior for trackpad taps

    const store = useGameStore.getState();
    const st = store.roomState;
    if (!st || st.phase !== 'prep') return;
    const pt = this.getGroundPoint(e.clientX, e.clientY);
    if (!pt) return;

    const bCell = worldToBoard(pt.x, pt.z);
    if (bCell) {
      const minCol = st.mySide === 0 ? 0 : 4;
      const maxCol = st.mySide === 0 ? 3 : 7;
      if (bCell.col >= minCol && bCell.col <= maxCol) {
        this.cb.sendMoveUnit(uid, 'board', bCell.col, bCell.row);
        AudioManager.playSfx('sfx_place');
      }
      store.setSelectedUnitUid(null);
      return;
    }
    const bi = worldToBench(pt.x, pt.z, st.mySide);
    if (bi !== null) {
      this.cb.sendMoveUnit(uid, 'bench', undefined, undefined, bi);
      AudioManager.playSfx('sfx_place');
      store.setSelectedUnitUid(null);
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
      store.setActiveSpellSlot(null);
      store.setSelectedUnitUid(null);
      store.setDraggingItemIndex(null);
      store.setDraggingRemover(false);
      store.setCompendiumOpen(false);
      this.cb.onHighlightBoard(null);
      return;
    }

    if (key === 'm') {
      store.setBgmMuted(!store.bgmMuted);
      AudioManager.applyVolumes();
      return;
    }
    if (key === 'n') {
      AudioManager.nextBgm();
      return;
    }
    if (key === 'f') {
      if (!document.fullscreenElement) {
        void document.documentElement.requestFullscreen?.();
      } else {
        void document.exitFullscreen?.();
      }
      return;
    }

    const st = store.roomState;
    if (!st || st.phase === 'lobby' || st.phase === 'game_over') return;

    if (key === ' ') {
      e.preventDefault();
      if (st.phase === 'prep') {
        this.cb.sendToggleReady();
        AudioManager.playSfx('ui_confirm');
      }
      return;
    }

    if (['1', '2', '3', '4', '5'].includes(key)) {
      if (st.phase === 'prep') {
        this.cb.sendBuyShop(Number(key) - 1);
      }
      return;
    }

    if (key === 'd') {
      if (st.phase === 'prep') this.cb.sendRoll();
      return;
    }
    if (key === 'g') {
      if (st.phase === 'prep') this.cb.sendBuyXp();
      return;
    }
    if (key === 's') {
      const uid = this.hoveredUid ?? store.selectedUnitUid;
      if (st.phase === 'prep' && uid) {
        const me = st.players[st.mySide];
        const unit = [...me.board, ...me.bench].find((u) => u.uid === uid);
        if (unit && unit.star === 3 && !e.shiftKey) {
          store.showError('Giữ Shift + S để bán Linh Thú 3★!');
          return;
        }
        this.cb.sendSellUnit(uid);
        store.setSelectedUnitUid(null);
      }
      return;
    }

    if (key === 'q' || key === 'w' || key === 'e') {
      if (st.phase === 'combat') {
        const slot = key.toUpperCase() as SpellSlot;
        store.setActiveSpellSlot(store.activeSpellSlot === slot ? null : slot);
        AudioManager.playSfx('ui_switch');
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

export { TILE_SIZE };
