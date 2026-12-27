import * as THREE from 'three';
import { BEAST_DEFS, TIER_COLORS, getBeastModel } from '@ebt/shared';
import { AssetManager, type SpawnedModel } from './AssetManager';

const PORTRAIT_SIZE = 128;

/**
 * Single-Renderer Offscreen Portrait Cache.
 * Reuses EngineController's lone WebGLRenderer + 1 RenderTarget(128x128) — NEVER spawns a second WebGL context!
 * Processes at most 1 portrait per idle frame so Shop Rolls never stutter.
 */
class PortraitCacheClass {
  private renderer: THREE.WebGLRenderer | null = null;
  private renderTarget: THREE.WebGLRenderTarget | null = null;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(32, 1, 0.1, 20);
  private pixelBuf = new Uint8Array(PORTRAIT_SIZE * PORTRAIT_SIZE * 4);
  private outCanvas: HTMLCanvasElement | null = null;
  private outCtx: CanvasRenderingContext2D | null = null;
  private tmpCanvas: HTMLCanvasElement | null = null;
  private tmpCtx: CanvasRenderingContext2D | null = null;

  private cache = new Map<string, string>();
  private queue: string[] = [];
  private queuedSet = new Set<string>();
  private prefetchedSet = new Set<string>();
  private readyModels = new Map<string, SpawnedModel>();
  private loadingModels = new Set<string>();
  private listeners = new Set<() => void>();
  private prevTarget: THREE.WebGLRenderTarget | null = null;
  private prevClearColor = new THREE.Color();

  constructor() {
    this.camera.position.set(0.46, 0.62, 1.92);
    this.camera.lookAt(0, 0.44, 0);
    const hemi = new THREE.HemisphereLight(0xf1f5f9, 0x1e293b, 1.45);
    const key = new THREE.DirectionalLight(0xfff7ed, 1.4);
    key.position.set(2, 4, 3);
    const rim = new THREE.DirectionalLight(0x38bdf8, 0.7);
    rim.position.set(-2, 2, -2);
    this.scene.add(hemi, key, rim);
  }

