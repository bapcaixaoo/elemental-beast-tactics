import * as THREE from 'three';
import {
  BENCH_SIZE,
  BOARD_COLS,
  BOARD_ROWS,
  TILE_SIZE,
  benchToWorld,
  boardToWorld,
  type Side,
} from '@ebt/shared';
import { AssetManager } from './AssetManager';

/** Builds the 3D Arena with procedural gradient SkyDome (0 KB), InstancedMesh board/benches, Kenney props & tactical overlays */
export class ArenaScene {
  public readonly group = new THREE.Group();
  private skyMat: THREE.ShaderMaterial;
  private motes: THREE.Points;
  private motePositions: Float32Array;
  private moteSpeeds: Float32Array;

  private tileHighlight: THREE.Mesh;
  private rangeRing: THREE.Mesh;
  private spellReticle: THREE.Mesh;
  private synergyLinesGroup = new THREE.Group();
  private crystalMaterials: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  private coinGroups: [THREE.Group, THREE.Group] = [new THREE.Group(), new THREE.Group()];
  private chestGroup: THREE.Group | null = null;
  private suddenDeathBlend = 0;

  private tileMeshes: THREE.InstancedMesh;
  private targetTopColor = new THREE.Color('#1d4ed8');
  private targetHorizonColor = new THREE.Color('#38bdf8');
  private curTopColor = new THREE.Color('#0f172a');
  private curHorizonColor = new THREE.Color('#1e3a5f');

