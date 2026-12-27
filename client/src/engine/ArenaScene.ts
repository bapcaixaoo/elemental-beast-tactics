import * as THREE from 'three';
import {
  BENCH_SIZE,
  BENCH_STEP,
  BENCH_Z,
  ELEMENTAL_HEX_DEFS,
  HEX_COLS,
  HEX_RADIUS,
  HEX_ROWS,
  benchToWorld,
  getHexesWithinRange,
  hexToWorld,
  isAllyPrepHex,
  type ElementalHexTile,
  type GameMode,
  type HexCoord,
  type Side,
} from '@ebt/shared';
import { AssetManager } from './AssetManager';

const SYNERGY_POOL_SIZE = 12;
const SYNERGY_PTS = 13;

/**
 * 8x8 Pointy-Top Horizontal Hex Grid Arena (1 InstancedMesh = 1 draw call!)
 * Upper half (row 0..3): Enemy | Lower half (row 4..7): Ally (split P1/P2 in Co-op prep)
 * Single-row 12-slot Bench underneath row 7 + compact P1/P2 Avatar pedestals.
 */
export class ArenaScene {
  public readonly group = new THREE.Group();
  private skyMat: THREE.ShaderMaterial;
  private motes: THREE.Points;
  private motePositions: Float32Array;
  private moteSpeeds: Float32Array;
  private moteColor = new THREE.Color('#7dd3fc');

  private hexTiles: THREE.InstancedMesh;
  private benchTiles: THREE.InstancedMesh;
  private prepDividerMat: THREE.MeshBasicMaterial;
  private p2Pedestal: THREE.Mesh;
  private bossChest: THREE.Group | null = null;

  private hoverRing: THREE.Mesh;
  private rangeInstanced: THREE.InstancedMesh;
  private validDropInstanced: THREE.InstancedMesh;
  private runeRings: THREE.Mesh[] = [];
  private synergyLines: THREE.Line[] = [];

  private dummy = new THREE.Object3D();
  private tmpColor = new THREE.Color();
  private brightMix = new THREE.Color('#ffffff');
  private targetTopColor = new THREE.Color('#4ba8f5');
  private targetHorizonColor = new THREE.Color('#dff4ff');
  private curTopColor = new THREE.Color('#4ba8f5');
  private curHorizonColor = new THREE.Color('#dff4ff');
  private lastMode: GameMode = 'solo';
  private lastPhase = 'lobby';
  private elementalHexes: ElementalHexTile[] = [];
  private targetDividerOpacity = 0;

