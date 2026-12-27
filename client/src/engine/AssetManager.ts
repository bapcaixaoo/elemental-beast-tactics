import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { getIconPath, getModelFacingOffsetY, type IconKey } from '@ebt/shared';

interface CacheEntry {
  url: string;
  gltf: GLTF;
  refs: number;
  lastUsed: number;
}

export interface SpawnedModel {
  root: THREE.Group;
  mixer: THREE.AnimationMixer | null;
  clips: THREE.AnimationClip[];
  actions: Map<string, THREE.AnimationAction>;
  materials: THREE.MeshStandardMaterial[];
  baseEmissive: number[];
  url: string;
  hasSkeleton: boolean;
}

const MAX_MODEL_CACHE = 36;

class AssetManagerClass {
  private loader: GLTFLoader;
  private cache = new Map<string, CacheEntry>();
  private loading = new Map<string, Promise<GLTF>>();
  private kenneyCache = new Map<string, GLTF>();
  private iconTexLoader = new THREE.TextureLoader();
  private iconTexCache = new Map<string, THREE.Texture>();

  constructor() {
    this.loader = new GLTFLoader();
    this.loader.setMeshoptDecoder(MeshoptDecoder);
  }

  public async preload(urls: string[]): Promise<void> {
    const uniq = Array.from(new Set(urls)).slice(0, 18);
    await Promise.allSettled(uniq.map((u) => this.loadRaw(u)));
  }

  public isLoaded(url: string): boolean {
    return this.cache.has(url);
  }

  private async loadRaw(url: string): Promise<GLTF> {
    const cached = this.cache.get(url);
    if (cached) {
      cached.lastUsed = performance.now();
      return cached.gltf;
    }
    const inflight = this.loading.get(url);
    if (inflight) return inflight;

    const promise = new Promise<GLTF>((resolve, reject) => {
      this.loader.load(
        url,
        (gltf) => {
          this.ensureColorSpace(gltf.scene);
          this.cache.set(url, { url, gltf, refs: 0, lastUsed: performance.now() });
          this.loading.delete(url);
          this.evictIfNeeded();
          resolve(gltf);
        },
        undefined,
        (err) => {
          this.loading.delete(url);
          reject(err);
        }
      );
    });
    this.loading.set(url, promise);
    return promise;
  }

  public async loadKenney(url: string): Promise<GLTF | null> {
    if (this.kenneyCache.has(url)) return this.kenneyCache.get(url)!;
    try {
      const gltf = await new Promise<GLTF>((resolve, reject) => {
        this.loader.load(url, resolve, undefined, reject);
      });
      this.ensureColorSpace(gltf.scene);
      this.kenneyCache.set(url, gltf);
      return gltf;
    } catch {
      return null;
    }
  }