  constructor() {
    // 1. Procedural Gradient SkyDome Shader (0 KB instead of >800 KB PNG skyboxes)
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTop: { value: this.curTopColor },
        uHorizon: { value: this.curHorizonColor },
        uBottom: { value: new THREE.Color('#070b14') },
      },
      vertexShader: `
        varying vec3 vPos;
        void main() {
          vPos = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uTop;
        uniform vec3 uHorizon;
        uniform vec3 uBottom;
        varying vec3 vPos;
        void main() {
          float h = normalize(vPos).y;
          vec3 col = h >= 0.0
            ? mix(uHorizon, uTop, pow(h, 0.55))
            : mix(uHorizon, uBottom, clamp(-h * 2.5, 0.0, 1.0));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(75, 24, 14), this.skyMat);
    this.group.add(skyDome);

    // 2. Ambient floating elemental motes (80 points, zero GC)
    const count = 80;
    this.motePositions = new Float32Array(count * 3);
    this.moteSpeeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      this.motePositions[i * 3] = (Math.random() - 0.5) * 28;
      this.motePositions[i * 3 + 1] = 0.6 + Math.random() * 6.5;
      this.motePositions[i * 3 + 2] = (Math.random() - 0.5) * 18;
      this.moteSpeeds[i] = 0.25 + Math.random() * 0.55;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(this.motePositions, 3));
    const moteMat = new THREE.PointsMaterial({
      color: 0x7dd3fc,
      size: 0.16,
      transparent: true,
      opacity: 0.6,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.motes = new THREE.Points(moteGeo, moteMat);
    this.group.add(this.motes);

    // 3. Base floating island slab
    const slabGeo = new THREE.BoxGeometry(BOARD_COLS * TILE_SIZE + 8.6, 1.2, BOARD_ROWS * TILE_SIZE + 3.4);
    const slabMat = new THREE.MeshStandardMaterial({ color: 0x162133, roughness: 0.88, metalness: 0.1 });
    const slab = new THREE.Mesh(slabGeo, slabMat);
    slab.position.set(0, -0.68, 0.2);
    this.group.add(slab);

    // Glowing arena trim bars (P1 Cyan, P2 Amber)
    const trimGeo = new THREE.BoxGeometry((BOARD_COLS * TILE_SIZE) / 2, 0.12, 0.14);
    const p1Trim = new THREE.Mesh(trimGeo, new THREE.MeshBasicMaterial({ color: 0x22d3ee }));
    p1Trim.position.set(-(BOARD_COLS * TILE_SIZE) / 4, -0.02, (BOARD_ROWS * TILE_SIZE) / 2 + 0.08);
    const p2Trim = new THREE.Mesh(trimGeo, new THREE.MeshBasicMaterial({ color: 0xf59e0b }));
    p2Trim.position.set((BOARD_COLS * TILE_SIZE) / 4, -0.02, (BOARD_ROWS * TILE_SIZE) / 2 + 0.08);
    const p1TrimTop = p1Trim.clone();
    p1TrimTop.position.z = -(BOARD_ROWS * TILE_SIZE) / 2 - 0.08;
    const p2TrimTop = p2Trim.clone();
    p2TrimTop.position.z = -(BOARD_ROWS * TILE_SIZE) / 2 - 0.08;
    this.group.add(p1Trim, p2Trim, p1TrimTop, p2TrimTop);

    // Center divider line
    const midLine = new THREE.Mesh(
      new THREE.PlaneGeometry(0.1, BOARD_ROWS * TILE_SIZE),
      new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.65 })
    );
    midLine.rotation.x = -Math.PI / 2;
    midLine.position.y = 0.02;
    this.group.add(midLine);

    // 4. InstancedMesh 8x6 battle tiles + 16 bench tiles
    const tileGeo = new THREE.BoxGeometry(TILE_SIZE - 0.08, 0.14, TILE_SIZE - 0.08);
    const tileMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72, metalness: 0.08 });
    this.tileMeshes = new THREE.InstancedMesh(tileGeo, tileMat, BOARD_COLS * BOARD_ROWS + BENCH_SIZE * 2);
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    let idx = 0;

    for (let c = 0; c < BOARD_COLS; c++) {
      for (let r = 0; r < BOARD_ROWS; r++) {
        const wp = boardToWorld(c, r);
        dummy.position.set(wp.x, -0.07, wp.z);
        dummy.updateMatrix();
        this.tileMeshes.setMatrixAt(idx, dummy.matrix);
        const checker = (c + r) % 2 === 0;
        if (c < 4) {
          color.set(checker ? '#1f364d' : '#182b3e');
        } else {
          color.set(checker ? '#3a2d24' : '#2d231c');
        }
        this.tileMeshes.setColorAt(idx, color);
        idx++;
      }
    }

    for (const side of [0, 1] as Side[]) {
      for (let bi = 0; bi < BENCH_SIZE; bi++) {
        const bp = benchToWorld(side, bi);
        dummy.position.set(bp.x, -0.09, bp.z);
        dummy.updateMatrix();
        this.tileMeshes.setMatrixAt(idx, dummy.matrix);
        color.set(side === 0 ? '#16313d' : '#3a2c1c');
        this.tileMeshes.setColorAt(idx, color);
        idx++;
      }
    }
    this.tileMeshes.instanceMatrix.needsUpdate = true;
    if (this.tileMeshes.instanceColor) this.tileMeshes.instanceColor.needsUpdate = true;
    this.group.add(this.tileMeshes);

    // 5. Spirit crystal indicators on P1/P2 pedestals
    this.crystalMaterials = [
      new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x0891b2, emissiveIntensity: 0.6, roughness: 0.25 }),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xb45309, emissiveIntensity: 0.6, roughness: 0.25 }),
    ];
    for (const side of [0, 1] as Side[]) {
      const pedX = side === 0 ? -8.3 : 8.3;
      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(1.15, 1.35, 0.45, 16),
        new THREE.MeshStandardMaterial({ color: side === 0 ? 0x164e63 : 0x78350f, roughness: 0.6 })
      );
      base.position.set(pedX, 0.22, -4.1);
      this.group.add(base);

      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), this.crystalMaterials[side]);
      crystal.position.set(pedX + (side === 0 ? -1.15 : 1.15), 2.1, -4.1);
      crystal.name = `crystal_${side}`;
      this.group.add(crystal);

      this.coinGroups[side].position.set(pedX, 0.55, -2.7);
      this.group.add(this.coinGroups[side]);
    }

    // 6. Tactical overlays: hovered tile highlight, range ring, spell reticle, synergy arcs
    this.tileHighlight = new THREE.Mesh(
      new THREE.PlaneGeometry(TILE_SIZE - 0.12, TILE_SIZE - 0.12),
      new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.42, depthWrite: false })
    );
    this.tileHighlight.rotation.x = -Math.PI / 2;
    this.tileHighlight.position.y = 0.04;
    this.tileHighlight.visible = false;
    this.group.add(this.tileHighlight);

    this.rangeRing = new THREE.Mesh(
      new THREE.RingGeometry(0.92, 1.0, 40),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false })
    );
    this.rangeRing.rotation.x = -Math.PI / 2;
    this.rangeRing.position.y = 0.05;
    this.rangeRing.visible = false;
    this.group.add(this.rangeRing);

    this.spellReticle = new THREE.Mesh(
      new THREE.RingGeometry(0.84, 1.0, 36),
      new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false })
    );
    this.spellReticle.rotation.x = -Math.PI / 2;
    this.spellReticle.position.y = 0.09;
    this.spellReticle.visible = false;
    this.group.add(this.spellReticle);

    this.group.add(this.synergyLinesGroup);

    // Load Kenney decorative props asynchronously (isolated pack folders!)
    void this.loadKenneyProps();
  }

  private async loadKenneyProps(): Promise<void> {
    const placeProp = async (url: string, positions: Array<{ x: number; y: number; z: number; s?: number; ry?: number }>) => {
      const gltf = await AssetManager.loadKenney(url);
      if (!gltf) return;
      for (const p of positions) {
        const clone = gltf.scene.clone(true);
        clone.position.set(p.x, p.y, p.z);
        clone.scale.setScalar(p.s ?? 1);
        if (p.ry) clone.rotation.y = p.ry;
        this.group.add(clone);
      }
    };

    await Promise.allSettled([
      placeProp('/assets/models/kenney/mini-dungeon/column.glb', [
        { x: -6.9, y: 0, z: -5.2, s: 1.35 },
        { x: 6.9, y: 0, z: -5.2, s: 1.35 },
        { x: -6.9, y: 0, z: 5.2, s: 1.15 },
        { x: 6.9, y: 0, z: 5.2, s: 1.15 },
      ]),
      placeProp('/assets/models/kenney/mini-dungeon/banner.glb', [
        { x: -7.6, y: 0, z: -5.3, s: 1.4, ry: 0.3 },
        { x: 7.6, y: 0, z: -5.3, s: 1.4, ry: -0.3 },
      ]),
      placeProp('/assets/models/kenney/tower-defense-kit/detail-crystal-large.glb', [
        { x: -9.8, y: 0, z: -3.2, s: 1.3 },
        { x: 9.8, y: 0, z: -3.2, s: 1.3 },
      ]),
      placeProp('/assets/models/kenney/nature-kit/tree_pineRoundA.glb', [
        { x: -10.8, y: 0, z: -5.1, s: 1.45 },
        { x: 10.8, y: 0, z: -5.1, s: 1.45 },
      ]),
      placeProp('/assets/models/kenney/nature-kit/rock_largeA.glb', [
        { x: -10.6, y: -0.1, z: 4.5, s: 1.4 },
        { x: 10.6, y: -0.1, z: 4.5, s: 1.4 },
      ]),
      placeProp('/assets/models/kenney/nature-kit/statue_obelisk.glb', [
        { x: 0, y: 0, z: -5.9, s: 1.65 },
      ]),
      // Interest coins placeholders (5 per side)
      (async () => {
        const coinGltf = await AssetManager.loadKenney('/assets/models/kenney/mini-dungeon/coin.glb');
        if (!coinGltf) return;
        for (const side of [0, 1] as Side[]) {
          for (let i = 0; i < 5; i++) {
            const c = coinGltf.scene.clone(true);
            c.scale.setScalar(0.55);
            c.position.set((i - 2) * 0.42, 0, 0);
            c.visible = false;
            this.coinGroups[side].add(c);
          }
        }
      })(),
      // PvE chest (hidden except PvE rounds)
      (async () => {
        const chest = await AssetManager.loadKenney('/assets/models/kenney/mini-dungeon/chest.glb');
        if (!chest) return;
        this.chestGroup = chest.scene.clone(true);
        this.chestGroup.scale.setScalar(1.45);
        this.chestGroup.position.set(5.4, 0, 0);
        this.chestGroup.rotation.y = -Math.PI / 2;
        this.chestGroup.visible = false;
        this.group.add(this.chestGroup);
      })(),
    ]);
  }

  public setInterestCoins(side: Side, count: number): void {
    this.coinGroups[side].children.forEach((c, idx) => {
      c.visible = idx < count;
    });
  }

  public setChestVisible(visible: boolean): void {
    if (this.chestGroup) this.chestGroup.visible = visible;
  }

  public setAtmosphere(round: number, isSuddenDeath: boolean, modifierTintHex?: string): void {
    if (isSuddenDeath) {
      this.targetTopColor.set('#2a0814');
      this.targetHorizonColor.set('#b91c1c');
      this.suddenDeathBlend = 1;
    } else if (round <= 4) {
      this.targetTopColor.set('#0f1d3a');
      this.targetHorizonColor.set(modifierTintHex ?? '#38bdf8');
      this.suddenDeathBlend = 0;
    } else {
      this.targetTopColor.set('#121a35');
      this.targetHorizonColor.set(modifierTintHex ?? '#0ea5e9');
      this.suddenDeathBlend = 0;
    }
  }

  public setTileHighlight(pos: { x: number; z: number } | null, color = 0x22d3ee): void {
    if (!pos) {
      this.tileHighlight.visible = false;
      return;
    }
    this.tileHighlight.position.set(pos.x, 0.04, pos.z);
    (this.tileHighlight.material as THREE.MeshBasicMaterial).color.setHex(color);
    this.tileHighlight.visible = true;
  }

  public setRangeRing(pos: { x: number; z: number } | null, rangeTiles = 1): void {
    if (!pos) {
      this.rangeRing.visible = false;
      return;
    }
    this.rangeRing.position.set(pos.x, 0.05, pos.z);
    this.rangeRing.scale.setScalar(rangeTiles * TILE_SIZE + 0.3);
    this.rangeRing.visible = true;
  }

  public setSpellReticle(pos: { x: number; z: number } | null, radiusTiles = 1.8, color = '#f97316'): void {
    if (!pos) {
      this.spellReticle.visible = false;
      return;
    }
    this.spellReticle.position.set(pos.x, 0.09, pos.z);
    this.spellReticle.scale.setScalar(radiusTiles * TILE_SIZE);
    (this.spellReticle.material as THREE.MeshBasicMaterial).color.set(color);
    this.spellReticle.visible = true;
  }

  public setSynergyLines(origin: { x: number; z: number } | null, targets: Array<{ x: number; z: number; color: string }>): void {
    while (this.synergyLinesGroup.children.length > 0) {
      const c = this.synergyLinesGroup.children.pop() as THREE.Line;
      c.geometry.dispose();
      (c.material as THREE.Material).dispose();
    }
    if (!origin || targets.length === 0) return;

    for (const t of targets) {
      const mid = new THREE.Vector3((origin.x + t.x) / 2, 1.55, (origin.z + t.z) / 2);
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(origin.x, 0.65, origin.z),
        mid,
        new THREE.Vector3(t.x, 0.65, t.z)
      );
      const pts = curve.getPoints(12);
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const mat = new THREE.LineBasicMaterial({ color: t.color, transparent: true, opacity: 0.9 });
      this.synergyLinesGroup.add(new THREE.Line(geo, mat));
    }
  }

  public update(dt: number, spirit: [number, number]): void {
    // Smooth sky interpolation
    this.curTopColor.lerp(this.targetTopColor, Math.min(1, dt * 1.6));
    this.curHorizonColor.lerp(this.targetHorizonColor, Math.min(1, dt * 1.6));

    // Spirit crystal glow
    for (const s of [0, 1] as Side[]) {
      const norm = spirit[s] / 100;
      this.crystalMaterials[s].emissiveIntensity = 0.25 + norm * 1.65;
      const obj = this.group.getObjectByName(`crystal_${s}`);
      if (obj) {
        obj.rotation.y += dt * (0.8 + norm * 2.2);
        obj.position.y = 2.0 + Math.sin(performance.now() * 0.003 + s) * 0.14;
      }
    }

    // Float motes upward gently
    const pos = this.motePositions;
    for (let i = 0; i < this.moteSpeeds.length; i++) {
      pos[i * 3 + 1] += this.moteSpeeds[i] * dt * (this.suddenDeathBlend > 0.5 ? 2.2 : 1.0);
      if (pos[i * 3 + 1] > 7.5) pos[i * 3 + 1] = 0.5;
    }
    this.motes.geometry.attributes.position.needsUpdate = true;
    (this.motes.material as THREE.PointsMaterial).color.setHex(
      this.suddenDeathBlend > 0.5 ? 0xf97316 : 0x7dd3fc
    );

    // Subtle coin spin
    for (const s of [0, 1] as Side[]) {
      this.coinGroups[s].rotation.y += dt * 1.5;
    }
  }
}
