import * as THREE from 'three';

export interface VfxMeta {
  path: string;
  width: number;
  height: number;
  frameWidth: number;
  frameHeight: number;
  cols: number;
  rows: number;
  frameCount: number;
  fps: number;
  loop: boolean;
}

interface DecalSlot {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  key: string;
  age: number;
  duration: number;
  fps: number;
  loop: boolean;
  baseScale: number;
  followUid?: string;
}

interface PillarSlot {
  group: THREE.Group;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  key: string;
  age: number;
  duration: number;
  fps: number;
}

interface DomeSlot {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  age: number;
  duration: number;
}

interface BillboardSlot {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  active: boolean;
  key: string;
  age: number;
  duration: number;
  fps: number;
  startScale: number;
  endScale: number;
  vy: number;
}

interface ProjectileSlot {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  trail: THREE.Mesh;
  trailMat: THREE.MeshBasicMaterial;
  active: boolean;
  key: string;
  age: number;
  duration: number;
  sx: number;
  sz: number;
  tx: number;
  tz: number;
}

/** Zero-GC 3D VFX Engine turning px_vfx1 & px_vfx2 sprite-sheets into crisp 3D decals, pillars, domes, projectiles & billboards */
export class Vfx3DEngine {
  public readonly group = new THREE.Group();
  private manifest: Record<string, VfxMeta> = {};
  private textures = new Map<string, THREE.Texture>();
  private loadingTex = new Map<string, THREE.Texture>();
  private texLoader = new THREE.TextureLoader();

  private decals: DecalSlot[] = [];
  private pillars: PillarSlot[] = [];
  private domes: DomeSlot[] = [];
  private billboards: BillboardSlot[] = [];
  private projectiles: ProjectileSlot[] = [];

  // Shared geometries for zero GC
  private planeGeo = new THREE.PlaneGeometry(1, 1);
  private cylGeo = new THREE.CylinderGeometry(0.45, 0.72, 3.6, 12, 1, true);
  private sphereGeo = new THREE.SphereGeometry(0.85, 12, 8);
  private trailGeo = new THREE.PlaneGeometry(0.32, 1.35);

  constructor() {
    this.planeGeo.rotateX(-Math.PI / 2);
    this.trailGeo.rotateX(-Math.PI / 2);
    this.initPools();
  }

  public async loadManifest(): Promise<void> {
    try {
      const res = await fetch('/assets/vfx/vfx-manifest.json');
      if (res.ok) this.manifest = (await res.json()) as Record<string, VfxMeta>;
    } catch {
      // ignore
    }
  }

  private getTexture(key: string): THREE.Texture | null {
    const meta = this.manifest[key];
    if (!meta) return null;
    const cached = this.textures.get(key);
    if (cached) return cached;
    if (this.loadingTex.has(key)) return this.loadingTex.get(key)!;

    const tex = this.texLoader.load(meta.path);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.NearestFilter;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.repeat.set(1 / meta.cols, 1 / meta.rows);
    tex.offset.set(0, 1 - 1 / meta.rows);
    this.textures.set(key, tex);
    this.loadingTex.set(key, tex);
    return tex;
  }

  private cloneUvTexture(key: string): THREE.Texture | null {
    const base = this.getTexture(key);
    const meta = this.manifest[key];
    if (!base || !meta) return null;
    const t = base.clone();
    t.needsUpdate = true;
    t.repeat.set(1 / meta.cols, 1 / meta.rows);
    t.offset.set(0, 1 - 1 / meta.rows);
    return t;
  }

  private applyFrame(tex: THREE.Texture | null, key: string, frameIndex: number): void {
    if (!tex) return;
    const meta = this.manifest[key];
    if (!meta) return;
    const f = Math.max(0, Math.min(meta.frameCount - 1, frameIndex));
    const col = f % meta.cols;
    const row = Math.floor(f / meta.cols);
    tex.offset.set(col / meta.cols, 1 - (row + 1) / meta.rows);
  }