  constructor() {
    // 1. Procedural Gradient SkyDome (0 KB)
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTop: { value: this.curTopColor },
        uHorizon: { value: this.curHorizonColor },
        uBottom: { value: new THREE.Color('#b8e0d2') },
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
            ? mix(uHorizon, uTop, pow(h, 0.52))
            : mix(uHorizon, uBottom, clamp(-h * 2.5, 0.0, 1.0));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.group.add(new THREE.Mesh(new THREE.SphereGeometry(85, 22, 14), this.skyMat));

    // 2. Ambient floating elemental motes (clamped in adaptive low-quality mode)
    const count = 80;
    this.motePositions = new Float32Array(count * 3);
    this.moteSpeeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      this.motePositions[i * 3] = (Math.random() - 0.5) * 24;
      this.motePositions[i * 3 + 1] = 0.5 + Math.random() * 6.0;
      this.motePositions[i * 3 + 2] = (Math.random() - 0.5) * 18;
      this.moteSpeeds[i] = 0.25 + Math.random() * 0.5;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(this.motePositions, 3));
    const moteMat = new THREE.PointsMaterial({
      color: this.moteColor,
      size: 0.14,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.motes = new THREE.Points(moteGeo, moteMat);
    this.group.add(this.motes);

    // 3. Bright Sunlit Travertine Island Base Slab
    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(16.6, 1.1, 14.8),
      new THREE.MeshStandardMaterial({ color: 0xd8ceb8, roughness: 0.78, metalness: 0.04 })
    );
    slab.position.set(0, -0.68, 0.95);
    this.group.add(slab);

    // Horizontal Midline Divider (Enemy Upper -Z vs Ally Lower +Z)
    const midLine = new THREE.Mesh(
      new THREE.PlaneGeometry(13.8, 0.12),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.88, depthWrite: false })
    );
    midLine.rotation.x = -Math.PI / 2;
    midLine.position.set(0, 0.025, 0);
    this.group.add(midLine);

    // Co-op Prep-only vertical divider between P1 (col 0..3) and P2 (col 4..7) on lower half
    this.prepDividerMat = new THREE.MeshBasicMaterial({
      color: 0x0284c7,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const prepDiv = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 5.5), this.prepDividerMat);
    prepDiv.rotation.x = -Math.PI / 2;
    prepDiv.position.set(0, 0.03, 2.85);
    this.group.add(prepDiv);

    // 4. Single InstancedMesh for ALL 64 Pointy-Top Hex Tiles (1 draw call!)
    const hexGeo = new THREE.CylinderGeometry(HEX_RADIUS * 0.94, HEX_RADIUS * 0.97, 0.16, 6);
    const hexMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62, metalness: 0.04 });
    this.hexTiles = new THREE.InstancedMesh(hexGeo, hexMat, HEX_COLS * HEX_ROWS);
    let idx = 0;
    for (let row = 0; row < HEX_ROWS; row++) {
      for (let col = 0; col < HEX_COLS; col++) {
        const wp = hexToWorld(col, row);
        this.dummy.position.set(wp.x, -0.08, wp.z);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.set(1, 1, 1);
        this.dummy.updateMatrix();
        this.hexTiles.setMatrixAt(idx++, this.dummy.matrix);
      }
    }
    this.hexTiles.instanceMatrix.needsUpdate = true;
    this.group.add(this.hexTiles);

    // 5. Single InstancedMesh for 12-Slot Bright Stone Bench row beneath row 7
    const benchGeo = new THREE.BoxGeometry(BENCH_STEP - 0.1, 0.14, 1.16);
    const benchMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.65, metalness: 0.04 });
    this.benchTiles = new THREE.InstancedMesh(benchGeo, benchMat, BENCH_SIZE);
    for (let i = 0; i < BENCH_SIZE; i++) {
      const bp = benchToWorld(i);
      this.dummy.position.set(bp.x, -0.09, bp.z);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      this.benchTiles.setMatrixAt(i, this.dummy.matrix);
      this.tmpColor.set(i % 2 === 0 ? '#e2eff8' : '#cedfec');
      this.benchTiles.setColorAt(i, this.tmpColor);
    }
    this.benchTiles.instanceMatrix.needsUpdate = true;
    if (this.benchTiles.instanceColor) this.benchTiles.instanceColor.needsUpdate = true;
    this.group.add(this.benchTiles);

    // Bright stone bench backing bar
    const benchBack = new THREE.Mesh(
      new THREE.BoxGeometry(BENCH_SIZE * BENCH_STEP + 0.5, 0.08, 1.48),
      new THREE.MeshBasicMaterial({ color: 0xbccad8 })
    );
    benchBack.position.set(0, -0.14, BENCH_Z);
    this.group.add(benchBack);

    // 6. Compact Tactician Pedestals at bottom-left / bottom-right beside Bench
    const pedGeo = new THREE.CylinderGeometry(0.54, 0.66, 0.22, 6);
    const p1Ped = new THREE.Mesh(
      pedGeo,
      new THREE.MeshStandardMaterial({ color: 0x0e7490, emissive: 0x0891b2, emissiveIntensity: 0.25, roughness: 0.5 })
    );
    p1Ped.position.set(-7.35, 0.11, BENCH_Z);
    this.group.add(p1Ped);

    this.p2Pedestal = new THREE.Mesh(
      pedGeo,
      new THREE.MeshStandardMaterial({ color: 0xb45309, emissive: 0xd97706, emissiveIntensity: 0.25, roughness: 0.5 })
    );
    this.p2Pedestal.position.set(7.35, 0.11, BENCH_Z);
    this.p2Pedestal.visible = false;
    this.group.add(this.p2Pedestal);

    // 7. Hex-shaped Hover Ring (exact pointy-top alignment!)
    const ringGeo = new THREE.RingGeometry(HEX_RADIUS * 0.78, HEX_RADIUS * 0.96, 6);
    ringGeo.rotateZ(Math.PI / 6);
    ringGeo.rotateX(-Math.PI / 2);
    this.hoverRing = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.88, side: THREE.DoubleSide, depthWrite: false })
    );
    this.hoverRing.position.y = 0.04;
    this.hoverRing.visible = false;
    this.group.add(this.hoverRing);

    // 8. Range Highlight InstancedMesh (64 pointy-top hex plates)
    const hexPlateGeo = new THREE.CircleGeometry(HEX_RADIUS * 0.88, 6);
    hexPlateGeo.rotateZ(Math.PI / 6);
    hexPlateGeo.rotateX(-Math.PI / 2);
    this.rangeInstanced = new THREE.InstancedMesh(
      hexPlateGeo,
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.24, side: THREE.DoubleSide, depthWrite: false }),
      HEX_COLS * HEX_ROWS
    );
    this.rangeInstanced.count = 0;
    this.rangeInstanced.frustumCulled = false;
    this.group.add(this.rangeInstanced);

    // 9. Valid Drop Hex Highlight InstancedMesh (32 ally hex plates)
    this.validDropInstanced = new THREE.InstancedMesh(
      hexPlateGeo,
      new THREE.MeshBasicMaterial({ color: 0x4ade80, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false }),
      32
    );
    this.validDropInstanced.count = 0;
    this.validDropInstanced.frustumCulled = false;
    this.group.add(this.validDropInstanced);

    // 10. Pre-allocated Elemental Hex Rune Rings (up to 6)
    const runeGeo = new THREE.RingGeometry(HEX_RADIUS * 0.62, HEX_RADIUS * 0.78, 6);
    runeGeo.rotateZ(Math.PI / 6);
    runeGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(
        runeGeo,
        new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.78, side: THREE.DoubleSide, depthWrite: false })
      );
      m.position.y = 0.035;
      m.visible = false;
      this.group.add(m);
      this.runeRings.push(m);
    }

    // 11. Pre-allocated Zero-GC Synergy Arc Line Pool
    for (let i = 0; i < SYNERGY_POOL_SIZE; i++) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SYNERGY_PTS * 3), 3));
      const mat = new THREE.LineBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.9 });
      const line = new THREE.Line(geo, mat);
      line.visible = false;
      line.frustumCulled = false;
      this.group.add(line);
      this.synergyLines.push(line);
    }

    this.refreshHexColors('solo', 'lobby', []);
    void this.loadKenneyProps();
  }

  private async loadKenneyProps(): Promise<void> {
    const placeProp = async (url: string, items: Array<{ x: number; y: number; z: number; s?: number; ry?: number }>) => {
      const gltf = await AssetManager.loadKenney(url);
      if (!gltf) return;
      for (const p of items) {
        const clone = gltf.scene.clone(true);
        clone.position.set(p.x, p.y, p.z);
        clone.scale.setScalar(p.s ?? 1);
        if (p.ry) clone.rotation.y = p.ry;
        this.group.add(clone);
      }
    };

    await Promise.allSettled([
      placeProp('/assets/models/kenney/mini-dungeon/column.glb', [
        { x: -7.5, y: 0, z: -5.4, s: 1.25 },
        { x: 7.5, y: 0, z: -5.4, s: 1.25 },
        { x: -7.8, y: 0, z: 4.8, s: 1.1 },
        { x: 7.8, y: 0, z: 4.8, s: 1.1 },
      ]),
      placeProp('/assets/models/kenney/mini-dungeon/banner.glb', [
        { x: -6.8, y: 0, z: -5.8, s: 1.35, ry: 0.25 },
        { x: 6.8, y: 0, z: -5.8, s: 1.35, ry: -0.25 },
      ]),
      placeProp('/assets/models/kenney/tower-defense-kit/detail-crystal-large.glb', [
        { x: -8.1, y: 0, z: -0.4, s: 1.15 },
        { x: 8.1, y: 0, z: -0.4, s: 1.15 },
      ]),
      placeProp('/assets/models/kenney/nature-kit/tree_pineRoundA.glb', [
        { x: -9.1, y: 0, z: -4.2, s: 1.35 },
        { x: 9.1, y: 0, z: -4.2, s: 1.35 },
      ]),
      placeProp('/assets/models/kenney/nature-kit/statue_obelisk.glb', [
        { x: 0, y: 0, z: -6.3, s: 1.5 },
      ]),
      (async () => {
        const chest = await AssetManager.loadKenney('/assets/models/kenney/mini-dungeon/chest.glb');
        if (!chest) return;
        this.bossChest = chest.scene.clone(true);
        this.bossChest.scale.setScalar(1.3);
        this.bossChest.position.set(0, 0, -5.6);
        this.bossChest.visible = false;
        this.group.add(this.bossChest);
      })(),
    ]);
  }

  public refreshHexColors(mode: GameMode, phase: string, elementalHexes: ElementalHexTile[]): void {
    this.lastMode = mode;
    this.lastPhase = phase;
    this.elementalHexes = elementalHexes;
    if (this.p2Pedestal) this.p2Pedestal.visible = mode === 'coop';
    this.targetDividerOpacity = mode === 'coop' && phase === 'prep' ? 0.62 : 0;

    let idx = 0;
    for (let row = 0; row < HEX_ROWS; row++) {
      for (let col = 0; col < HEX_COLS; col++) {
        const checker = (col + row) % 2 === 0;
        const eHex = elementalHexes.find((h) => h.col === col && h.row === row);
        if (eHex) {
          this.tmpColor.set(ELEMENTAL_HEX_DEFS[eHex.kind].color).lerp(this.brightMix, 0.26);
        } else if (row <= 3) {
          // Upper enemy half: bright pale marble & soft coral
          this.tmpColor.set(checker ? '#f2e7e1' : '#e4d2ca');
        } else if (mode === 'coop' && phase === 'prep' && col >= 4) {
          // Lower-right P2 prep half: bright butter-cream
          this.tmpColor.set(checker ? '#fceab8' : '#f5da94');
        } else {
          // Lower ally half: bright aqua-mint
          this.tmpColor.set(checker ? '#b8eef5' : '#9de2ec');
        }
        this.hexTiles.setColorAt(idx++, this.tmpColor);
      }
    }
    if (this.hexTiles.instanceColor) this.hexTiles.instanceColor.needsUpdate = true;

    for (let i = 0; i < this.runeRings.length; i++) {
      const h = elementalHexes[i];
      const ring = this.runeRings[i];
      if (!h) {
        ring.visible = false;
        continue;
      }
      const wp = hexToWorld(h.col, h.row);
      ring.position.set(wp.x, 0.038, wp.z);
      (ring.material as THREE.MeshBasicMaterial).color.set(ELEMENTAL_HEX_DEFS[h.kind].color);
      ring.visible = true;
    }
  }

  public setBossChestVisible(v: boolean): void {
    if (this.bossChest) this.bossChest.visible = v;
  }

  public setAtmosphere(level: number, isBossLevel: boolean, isLowHp: boolean, modifierTint?: string): void {
    void modifierTint;
    if (isLowHp) {
      // Bright warm sunset-coral warning (NEVER dark black!)
      this.targetTopColor.set('#f97316');
      this.targetHorizonColor.set('#ffe4d6');
      this.moteColor.setHex(0xfb7185);
    } else if (isBossLevel) {
      // Vibrant sunlit rose-violet daylight
      this.targetTopColor.set('#8b5cf6');
      this.targetHorizonColor.set('#ffd6e7');
      this.moteColor.setHex(0xfde047);
    } else if (level <= 9) {
      // Era 1: Dawn Glade (Đồng Cỏ Bình Minh)
      this.targetTopColor.set('#4ba8f5');
      this.targetHorizonColor.set('#dff4ff');
      this.moteColor.setHex(0xffffff);
    } else if (level <= 19) {
      // Era 2: Golden Highland (Cao Nguyên Nắng Vàng)
      this.targetTopColor.set('#38bdf8');
      this.targetHorizonColor.set('#fef3c7');
      this.moteColor.setHex(0xfde047);
    } else if (level <= 29) {
      // Era 3: Bright Sunset (Hoàng Hôn Cam Sáng)
      this.targetTopColor.set('#fb923c');
      this.targetHorizonColor.set('#ffedd5');
      this.moteColor.setHex(0xfef08a);
    } else {
      // Era 4: Bright Aurora (Cực Quang Xanh Sáng)
      this.targetTopColor.set('#0ea5e9');
      this.targetHorizonColor.set('#ccfbf1');
      this.moteColor.setHex(0x67e8f9);
    }
    (this.motes.material as THREE.PointsMaterial).color.copy(this.moteColor);
  }

  public setLowQualityMode(low: boolean): void {
    this.motes.geometry.setDrawRange(0, low ? 24 : 80);
  }

  public setHoverPos(pos: { x: number; z: number } | null, color = 0x22d3ee): void {
    if (!pos) {
      this.hoverRing.visible = false;
      return;
    }
    this.hoverRing.position.set(pos.x, 0.04, pos.z);
    (this.hoverRing.material as THREE.MeshBasicMaterial).color.setHex(color);
    this.hoverRing.visible = true;
  }

  public setRangeHexes(origin: HexCoord | null, rangeHex: number): void {
    if (!origin || rangeHex <= 0) {
      this.rangeInstanced.count = 0;
      return;
    }
    const hexes = getHexesWithinRange(origin, rangeHex);
    let c = 0;
    for (let i = 0; i < hexes.length && c < 64; i++) {
      const h = hexes[i];
      if (h.col === origin.col && h.row === origin.row) continue;
      const wp = hexToWorld(h.col, h.row);
      this.dummy.position.set(wp.x, 0.028, wp.z);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      this.rangeInstanced.setMatrixAt(c++, this.dummy.matrix);
    }
    this.rangeInstanced.count = c;
    this.rangeInstanced.instanceMatrix.needsUpdate = true;
  }

  public setValidDropHexes(show: boolean, side: Side, mode: GameMode): void {
    if (!show) {
      this.validDropInstanced.count = 0;
      return;
    }
    let c = 0;
    for (let row = 4; row < HEX_ROWS; row++) {
      for (let col = 0; col < HEX_COLS; col++) {
        if (!isAllyPrepHex(col, row, side, mode)) continue;
        const wp = hexToWorld(col, row);
        this.dummy.position.set(wp.x, 0.022, wp.z);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.set(0.92, 1, 0.92);
        this.dummy.updateMatrix();
        this.validDropInstanced.setMatrixAt(c++, this.dummy.matrix);
      }
    }
    this.validDropInstanced.count = c;
    this.validDropInstanced.instanceMatrix.needsUpdate = true;
  }

  /** Zero-GC synergy arc pool update (reuses pre-allocated Float32Arrays!) */
  public setSynergyLines(origin: { x: number; z: number } | null, targets: Array<{ x: number; z: number; color: string }>): void {
    for (let i = 0; i < SYNERGY_POOL_SIZE; i++) {
      const line = this.synergyLines[i];
      if (!origin || i >= targets.length) {
        line.visible = false;
        continue;
      }
      const t = targets[i];
      const attr = line.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      const mx = (origin.x + t.x) * 0.5;
      const mz = (origin.z + t.z) * 0.5;
      for (let s = 0; s < SYNERGY_PTS; s++) {
        const u = s / (SYNERGY_PTS - 1);
        const inv = 1 - u;
        arr[s * 3] = inv * inv * origin.x + 2 * inv * u * mx + u * u * t.x;
        arr[s * 3 + 1] = inv * inv * 0.55 + 2 * inv * u * 1.45 + u * u * 0.55;
        arr[s * 3 + 2] = inv * inv * origin.z + 2 * inv * u * mz + u * u * t.z;
      }
      attr.needsUpdate = true;
      (line.material as THREE.LineBasicMaterial).color.set(t.color);
      line.visible = true;
    }
  }

  public update(dt: number, nowMs: number): void {
    const lerpT = Math.min(1, dt * 1.4);
    this.curTopColor.lerp(this.targetTopColor, lerpT);
    this.curHorizonColor.lerp(this.targetHorizonColor, lerpT);

    // Fade prep-only P1/P2 divider smoothly
    this.prepDividerMat.opacity += (this.targetDividerOpacity - this.prepDividerMat.opacity) * Math.min(1, dt * 6);

    // Rotate elemental hex rune rings softly
    const pulse = 0.55 + Math.sin(nowMs * 0.004) * 0.25;
    for (let i = 0; i < this.runeRings.length; i++) {
      const r = this.runeRings[i];
      if (!r.visible) continue;
      r.rotation.y += dt * 0.9;
      (r.material as THREE.MeshBasicMaterial).opacity = pulse;
    }

    // Float motes
    const pos = this.motePositions;
    for (let i = 0; i < this.moteSpeeds.length; i++) {
      pos[i * 3 + 1] += this.moteSpeeds[i] * dt;
      if (pos[i * 3 + 1] > 6.8) pos[i * 3 + 1] = 0.4;
    }
    this.motes.geometry.attributes.position.needsUpdate = true;

    void this.lastMode;
    void this.lastPhase;
    void this.elementalHexes;
  }
}
