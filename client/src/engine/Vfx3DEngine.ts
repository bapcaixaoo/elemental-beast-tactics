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

const UV_VERT = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const UV_FRAG = `
  uniform sampler2D uMap;
  uniform vec2 uUvOffset;
  uniform vec2 uUvRepeat;
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec2 vUv;
  void main() {
    vec2 suv = vUv * uUvRepeat + uUvOffset;
    vec4 tex = texture2D(uMap, suv);
    gl_FragColor = vec4(tex.rgb * uColor, tex.a * uOpacity);
  }
`;

const BILLBOARD_VERT = `
  varying vec2 vUv;
  uniform float uScale;
  void main() {
    vUv = uv;
    vec4 mvPos = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    mvPos.xy += position.xy * uScale;
    gl_Position = projectionMatrix * mvPos;
  }
`;

function makeUvShaderMat(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: UV_VERT,
    fragmentShader: UV_FRAG,
    uniforms: {
      uMap: { value: null },
      uUvOffset: { value: new THREE.Vector2(0, 0) },
      uUvRepeat: { value: new THREE.Vector2(1, 1) },
      uColor: { value: new THREE.Color(0xffffff) },
      uOpacity: { value: 1.0 },
    },
  });
}

function makeBillboardShaderMat(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: BILLBOARD_VERT,
    fragmentShader: UV_FRAG,
    uniforms: {
      uMap: { value: null },
      uUvOffset: { value: new THREE.Vector2(0, 0) },
      uUvRepeat: { value: new THREE.Vector2(1, 1) },
      uColor: { value: new THREE.Color(0xffffff) },
      uOpacity: { value: 1.0 },
      uScale: { value: 1.0 },
    },
  });
}

interface DecalSlot {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  active: boolean;
  key: string;
  age: number;
  duration: number;
  fps: number;
  loop: boolean;
}

interface PillarSlot {
  group: THREE.Group;
  mat: THREE.ShaderMaterial;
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
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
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
  mat: THREE.ShaderMaterial;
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

/**
 * Zero-GC 3D VFX Engine using shared cached Textures + per-slot ShaderMaterial UV uniforms.
 * Zero texture cloning, zero disposal, zero allocations inside gameplay loop!
 */
export class Vfx3DEngine {
  public readonly group = new THREE.Group();
  private manifest: Record<string, VfxMeta> = {};
  private textures = new Map<string, THREE.Texture>();
  private texLoader = new THREE.TextureLoader();

  private decals: DecalSlot[] = [];
  private pillars: PillarSlot[] = [];
  private domes: DomeSlot[] = [];
  private billboards: BillboardSlot[] = [];
  private projectiles: ProjectileSlot[] = [];

  private planeGeo = new THREE.PlaneGeometry(1, 1);
  private billboardGeo = new THREE.PlaneGeometry(1, 1);
  private cylGeo = new THREE.CylinderGeometry(0.42, 0.68, 3.2, 12, 1, true);
  private sphereGeo = new THREE.SphereGeometry(0.85, 12, 8);
  private trailGeo = new THREE.PlaneGeometry(0.28, 1.15);
  private projGeo = new THREE.PlaneGeometry(0.85, 0.45);

  constructor() {
    this.planeGeo.rotateX(-Math.PI / 2);
    this.trailGeo.rotateX(-Math.PI / 2);
    this.projGeo.rotateX(-Math.PI / 2);
    this.initPools();
  }

  public async loadManifest(): Promise<void> {
    try {
      const res = await fetch('/assets/vfx/vfx-manifest.json');
      if (res.ok) this.manifest = (await res.json()) as Record<string, VfxMeta>;
    } catch {
      // ignore offline
    }
  }

  private getTexture(key: string): THREE.Texture | null {
    const meta = this.manifest[key];
    if (!meta) return null;
    const cached = this.textures.get(key);
    if (cached) return cached;

    const tex = this.texLoader.load(meta.path);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.NearestFilter;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    this.textures.set(key, tex);
    return tex;
  }

  private setMatFrame(mat: THREE.ShaderMaterial, meta: VfxMeta, frameIndex: number): void {
    const f = Math.max(0, Math.min(meta.frameCount - 1, frameIndex));
    const col = f % meta.cols;
    const row = (f / meta.cols) | 0;
    const uRep = mat.uniforms.uUvRepeat.value as THREE.Vector2;
    const uOff = mat.uniforms.uUvOffset.value as THREE.Vector2;
    uRep.set(1 / meta.cols, 1 / meta.rows);
    uOff.set(col / meta.cols, 1 - (row + 1) / meta.rows);
  }