  private ensureColorSpace(root: THREE.Object3D): void {
    root.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.frustumCulled = false;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (!m) continue;
        m.visible = true;
        const std = m as THREE.MeshStandardMaterial;
        if (std.map) std.map.colorSpace = THREE.SRGBColorSpace;
        if (std.emissiveMap) std.emissiveMap.colorSpace = THREE.SRGBColorSpace;
        // High-contrast balanced daylight: keep white fur/feathers sculpted (never blown out!)
        if (typeof std.envMapIntensity === 'number') std.envMapIntensity = 0.80;
        if (typeof std.metalness === 'number') std.metalness = Math.min(std.metalness, 0.22);
        if (typeof std.roughness === 'number') std.roughness = Math.max(std.roughness, 0.48);
        if (!std.map && std.color) {
          const lum = 0.299 * std.color.r + 0.587 * std.color.g + 0.114 * std.color.b;
          if (lum < 0.12) {
            std.color.lerp(new THREE.Color(0x94a3b8), 0.22);
          }
        }
        std.needsUpdate = true;
      }
    });
  }

  private evictIfNeeded(): void {
    if (this.cache.size <= MAX_MODEL_CACHE) return;
    const candidates = Array.from(this.cache.values())
      .filter((e) => e.refs <= 0)
      .sort((a, b) => a.lastUsed - b.lastUsed);

    while (this.cache.size > MAX_MODEL_CACHE && candidates.length > 0) {
      const entry = candidates.shift()!;
      this.disposeObject(entry.gltf.scene);
      this.cache.delete(entry.url);
    }
  }

  private disposeObject(obj: THREE.Object3D): void {
    obj.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry?.dispose();
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (!m) continue;
        const std = m as THREE.MeshStandardMaterial;
        std.map?.dispose();
        std.normalMap?.dispose();
        std.roughnessMap?.dispose();
        std.emissiveMap?.dispose();
        m.dispose();
      }
    });
  }

  /**
   * Spawns a beast normalized so its forward face always points toward local +Z.
   * World facing is controlled strictly via root.rotation.y.
   */
  public async spawnBeast(url: string, targetHeight: number): Promise<SpawnedModel> {
    const gltf = await this.loadRaw(url);
    const entry = this.cache.get(url);
    if (entry) {
      entry.refs++;
      entry.lastUsed = performance.now();
    }

    const cloned = skeletonClone(gltf.scene) as THREE.Group;
    let hasSkeleton = false;
    const materials: THREE.MeshStandardMaterial[] = [];
    const baseEmissive: number[] = [];

    cloned.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) hasSkeleton = true;
      if (mesh.isMesh) {
        mesh.frustumCulled = false;
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        // Clone material only if needed? Keep shared for memory unless hit-flashing via safe single color check
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          const std = m as THREE.MeshStandardMaterial;
          if (std && std.emissive && !materials.includes(std)) {
            materials.push(std);
            baseEmissive.push(std.emissive.getHex());
          }
        }
      }
    });

    const root = new THREE.Group();
    const facingPivot = new THREE.Group();
    facingPivot.rotation.y = getModelFacingOffsetY(url);
    facingPivot.add(cloned);
    root.add(facingPivot);

    cloned.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(cloned);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const maxDim = Math.max(0.01, size.y, size.x * 0.65, size.z * 0.65);
    const scale = targetHeight / maxDim;
    cloned.scale.setScalar(scale);
    cloned.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
    cloned.rotation.y = 0;

    let mixer: THREE.AnimationMixer | null = null;
    const actions = new Map<string, THREE.AnimationAction>();
    if (gltf.animations && gltf.animations.length > 0) {
      mixer = new THREE.AnimationMixer(cloned);
      for (const clip of gltf.animations) {
        actions.set(clip.name.toLowerCase(), mixer.clipAction(clip));
      }
      const idle =
        Array.from(actions.entries()).find(([k]) => k.includes('idle') || k.includes('stand'))?.[1] ??
        Array.from(actions.values())[0];
      idle?.play();
    }

    return { root, mixer, clips: gltf.animations ?? [], actions, materials, baseEmissive, url, hasSkeleton };
  }

  public releaseBeast(model: SpawnedModel | null | undefined): void {
    if (!model) return;
    // Always restore shared material emissive so dying mid-hit-flash never leaves models stuck white!
    for (let m = 0; m < model.materials.length; m++) {
      model.materials[m].emissive.setHex(model.baseEmissive[m]);
      model.materials[m].emissiveIntensity = 1.0;
    }
    if (model.mixer) {
      model.mixer.stopAllAction();
      model.mixer.uncacheRoot(model.root);
    }
    const entry = this.cache.get(model.url);
    if (entry && entry.refs > 0) {
      entry.refs--;
      entry.lastUsed = performance.now();
    }
  }

  public trimCache(maxKeep = 24): void {
    if (this.cache.size <= maxKeep) return;
    const candidates = Array.from(this.cache.values())
      .filter((e) => e.refs <= 0)
      .sort((a, b) => a.lastUsed - b.lastUsed);

    while (this.cache.size > maxKeep && candidates.length > 0) {
      const entry = candidates.shift()!;
      this.disposeObject(entry.gltf.scene);
      this.cache.delete(entry.url);
    }
  }

  public loadIconTexture(iconKey: IconKey): THREE.Texture {
    const url = getIconPath(iconKey);
    const cached = this.iconTexCache.get(url);
    if (cached) return cached;
    const tex = this.iconTexLoader.load(url);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    this.iconTexCache.set(url, tex);
    return tex;
  }

  public disposeAll(): void {
    for (const entry of this.cache.values()) {
      this.disposeObject(entry.gltf.scene);
    }
    this.cache.clear();
    this.loading.clear();
    for (const gltf of this.kenneyCache.values()) {
      this.disposeObject(gltf.scene);
    }
    this.kenneyCache.clear();
    for (const tex of this.iconTexCache.values()) {
      tex.dispose();
    }
    this.iconTexCache.clear();
  }
}

export const AssetManager = new AssetManagerClass();