  public attachRenderer(renderer: THREE.WebGLRenderer): void {
    this.renderer = renderer;
    if (!this.renderTarget) {
      this.renderTarget = new THREE.WebGLRenderTarget(PORTRAIT_SIZE, PORTRAIT_SIZE, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat,
        depthBuffer: true,
      });
    }
    if (!this.outCanvas && typeof document !== 'undefined') {
      this.outCanvas = document.createElement('canvas');
      this.outCanvas.width = PORTRAIT_SIZE;
      this.outCanvas.height = PORTRAIT_SIZE;
      this.outCtx = this.outCanvas.getContext('2d');
      this.tmpCanvas = document.createElement('canvas');
      this.tmpCanvas.width = PORTRAIT_SIZE;
      this.tmpCanvas.height = PORTRAIT_SIZE;
      this.tmpCtx = this.tmpCanvas.getContext('2d');
    }
  }

  public subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private notify(): void {
    for (const fn of this.listeners) fn();
  }

  public getCached(beastId: string): string | null {
    return this.cache.get(beastId) ?? null;
  }

  public requestPortrait(beastId: string): string | null {
    const existing = this.cache.get(beastId);
    if (existing) return existing;
    if (!BEAST_DEFS[beastId]) return null;
    if (!this.queuedSet.has(beastId)) {
      this.queuedSet.add(beastId);
      this.queue.push(beastId);
    }
    this.prefetchOne(beastId);
    return null;
  }

  private prefetchOne(beastId: string): void {
    if (this.prefetchedSet.has(beastId) || this.loadingModels.has(beastId) || this.readyModels.has(beastId)) return;
    if (this.loadingModels.size >= 2) return; // keep network & decode light
    this.loadingModels.add(beastId);
    const url = getBeastModel(beastId, 1);
    void AssetManager.spawnBeast(url, 0.92)
      .then((model) => {
        this.loadingModels.delete(beastId);
        this.prefetchedSet.add(beastId);
        if (this.cache.has(beastId)) {
          AssetManager.releaseBeast(model);
          return;
        }
        this.readyModels.set(beastId, model);
      })
      .catch(() => {
        this.loadingModels.delete(beastId);
      });
  }

  /** Called once per frame inside EngineController.loop() — renders AT MOST 1 portrait per frame */
  public processBudgetedTick(): void {
    if (this.queue.length === 0 || !this.renderer || !this.renderTarget || !this.outCtx || !this.tmpCtx) {
      return;
    }

    // Keep prefetch pipeline topped up (up to 2 concurrent)
    for (let i = 0; i < Math.min(3, this.queue.length); i++) {
      this.prefetchOne(this.queue[i]);
    }

    // Find first queued beast whose 3D model is already decoded
    const readyIdx = this.queue.findIndex((id) => this.readyModels.has(id));
    if (readyIdx === -1) return;

    const beastId = this.queue.splice(readyIdx, 1)[0];
    this.queuedSet.delete(beastId);
    const model = this.readyModels.get(beastId)!;
    this.readyModels.delete(beastId);

    // Center & slightly turn for dramatic 3/4 headshot (models face +Z)
    model.root.position.set(0, 0, 0);
    model.root.rotation.set(0, -0.32, 0);
    this.scene.add(model.root);

    this.prevTarget = this.renderer.getRenderTarget();
    this.renderer.getClearColor(this.prevClearColor);
    const prevClearAlpha = this.renderer.getClearAlpha();
    this.renderer.setRenderTarget(this.renderTarget);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
    this.renderer.readRenderTargetPixels(this.renderTarget, 0, 0, PORTRAIT_SIZE, PORTRAIT_SIZE, this.pixelBuf);
    this.renderer.setRenderTarget(this.prevTarget);
    this.renderer.setClearColor(this.prevClearColor, prevClearAlpha);

    this.scene.remove(model.root);
    AssetManager.releaseBeast(model);

    // Flip Y into tmpCanvas, then composite onto a crisp tier-colored backdrop
    const imgData = this.tmpCtx.createImageData(PORTRAIT_SIZE, PORTRAIT_SIZE);
    const rowBytes = PORTRAIT_SIZE * 4;
    for (let y = 0; y < PORTRAIT_SIZE; y++) {
      const srcOffset = (PORTRAIT_SIZE - 1 - y) * rowBytes;
      imgData.data.set(this.pixelBuf.subarray(srcOffset, srcOffset + rowBytes), y * rowBytes);
    }
    this.tmpCtx.putImageData(imgData, 0, 0);

    const def = BEAST_DEFS[beastId];
    const tierCol = TIER_COLORS[def?.cost ?? 1] ?? '#94a3b8';
    const grad = this.outCtx.createRadialGradient(
      PORTRAIT_SIZE * 0.5,
      PORTRAIT_SIZE * 0.42,
      8,
      PORTRAIT_SIZE * 0.5,
      PORTRAIT_SIZE * 0.5,
      PORTRAIT_SIZE * 0.72
    );
    grad.addColorStop(0, tierCol + '55');
    grad.addColorStop(1, '#0b1220');
    this.outCtx.clearRect(0, 0, PORTRAIT_SIZE, PORTRAIT_SIZE);
    this.outCtx.fillStyle = grad;
    this.outCtx.fillRect(0, 0, PORTRAIT_SIZE, PORTRAIT_SIZE);
    this.outCtx.drawImage(this.tmpCanvas!, 0, 0);

    const dataUrl = this.outCanvas!.toDataURL('image/webp', 0.82);
    this.cache.set(beastId, dataUrl);
    this.notify();
  }

  public dispose(): void {
    for (const m of this.readyModels.values()) AssetManager.releaseBeast(m);
    this.readyModels.clear();
    this.prefetchedSet.clear();
    this.loadingModels.clear();
    this.queue.length = 0;
    this.queuedSet.clear();
    this.renderTarget?.dispose();
    this.renderTarget = null;
    this.renderer = null;
  }
}

export const PortraitCache = new PortraitCacheClass();