  private initPools(): void {
    for (let i = 0; i < 48; i++) {
      const mat = makeUvShaderMat();
      const mesh = new THREE.Mesh(this.planeGeo, mat);
      mesh.visible = false;
      mesh.position.y = 0.06;
      this.group.add(mesh);
      this.decals.push({ mesh, mat, active: false, key: '', age: 0, duration: 1, fps: 14, loop: false });
    }

    for (let i = 0; i < 24; i++) {
      const g = new THREE.Group();
      const mat = makeUvShaderMat();
      const cyl = new THREE.Mesh(this.cylGeo, mat);
      cyl.position.y = 1.6;
      g.add(cyl);
      g.visible = false;
      this.group.add(g);
      this.pillars.push({ group: g, mat, active: false, key: '', age: 0, duration: 0.8, fps: 16 });
    }

    for (let i = 0; i < 16; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xfde047,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(this.sphereGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.domes.push({ mesh, mat, active: false, age: 0, duration: 1.0 });
    }

    for (let i = 0; i < 64; i++) {
      const mat = makeBillboardShaderMat();
      const mesh = new THREE.Mesh(this.billboardGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.billboards.push({
        mesh,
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

    for (let i = 0; i < 32; i++) {
      const mat = makeUvShaderMat();
      const mesh = new THREE.Mesh(this.projGeo, mat);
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
    const meta = this.manifest[key];
    const tex = meta ? this.getTexture(key) : null;
    if (!meta || !tex) return;
    const slot = this.decals.find((d) => !d.active) ?? this.decals[0];
    slot.mat.uniforms.uMap.value = tex;
    (slot.mat.uniforms.uColor.value as THREE.Color).setHex(color);
    slot.mat.uniforms.uOpacity.value = 0.9;
    this.setMatFrame(slot.mat, meta, 0);
    slot.mesh.position.set(x, 0.06, z);
    slot.mesh.scale.set(scale, 1, scale);
    slot.mesh.visible = true;
    slot.active = true;
    slot.key = key;
    slot.age = 0;
    slot.duration = duration;
    slot.fps = meta.fps;
    slot.loop = loop;
  }

  public spawnPillar(key: string, x: number, z: number, width: number, duration = 0.85, color = 0xffffff): void {
    const meta = this.manifest[key];
    const tex = meta ? this.getTexture(key) : null;
    if (!meta || !tex) return;
    const slot = this.pillars.find((p) => !p.active) ?? this.pillars[0];
    slot.mat.uniforms.uMap.value = tex;
    (slot.mat.uniforms.uColor.value as THREE.Color).setHex(color);
    slot.mat.uniforms.uOpacity.value = 0.95;
    this.setMatFrame(slot.mat, meta, 0);
    slot.group.position.set(x, 0, z);
    slot.group.scale.set(width, 1, width);
    slot.group.visible = true;
    slot.active = true;
    slot.key = key;
    slot.age = 0;
    slot.duration = duration;
    slot.fps = meta.fps;
  }

  public spawnShieldDome(x: number, z: number, radius: number, color = 0xfde047, duration = 1.0): void {
    const slot = this.domes.find((d) => !d.active) ?? this.domes[0];
    slot.mat.color.setHex(color);
    slot.mat.opacity = 0.3;
    slot.mesh.position.set(x, 0.7, z);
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
    startScale = 1.0,
    endScale = 1.8,
    duration = 0.5,
    color = 0xffffff,
    vy = 0.5
  ): void {
    const meta = this.manifest[key];
    const tex = meta ? this.getTexture(key) : null;
    if (!meta || !tex) return;
    const slot = this.billboards.find((b) => !b.active) ?? this.billboards[0];
    slot.mat.uniforms.uMap.value = tex;
    (slot.mat.uniforms.uColor.value as THREE.Color).setHex(color);
    slot.mat.uniforms.uOpacity.value = 1.0;
    slot.mat.uniforms.uScale.value = startScale;
    this.setMatFrame(slot.mat, meta, 0);
    slot.mesh.position.set(x, y, z);
    slot.mesh.visible = true;
    slot.active = true;
    slot.key = key;
    slot.age = 0;
    slot.duration = duration;
    slot.fps = meta.fps;
    slot.startScale = startScale;
    slot.endScale = endScale;
    slot.vy = vy;
  }

  public spawnProjectile(key: string, sx: number, sz: number, tx: number, tz: number, color = 0xfbbf24, duration = 0.25): void {
    const meta = this.manifest[key];
    const tex = meta ? this.getTexture(key) : null;
    const slot = this.projectiles.find((p) => !p.active) ?? this.projectiles[0];
    if (meta && tex) {
      slot.mat.uniforms.uMap.value = tex;
      (slot.mat.uniforms.uColor.value as THREE.Color).setHex(0xffffff);
      this.setMatFrame(slot.mat, meta, 0);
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
    for (let i = 0; i < this.decals.length; i++) {
      const d = this.decals[i];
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
        this.setMatFrame(d.mat, meta, idx);
      }
      d.mat.uniforms.uOpacity.value = d.loop ? 0.85 : 0.9 * (1 - (d.age / d.duration) ** 2);
    }

    for (let i = 0; i < this.pillars.length; i++) {
      const p = this.pillars[i];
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
        this.setMatFrame(p.mat, meta, idx);
      }
      p.group.rotation.y += dt * 1.9;
      p.mat.uniforms.uOpacity.value = 1 - p.age / p.duration;
    }

    for (let i = 0; i < this.domes.length; i++) {
      const dm = this.domes[i];
      if (!dm.active) continue;
      dm.age += dt;
      if (dm.age >= dm.duration) {
        dm.active = false;
        dm.mesh.visible = false;
        continue;
      }
      dm.mesh.rotation.y += dt * 1.4;
      dm.mat.opacity = 0.3 * (1 - dm.age / dm.duration);
    }

    for (let i = 0; i < this.billboards.length; i++) {
      const b = this.billboards[i];
      if (!b.active) continue;
      b.age += dt;
      if (b.age >= b.duration) {
        b.active = false;
        b.mesh.visible = false;
        continue;
      }
      const t = b.age / b.duration;
      const meta = this.manifest[b.key];
      if (meta) {
        this.setMatFrame(b.mat, meta, Math.min(meta.frameCount - 1, Math.floor(t * meta.frameCount)));
      }
      b.mesh.position.y += b.vy * dt;
      b.mat.uniforms.uScale.value = b.startScale + (b.endScale - b.startScale) * (1 - (1 - t) * (1 - t));
      b.mat.uniforms.uOpacity.value = 1 - t * t;
    }

    for (let i = 0; i < this.projectiles.length; i++) {
      const pr = this.projectiles[i];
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
      const arcY = 0.72 + Math.sin(t * Math.PI) * 0.42;
      const ang = Math.atan2(pr.tx - pr.sx, pr.tz - pr.sz);

      pr.mesh.position.set(x, arcY, z);
      pr.mesh.rotation.y = ang + Math.PI / 2;
      const meta = this.manifest[pr.key];
      if (meta) this.setMatFrame(pr.mat, meta, Math.floor(pr.age * meta.fps) % meta.frameCount);

      const back = Math.max(0, t - 0.14);
      pr.trail.position.set(pr.sx + (pr.tx - pr.sx) * back, arcY - 0.04, pr.sz + (pr.tz - pr.sz) * back);
      pr.trail.rotation.y = ang;
      pr.trailMat.opacity = 0.55 * (1 - t);
    }
  }

  public resetAll(): void {
    for (const d of this.decals) {
      d.active = false;
      d.mesh.visible = false;
    }
    for (const p of this.pillars) {
      p.active = false;
      p.group.visible = false;
    }
    for (const dm of this.domes) {
      dm.active = false;
      dm.mesh.visible = false;
    }
    for (const b of this.billboards) {
      b.active = false;
      b.mesh.visible = false;
    }
    for (const pr of this.projectiles) {
      pr.active = false;
      pr.mesh.visible = false;
      pr.trail.visible = false;
    }
  }

  public dispose(): void {
    this.resetAll();
    for (const d of this.decals) d.mat.dispose();
    for (const p of this.pillars) p.mat.dispose();
    for (const dm of this.domes) dm.mat.dispose();
    for (const b of this.billboards) b.mat.dispose();
    for (const pr of this.projectiles) {
      pr.mat.dispose();
      pr.trailMat.dispose();
    }
    this.planeGeo.dispose();
    this.billboardGeo.dispose();
    this.cylGeo.dispose();
    this.sphereGeo.dispose();
    this.trailGeo.dispose();
    this.projGeo.dispose();
    for (const tex of this.textures.values()) tex.dispose();
    this.textures.clear();
    this.decals.length = 0;
    this.pillars.length = 0;
    this.domes.length = 0;
    this.billboards.length = 0;
    this.projectiles.length = 0;
    this.group.clear();
  }
}