  private initPools(): void {
    // 48 Ground Decals (telegraphs, auras, AoE rings)
    for (let i = 0; i < 48; i++) {
      const mat = new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(this.planeGeo, mat);
      mesh.visible = false;
      mesh.position.y = 0.05;
      this.group.add(mesh);
      this.decals.push({ mesh, mat, active: false, key: '', age: 0, duration: 1, fps: 14, loop: false, baseScale: 1 });
    }

    // 24 3D Pillars (level-up, loot-beam, meteor-strike, lightning-strike)
    for (let i = 0; i < 24; i++) {
      const g = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const cyl = new THREE.Mesh(this.cylGeo, mat);
      cyl.position.y = 1.8;
      g.add(cyl);
      g.visible = false;
      this.group.add(g);
      this.pillars.push({ group: g, mat, active: false, key: '', age: 0, duration: 0.8, fps: 16 });
    }

    // 16 translucent 3D Shield Domes
    for (let i = 0; i < 16; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xfde047,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
        wireframe: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(this.sphereGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.domes.push({ mesh, mat, active: false, age: 0, duration: 1.0 });
    }

    // 64 Camera-facing Billboards
    for (let i = 0; i < 64; i++) {
      const mat = new THREE.SpriteMaterial({
        transparent: true,
        opacity: 1,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      this.group.add(sprite);
      this.billboards.push({
        sprite,
        mat,
        active: false,
        key: '',
        age: 0,
        duration: 0.5,
        fps: 18,
        startScale: 1,
        endScale: 1.6,
        vy: 0.5,
      });
    }

    // 32 Projectiles with TrailMesh
    const projGeo = new THREE.PlaneGeometry(0.95, 0.5);
    projGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 32; i++) {
      const mat = new THREE.MeshBasicMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(projGeo, mat);
      mesh.visible = false;

      const trailMat = new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const trail = new THREE.Mesh(this.trailGeo, trailMat);
      trail.visible = false;

      this.group.add(mesh, trail);
      this.projectiles.push({
        mesh,
        mat,
        trail,
        trailMat,
        active: false,
        key: '',
        age: 0,
        duration: 0.3,
        sx: 0,
        sz: 0,
        tx: 0,
        tz: 0,
      });
    }
  }

  public spawnDecal(key: string, x: number, z: number, scale: number, duration: number, color = 0xffffff, loop = false): void {
    const slot = this.decals.find((d) => !d.active) ?? this.decals[0];
    const meta = this.manifest[key];
    if (!meta) return;
    if (slot.mat.map) slot.mat.map.dispose();
    slot.mat.map = this.cloneUvTexture(key);
    slot.mat.color.setHex(color);
    slot.mat.opacity = 0.9;
    slot.mat.needsUpdate = true;
    slot.mesh.position.set(x, 0.06, z);
    slot.mesh.scale.set(scale, 1, scale);
    slot.mesh.visible = true;
    slot.active = true;
    slot.key = key;
    slot.age = 0;
    slot.duration = duration;
    slot.fps = meta.fps;
    slot.loop = loop;
    slot.baseScale = scale;
  }

  public spawnPillar(key: string, x: number, z: number, width: number, duration = 0.85, color = 0xffffff): void {
    const slot = this.pillars.find((p) => !p.active) ?? this.pillars[0];
    const meta = this.manifest[key];
    if (!meta) return;
    if (slot.mat.map) slot.mat.map.dispose();
    slot.mat.map = this.cloneUvTexture(key);
    slot.mat.color.setHex(color);
    slot.mat.opacity = 0.95;
    slot.mat.needsUpdate = true;
    slot.group.position.set(x, 0, z);
    slot.group.scale.set(width, 1, width);
    slot.group.visible = true;
    slot.active = true;
    slot.key = key;
    slot.age = 0;
    slot.duration = duration;
    slot.fps = meta.fps;
  }

  public spawnShieldDome(x: number, z: number, radius: number, color = 0xfde047, duration = 1.2): void {
    const slot = this.domes.find((d) => !d.active) ?? this.domes[0];
    slot.mat.color.setHex(color);
    slot.mat.opacity = 0.34;
    slot.mesh.position.set(x, 0.9, z);
    slot.mesh.scale.setScalar(radius);
    slot.mesh.visible = true;
    slot.active = true;
    slot.age = 0;
    slot.duration = duration;
  }

  public spawnBillboard(
    key: string,
    x: number,
    y: number,
    z: number,
    startScale = 1.2,
    endScale = 2.0,
    duration = 0.55,
    color = 0xffffff,
    vy = 0.6
  ): void {
    const slot = this.billboards.find((b) => !b.active) ?? this.billboards[0];
    const meta = this.manifest[key];
    if (!meta) return;
    if (slot.mat.map) slot.mat.map.dispose();
    slot.mat.map = this.cloneUvTexture(key);
    slot.mat.color.setHex(color);
    slot.mat.opacity = 1;
    slot.mat.needsUpdate = true;
    slot.sprite.position.set(x, y, z);
    slot.sprite.scale.setScalar(startScale);
    slot.sprite.visible = true;
    slot.active = true;
    slot.key = key;
    slot.age = 0;
    slot.duration = duration;
    slot.fps = meta.fps;
    slot.startScale = startScale;
    slot.endScale = endScale;
    slot.vy = vy;
  }

  public spawnProjectile(key: string, sx: number, sz: number, tx: number, tz: number, color = 0xfbbf24, duration = 0.28): void {
    const slot = this.projectiles.find((p) => !p.active) ?? this.projectiles[0];
    const meta = this.manifest[key];
    if (meta) {
      if (slot.mat.map) slot.mat.map.dispose();
      slot.mat.map = this.cloneUvTexture(key);
      slot.mat.color.setHex(0xffffff);
      slot.mat.needsUpdate = true;
    }
    slot.trailMat.color.setHex(color);
    slot.trailMat.opacity = 0.5;
    slot.sx = sx;
    slot.sz = sz;
    slot.tx = tx;
    slot.tz = tz;
    slot.age = 0;
    slot.duration = duration;
    slot.key = key;
    slot.active = true;
    slot.mesh.visible = true;
    slot.trail.visible = true;
  }

  public update(dt: number): void {
    for (const d of this.decals) {
      if (!d.active) continue;
      d.age += dt;
      if (d.age >= d.duration) {
        d.active = false;
        d.mesh.visible = false;
        continue;
      }
      const meta = this.manifest[d.key];
      if (meta) {
        const idx = d.loop
          ? Math.floor(d.age * d.fps) % meta.frameCount
          : Math.min(meta.frameCount - 1, Math.floor((d.age / d.duration) * meta.frameCount));
        this.applyFrame(d.mat.map, d.key, idx);
      }
      const fade = d.loop ? 1 : 1 - Math.pow(d.age / d.duration, 2);
      d.mat.opacity = 0.9 * fade;
    }

    for (const p of this.pillars) {
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.duration) {
        p.active = false;
        p.group.visible = false;
        continue;
      }
      const meta = this.manifest[p.key];
      if (meta) {
        const idx = Math.min(meta.frameCount - 1, Math.floor((p.age / p.duration) * meta.frameCount));
        this.applyFrame(p.mat.map, p.key, idx);
      }
      p.group.rotation.y += dt * 1.8;
      p.mat.opacity = 1 - p.age / p.duration;
    }

    for (const dm of this.domes) {
      if (!dm.active) continue;
      dm.age += dt;
      if (dm.age >= dm.duration) {
        dm.active = false;
        dm.mesh.visible = false;
        continue;
      }
      dm.mesh.rotation.y += dt * 1.4;
      dm.mat.opacity = 0.35 * (1 - dm.age / dm.duration);
    }

    for (const b of this.billboards) {
      if (!b.active) continue;
      b.age += dt;
      if (b.age >= b.duration) {
        b.active = false;
        b.sprite.visible = false;
        continue;
      }
      const t = b.age / b.duration;
      const meta = this.manifest[b.key];
      if (meta) {
        const idx = Math.min(meta.frameCount - 1, Math.floor(t * meta.frameCount));
        this.applyFrame(b.mat.map, b.key, idx);
      }
      b.sprite.position.y += b.vy * dt;
      const sc = b.startScale + (b.endScale - b.startScale) * (1 - Math.pow(1 - t, 2));
      b.sprite.scale.setScalar(sc);
      b.mat.opacity = 1 - Math.pow(t, 2);
    }

    for (const pr of this.projectiles) {
      if (!pr.active) continue;
      pr.age += dt;
      if (pr.age >= pr.duration) {
        pr.active = false;
        pr.mesh.visible = false;
        pr.trail.visible = false;
        continue;
      }
      const t = pr.age / pr.duration;
      const x = pr.sx + (pr.tx - pr.sx) * t;
      const z = pr.sz + (pr.tz - pr.sz) * t;
      const arcY = 0.95 + Math.sin(t * Math.PI) * 0.45;
      const ang = Math.atan2(pr.tx - pr.sx, pr.tz - pr.sz);

      pr.mesh.position.set(x, arcY, z);
      pr.mesh.rotation.y = ang + Math.PI / 2;
      const meta = this.manifest[pr.key];
      if (meta) {
        this.applyFrame(pr.mat.map, pr.key, Math.floor(pr.age * meta.fps) % meta.frameCount);
      }

      const back = Math.max(0, t - 0.14);
      const bx = pr.sx + (pr.tx - pr.sx) * back;
      const bz = pr.sz + (pr.tz - pr.sz) * back;
      pr.trail.position.set(bx, arcY - 0.05, bz);
      pr.trail.rotation.y = ang;
      pr.trailMat.opacity = 0.55 * (1 - t);
    }
  }
}
