import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  ARENA_MODIFIERS,
  AVATAR_DEFS,
  BEAST_DEFS,
  BEAST_SCALE_GLOBAL,
  BENCH_Z,
  HEX_RADIUS,
  ICON_DEFS,
  ITEM_DEFS,
  LOW_HP_WARNING,
  PREP_YAW_ALLY,
  PREP_YAW_ENEMY,
  PVE_MONSTER_DEFS,
  STAR_SCALE_MULT,
  SUMMON_DEFS,
  UNIT_FLAG,
  benchToWorld,
  getBeastModel,
  getIconPath,
  hexToWorld,
  shortestAngleDelta,
  type CombatEvent,
  type CombatFrameSnapshot,
  type IconKey,
  type ItemId,
  type RoomStateSnapshot,
  type Side,
} from '@ebt/shared';
import { AssetManager, type SpawnedModel } from './AssetManager';
import { ArenaScene } from './ArenaScene';
import { Vfx3DEngine } from './Vfx3DEngine';
import { InputController, type InputCallbacks } from './InputController';
import { useGameStore } from '../store/gameStore';
import { AudioManager } from '../audio/AudioManager';

const BASE_BEAST_HEIGHT = 1.25 * BEAST_SCALE_GLOBAL; // 0.7x scale = 0.875m base!
const AVATAR_HEIGHT = 0.92; // compact avatar beside bench

interface ActorState {
  uid: string;
  defId: string;
  star: 1 | 2 | 3;
  team: 0 | 1;
  ownerSide: 0 | 1 | 2;
  isBench: boolean;
  isBoss: boolean;
  modelUrl: string;
  model: SpawnedModel | null;
  loading: boolean;
  x: number;
  z: number;
  tx: number;
  tz: number;
  yaw: number;
  tyaw: number;
  hp: number;
  maxHp: number;
  trailHp: number;
  shield: number;
  mana: number;
  maxMana: number;
  animState: number;
  flags: number;
  items: ItemId[];
  isSummon: boolean;
  phaseOffset: number;
  lungeTimer: number;
  lungeDx: number;
  lungeDz: number;
  hitFlashTimer: number;
  // DOM caches to skip redundant writes
  overlayEl: HTMLDivElement;
  lastStarText: string;
  lastItemText: string;
  lastStatusKey: string;
  lastHpPct: number;
  lastTrailPct: number;
  lastShieldPct: number;
  lastManaPct: number;
  lastShowBars: boolean;
}

interface FloatingText {
  el: HTMLDivElement;
  active: boolean;
  x: number;
  y: number;
  z: number;
  age: number;
  duration: number;
}

/**
 * Pure Three.js 60 FPS Engine decoupled completely from React state.
 * - Single WebGLRenderer shared with PortraitCache
 * - Zero allocations inside requestAnimationFrame
 * - Automatic Adaptive Quality (no manual settings menu needed!)
 */
export class EngineController {
  private renderer: THREE.WebGLRenderer;
  private envRT: THREE.WebGLRenderTarget;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private arena: ArenaScene;
  private vfx: Vfx3DEngine;
  private input: InputController;
  private container: HTMLElement;
  private overlayLayer: HTMLDivElement;

  private actors = new Map<string, ActorState>();
  private avatarModels: [SpawnedModel | null, SpawnedModel | null] = [null, null];
  private avatarUrls: [string, string] = ['', ''];
  private avatarHop: [number, number] = [0, 0];

  // Instanced Blob Shadows (0 real-time shadowMap cost!)
  private shadowMesh: THREE.InstancedMesh;
  // Instanced Star Auras (2★ cyan/silver, 3★ golden rotating ring!)
  private auraMesh: THREE.InstancedMesh;
  private dummy = new THREE.Object3D();
  private tmpColor = new THREE.Color();
  private projVec = new THREE.Vector3();

  private floatingPool: FloatingText[] = [];
  private emoteEls: [HTMLDivElement, HTMLDivElement];
  private emoteLastAt: [number, number] = [0, 0];

  private rafId = 0;
  private lastTime = 0;
  private shakeTime = 0;
  private shakeAmp = 0;
  private baseCamY = 20.6;
  private baseCamZ = 18.2;

  // Automatic adaptive quality rolling frame-time monitor
  private frameSumMs = 0;
  private frameCount = 0;
  private lowQualityActive = false;

  private lastPhase = '';
  private lastLevel = -1;
  private lastMode = '';
  private lastElemHexKey = '';
  private lastLowHp = false;
  private lastMatchEpoch = -1;
  private auraAngle = 0;
  private scratchBenchSet = new Set<string>();
  private scratchBoardSet = new Set<string>();
  private contextLost = false;

  constructor(container: HTMLElement, overlayLayer: HTMLDivElement, inputCb: Omit<InputCallbacks, 'onHoverUnitChange' | 'onHighlightHex' | 'onShowValidDrops'>) {
    this.container = container;
    this.overlayLayer = overlayLayer;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#6db4e6');
    this.camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.5, 200);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    // Balanced High-Contrast Daylight: prevents white-beast washout while staying crisp and bright
    this.renderer.toneMappingExposure = 1.10;
    this.renderer.shadowMap.enabled = false;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
    container.appendChild(this.renderer.domElement);

    // Lightweight PMREM RoomEnvironment so PBR GLBs show natural form without darkening or over-exposure
    const pmremGen = new THREE.PMREMGenerator(this.renderer);
    this.envRT = pmremGen.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    pmremGen.dispose();

    // High-contrast 3-point balanced daylight light rig (sculpts white fur/feathers cleanly!)
    const hemi = new THREE.HemisphereLight(0xcce8ff, 0x6b7f5e, 1.10);
    const keyLight = new THREE.DirectionalLight(0xfff6e5, 1.30);
    keyLight.position.set(10, 20, 14);
    const fillLight = new THREE.DirectionalLight(0xb8dcff, 0.50);
    fillLight.position.set(-14, 13, -15);
    this.scene.add(hemi, keyLight, fillLight);

    this.arena = new ArenaScene();
    this.scene.add(this.arena.group);

    this.vfx = new Vfx3DEngine();
    this.scene.add(this.vfx.group);
    void this.vfx.loadManifest();

    // Instanced Blob Shadows (0.42 opacity grounds white beasts crisply in 3D, capacity 112 for 28v28 + 14 bench + summons)
    const shGeo = new THREE.CircleGeometry(0.42, 14);
    shGeo.rotateX(-Math.PI / 2);
    this.shadowMesh = new THREE.InstancedMesh(
      shGeo,
      new THREE.MeshBasicMaterial({ color: 0x0f172a, transparent: true, opacity: 0.42, depthWrite: false }),
      112
    );
    this.shadowMesh.frustumCulled = false;
    this.scene.add(this.shadowMesh);

    // Instanced Star, 7G & 9G Auras (capacity 96)
    const auraGeo = new THREE.RingGeometry(HEX_RADIUS * 0.48, HEX_RADIUS * 0.64, 6);
    auraGeo.rotateZ(Math.PI / 6);
    auraGeo.rotateX(-Math.PI / 2);
    this.auraMesh = new THREE.InstancedMesh(
      auraGeo,
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.88, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }),
      96
    );
    this.auraMesh.frustumCulled = false;
    this.auraMesh.count = 0;
    this.scene.add(this.auraMesh);

    // Pooled floating damage text DOM nodes
    for (let i = 0; i < 40; i++) {
      const el = document.createElement('div');
      el.className = 'ebt-dmg-pop';
      el.style.display = 'none';
      this.overlayLayer.appendChild(el);
      this.floatingPool.push({ el, active: false, x: 0, y: 1, z: 0, age: 0, duration: 0.85 });
    }

    const makeEmoteBubble = () => {
      const el = document.createElement('div');
      el.style.cssText =
        'position:absolute;left:0;top:0;display:none;padding:3px 5px;border-radius:10px;' +
        'background:rgba(15,23,42,0.92);border:2px solid #facc15;box-shadow:0 4px 12px rgba(0,0,0,0.5);pointer-events:none;';
      const img = document.createElement('img');
      img.width = 24;
      img.height = 24;
      img.style.display = 'block';
      el.appendChild(img);
      this.overlayLayer.appendChild(el);
      return el;
    };
    this.emoteEls = [makeEmoteBubble(), makeEmoteBubble()];

    this.input = new InputController(this.renderer.domElement, this.camera, {
      ...inputCb,
      onHoverUnitChange: (uid, sx, sy) => this.handleHoverUnit(uid, sx, sy),
      onHighlightHex: (pos, color) => this.arena.setHoverPos(pos, color),
      onShowValidDrops: (show) => {
        const st = useGameStore.getState().roomState;
        this.arena.setValidDropHexes(show && Boolean(st), st?.mySide ?? 0, st?.mode ?? 'solo');
      },
    });

    this.handleResize();
    window.addEventListener('resize', this.handleResize);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost, false);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored, false);
    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.contextLost = true;
  };

  private handleContextRestored = () => {
    this.contextLost = false;
    try {
      this.envRT.dispose();
      const pmremGen = new THREE.PMREMGenerator(this.renderer);
      this.envRT = pmremGen.fromScene(new RoomEnvironment(), 0.04);
      this.scene.environment = this.envRT.texture;
      pmremGen.dispose();
    } catch {
      // ignore
    }
    this.handleResize();
  };

  private handleResize = () => {
    const w = Math.max(320, this.container.clientWidth);
    const h = Math.max(240, this.container.clientHeight);
    this.camera.aspect = w / h;
    // Fixed bottom-to-top camera auto-fit for 10x10 Hex Grid (100 hexes) + 12-slot Bench + 2 Avatars
    const aspect = w / h;
    const zoom = aspect < 1.55 ? 1.16 : aspect < 1.72 ? 1.07 : 1.0;
    this.baseCamY = 20.6 * zoom;
    this.baseCamZ = 18.2 * zoom;
    this.camera.position.set(0, this.baseCamY, this.baseCamZ);
    this.camera.lookAt(0, 0, 1.35);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
  };

  private handleHoverUnit(uid: string | null, sx: number, sy: number): void {
    const st = useGameStore.getState().roomState;
    if (!uid || !st) {
      useGameStore.getState().setHoveredUnit(null);
      this.arena.setRangeHexes(null, 0);
      this.arena.setSynergyLines(null, []);
      return;
    }
    const me = st.players[st.mySide];
    const unit = [...me.board, ...me.bench].find((u) => u.uid === uid);
    if (!unit) return;
    useGameStore.getState().setHoveredUnit({ unit, screenX: sx, screenY: sy });

    const def = BEAST_DEFS[unit.defId];
    if (!def) return;

    if (unit.location === 'board') {
      const originPos = hexToWorld(unit.col, unit.row);
      this.arena.setRangeHexes({ col: unit.col, row: unit.row }, def.range);

      // Zero-GC Synergy Arcs linking matching origin/element allies on board
      const links: Array<{ x: number; z: number; color: string }> = [];
      for (const ally of me.board) {
        if (ally.uid === unit.uid) continue;
        const adef = BEAST_DEFS[ally.defId];
        if (!adef) continue;
        if (adef.origin === def.origin || adef.element === def.element) {
          const ap = hexToWorld(ally.col, ally.row);
          links.push({ x: ap.x, z: ap.z, color: adef.element === def.element ? '#facc15' : '#22d3ee' });
        }
      }
      this.arena.setSynergyLines(originPos, links);
    } else {
      this.arena.setRangeHexes(null, 0);
      this.arena.setSynergyLines(null, []);
    }
  }

  public syncRoomState(state: RoomStateSnapshot): void {
    // Auto-reset 3D scene & pools cleanly when a new match / rematch starts (zero memory/actor carryover!)
    if (this.lastMatchEpoch !== -1 && state.matchEpoch !== this.lastMatchEpoch) {
      this.resetMatchScene();
    }
    this.lastMatchEpoch = state.matchEpoch;

    const mod = ARENA_MODIFIERS[state.arenaModifier];
    const isLowHp = state.teamHp <= LOW_HP_WARNING;
    const elemKey = state.elementalHexes.map((h) => `${h.col},${h.row},${h.kind}`).join('|');

    if (this.lastPhase !== state.phase || this.lastMode !== state.mode || this.lastElemHexKey !== elemKey) {
      this.arena.refreshHexColors(state.mode, state.phase, state.elementalHexes);
      this.lastElemHexKey = elemKey;
      this.lastMode = state.mode;
    }

    this.arena.setAtmosphere(state.level, state.isBossLevel || state.isFinalBoss, isLowHp, mod?.skyTint);
    this.arena.setBossChestVisible(state.isBossLevel || state.isFinalBoss);

    if (isLowHp && !this.lastLowHp) {
      this.lastLowHp = true;
      this.pushBanner('BÁO ĐỘNG ĐỎ!', 'HP đội dưới 25 — Cố thủ sống sót!', '#ef4444', 'ui_heart_broken');
      this.triggerShake(0.28, 0.2);
    } else if (!isLowHp) {
      this.lastLowHp = false;
    }

    if (this.lastPhase !== state.phase || this.lastLevel !== state.level) {
      this.lastPhase = state.phase;
      this.lastLevel = state.level;
      AudioManager.playBgmForState(state.phase, state.level, state.isBossLevel || state.isFinalBoss, isLowHp);

      if (state.phase === 'prep' && state.level === 1) {
        this.pushBanner(mod.name, mod.desc, mod.color, mod.icon);
      } else if (state.phase === 'prep' && state.isFinalBoss) {
        this.pushBanner(
          'VÒNG CUỐI SIÊU KHÓ — LEVEL 25!',
          'ĐẠI CHIẾN THẦN THÚ TỐI THƯỢNG (28 SLOT) — Toàn đội dốc toàn lực!',
          '#e11d48',
          'ui_crown'
        );
        this.triggerShake(0.42, 0.35);
        AudioManager.playSfx('sfx_warning');
      } else if (state.phase === 'prep' && state.isBossLevel && state.bossTitle) {
        this.pushBanner(state.bossTitle, 'Hạ gục Boss để hồi +3 HP & mở Rương Kho Báu!', '#f43f5e', 'ui_alert');
        AudioManager.playSfx('sfx_warning');
      } else if (state.phase === 'round_result' && state.lastRoundSummary) {
        const rs = state.lastRoundSummary;
        if (rs.winnerSide === 0) {
          this.avatarHop[0] = 1.0;
          if (state.mode === 'coop') this.avatarHop[1] = 1.0;
          AudioManager.playSfx(rs.isFinalBoss ? 'sfx_victory' : 'sfx_win', 0.6);
          this.pushBanner(
            rs.isFinalBoss ? 'PHÁ ĐẢO VÒNG CUỐI LV.25!' : 'CHIẾN THẮNG — HẠ SẠCH ĐỊCH',
            rs.rewardsNote || `Toàn đội hạ sạch quái Level ${rs.level}!`,
            '#16a34a',
            rs.isFinalBoss ? 'ui_crown' : 'ui_stars'
          );
        } else if (rs.endReason === 'timeout') {
          AudioManager.playSfx('sfx_defeat', 0.55);
          this.pushBanner(
            `HẾT GIỜ — CÒN ${Math.max(1, rs.survivingEnemies)} QUÁI (-${rs.damageTaken} HP)`,
            rs.rewardsNote || 'Chưa kịp hạ hết quái trước khi hết 65s!',
            '#ea580c',
            'ui_timer'
          );
        } else {
          AudioManager.playSfx('sfx_loss', 0.55);
          this.pushBanner(
            `THẤT BẠI — ĐỘI ĐÃ GỤC (-${rs.damageTaken} HP)`,
            rs.rewardsNote || 'Điều chỉnh đội hình & trang bị cho vòng tiếp theo!',
            '#dc2626',
            'ui_heart_broken'
          );
        }
      } else if (state.phase === 'victory_final') {
        AudioManager.playSfx('sfx_victory', 0.8);
      }
    }

    // Sync compact Tactician Avatars at bottom-left / bottom-right beside Bench
    for (const side of [0, 1] as Side[]) {
      const active = state.players[side].active;
      const avDef = AVATAR_DEFS.find((a) => a.id === state.players[side].avatarId) ?? AVATAR_DEFS[0];
      if (!active) {
        if (this.avatarModels[side]) {
          this.scene.remove(this.avatarModels[side]!.root);
          AssetManager.releaseBeast(this.avatarModels[side]);
          this.avatarModels[side] = null;
          this.avatarUrls[side] = '';
        }
        continue;
      }
      if (this.avatarUrls[side] !== avDef.model) {
        this.avatarUrls[side] = avDef.model;
        if (this.avatarModels[side]) {
          this.scene.remove(this.avatarModels[side]!.root);
          AssetManager.releaseBeast(this.avatarModels[side]);
          this.avatarModels[side] = null;
        }
        void AssetManager.spawnBeast(avDef.model, AVATAR_HEIGHT).then((m) => {
          if (this.avatarUrls[side] !== avDef.model) {
            AssetManager.releaseBeast(m);
            return;
          }
          m.root.position.set(side === 0 ? -8.0 : 8.0, 0.22, BENCH_Z);
          m.root.rotation.y = PREP_YAW_ALLY; // look UP toward the battlefield!
          this.scene.add(m.root);
          this.avatarModels[side] = m;
        });
      }
    }

    // ALWAYS upsert & display local player's 12-slot 3D Bench in ALL phases including COMBAT!
    const me = state.players[state.mySide];
    this.scratchBenchSet.clear();
    for (const bu of me.bench) {
      this.scratchBenchSet.add(bu.uid);
      const bp = benchToWorld(bu.benchIndex);
      this.upsertActor(bu.uid, bu.defId, bu.star, 0, state.mySide, true, false, bp.x, bp.z, PREP_YAW_ALLY, bu.items, false);
    }
    this.pruneActors(this.scratchBenchSet, true);

    // RESOLUTION BEAT FIX: Do NOT wipe/snap combat actors during 'round_result' (2.2s)!
    // Keep final combat actors visible so killing blows, death VFX, and victory hops play out cleanly!
    if (state.phase !== 'combat' && state.phase !== 'round_result') {
      this.scratchBoardSet.clear();
      for (const side of [0, 1] as Side[]) {
        if (!state.players[side].active) continue;
        for (const u of state.players[side].board) {
          this.scratchBoardSet.add(u.uid);
          const wp = hexToWorld(u.col, u.row);
          this.upsertActor(u.uid, u.defId, u.star, 0, side, false, false, wp.x, wp.z, PREP_YAW_ALLY, u.items, false);
        }
      }
      for (const eu of state.nextEnemyWave) {
        this.scratchBoardSet.add(eu.uid);
        const wp = hexToWorld(eu.col, eu.row);
        this.upsertActor(eu.uid, eu.defId, eu.star, 1, 2, false, eu.isBoss, wp.x, wp.z, PREP_YAW_ENEMY, eu.items, false);
      }
      this.pruneActors(this.scratchBoardSet, false);
    }
  }

  public syncCombatFrame(frame: CombatFrameSnapshot): void {
    useGameStore.getState().setCombatHud(frame.t, frame.overtime, frame.damageMeter);

    // ONLY update & prune board actors (isBench === false). Bench units remain 100% visible!
    this.scratchBoardSet.clear();
    for (let i = 0; i < frame.units.length; i++) {
      const tup = frame.units[i];
      const [uid, team, ownerSide, defId, star, _col, _row, x, z, yaw, hp, maxHp, shield, mana, maxMana, animState, flags, items, isSum, isBoss] = tup;
      if (hp <= 0) continue;
      this.scratchBoardSet.add(uid);
      const a = this.upsertActor(uid, defId, star, team, ownerSide, false, isBoss === 1, x, z, yaw, items, isSum === 1);
      a.hp = hp;
      a.maxHp = maxHp;
      if (a.trailHp < hp) a.trailHp = hp;
      a.shield = shield;
      a.mana = mana;
      a.maxMana = maxMana;
      a.animState = animState;
      a.flags = flags;
    }
    this.pruneActors(this.scratchBoardSet, false);

    for (let i = 0; i < frame.events.length; i++) {
      this.handleCombatEvent(frame.events[i]);
    }
  }

  public handleCombatEvent(ev: CombatEvent): void {
    switch (ev.type) {
      case 'attack': {
        if (ev.ranged && ev.projectileVfx) {
          this.vfx.spawnProjectile(ev.projectileVfx, ev.x, ev.z, ev.tx, ev.tz);
        } else {
          // Crisp weighty melee lunge tuned for slower readable combat pace!
          const a = this.actors.get(ev.fromUid);
          if (a) {
            const dx = ev.tx - ev.x;
            const dz = ev.tz - ev.z;
            const d = Math.hypot(dx, dz) || 1;
            a.lungeTimer = 0.18;
            a.lungeDx = (dx / d) * 0.3;
            a.lungeDz = (dz / d) * 0.3;
          }
          this.vfx.spawnBillboard('px2/melee/dual-claw-rend', (ev.x + ev.tx) * 0.5, 0.65, (ev.z + ev.tz) * 0.5, 0.65, 1.15, 0.22);
        }
        break;
      }
      case 'cast_skill': {
        if (ev.defId === 'monster_stone_golem') {
          // Cự Thạch Golem 9G: seismic shockwave + golden-jade fortress shield dome + aegis pillar
          this.vfx.spawnDecal('px2/impacts/ground-slam', ev.x, ev.z, ev.star === 3 ? 4.8 : 3.6, 0.85, 0xfacc15);
          this.vfx.spawnDecal('px2/impacts/shockwave-ring', ev.x, ev.z, ev.star === 3 ? 5.2 : 3.8, 0.72, 0x34d399);
          this.vfx.spawnShieldDome(ev.x, ev.z, ev.star === 3 ? 1.8 : 1.35, 0xfde047, 1.1);
          this.vfx.spawnPillar('px2/holy/aegis-ward', ev.x, ev.z, 1.5, 0.85, 0x6ee7b7);
          this.triggerShake(ev.star === 3 ? 0.34 : 0.2, 0.24);
        } else if (ev.defId === 'monster_werewolf') {
          // Lang Vương Huyết Nguyệt 9G: blood-moon howl ring + crimson aura + savage dual/heavy slashes
          this.vfx.spawnDecal('px2/telegraphs/boss-roar-wave', ev.x, ev.z, ev.star === 3 ? 4.4 : 3.2, 0.75, 0xf43f5e);
          this.vfx.spawnPillar('px1/shadow/shadow_aura', ev.x, ev.z, 1.4, 0.75, 0xe11d48);
          this.vfx.spawnBillboard('px2/melee/heavy-cleave', ev.tx, 0.85, ev.tz, 1.1, ev.star === 3 ? 2.8 : 2.0, 0.45, 0xf43f5e);
          this.vfx.spawnBillboard('px2/melee/dual-claw-rend', ev.tx, 0.75, ev.tz, 1.0, 2.2, 0.38, 0xfb7185);
          this.triggerShake(ev.star === 3 ? 0.3 : 0.18, 0.2);
        } else if (ev.defId === 'monster_insectoid') {
          // Trùng Đế Ngoại Tinh 9G: piercing purple-emerald beam + void rift + corrosive poison zone
          this.vfx.spawnProjectile('px2/projectiles/shadow-bolt-flight', ev.x, ev.z, ev.tx, ev.tz, 0xa855f7, 0.24);
          this.vfx.spawnProjectile('px2/projectiles/poison-dart', ev.x, ev.z, ev.tx, ev.tz, 0x22c55e, 0.28);
          this.vfx.spawnDecal('px2/shadow/void-rift', (ev.x + ev.tx) * 0.5, (ev.z + ev.tz) * 0.5, 2.6, 0.75, 0xa855f7);
          this.vfx.spawnDecal('px2/nature/poison-cloud', ev.tx, ev.tz, ev.star === 3 ? 4.6 : 3.0, ev.star === 3 ? 1.6 : 0.9, 0x22c55e);
          this.vfx.spawnBillboard('px2/shadow/void-implosion', ev.tx, 0.8, ev.tz, 1.0, ev.star === 3 ? 2.8 : 2.0, 0.5, 0x4ade80);
          this.triggerShake(ev.star === 3 ? 0.28 : 0.16, 0.2);
        } else {
          this.vfx.spawnDecal(ev.vfx, ev.tx, ev.tz, ev.star === 3 ? 3.2 : 2.2, 0.65);
          this.vfx.spawnBillboard('px2/impacts/shockwave-ring', ev.x, 0.7, ev.z, 0.9, ev.star === 3 ? 2.6 : 1.8, 0.42);
        }
        break;
      }
      case 'boss_stomp_warn': {
        this.vfx.spawnDecal('px2/telegraphs/aoe-circle-warn', ev.x, ev.z, ev.radiusHex * HEX_RADIUS * 3.1, ev.delay, 0xef4444);
        break;
      }
      case 'boss_stomp_hit': {
        this.vfx.spawnBillboard('px2/impacts/ground-slam', ev.x, 0.6, ev.z, 1.4, 3.8, 0.55, 0xf97316);
        this.triggerShake(0.32, 0.24);
        AudioManager.playSfx('sfx_stomp');
        break;
      }
      case 'damage_pop': {
        if (ev.targetUid && ev.kind !== 'heal' && ev.kind !== 'shield') {
          const tgt = this.actors.get(ev.targetUid);
          if (tgt) tgt.hitFlashTimer = 0.08; // crisp 80ms hit flash
        }
        if (ev.crit) {
          this.vfx.spawnBillboard('px2/impacts/crit-hit', ev.x, 0.85, ev.z, 0.75, 1.45, 0.3, 0xfde047);
        }
        const col =
          ev.kind === 'physical' ? '#fb923c' : ev.kind === 'magic' ? '#38bdf8' : ev.kind === 'true' ? '#f8fafc' : ev.kind === 'shield' ? '#fde047' : '#4ade80';
        this.spawnFloatingText(ev.x, 1.35, ev.z, `${ev.kind === 'heal' ? '+' : ''}${ev.amount}${ev.crit ? '!' : ''}`, col, ev.crit);
        break;
      }
      case 'death': {
        this.vfx.spawnBillboard('px2/impacts/death-poof', ev.x, 0.65, ev.z, 0.9, 1.7, 0.45);
        AudioManager.playSfx(ev.isBoss ? 'sfx_boom' : 'sfx_pop', ev.isBoss ? 0.7 : 0.38);
        if (ev.isBoss) this.triggerShake(0.4, 0.32);
        break;
      }
      case 'overtime': {
        this.pushBanner('CUỒNG NỘ! x2 Tốc Đánh', 'Mọi linh thú tăng gấp đôi Tốc Đánh · -50% Hồi Máu', '#ef4444', 'ui_exclamations');
        AudioManager.playSfx('sfx_warning');
        break;
      }
      case 'hex_ping': {
        this.arena.spawnPing(ev.col, ev.row, ev.side);
        AudioManager.playSfx('sfx_rally', 0.6);
        this.pushBanner('TÍN HIỆU CO-OP', ev.label, ev.side === 1 ? '#d97706' : '#0284c7', 'ui_ping');
        break;
      }
      case 'apex_arrival': {
        const isNine = ev.cost === 9;
        this.vfx.spawnDecal('px2/impacts/shockwave-ring', ev.x, ev.z, ev.isTwoSlot ? 4.4 : isNine ? 3.8 : 3.2, 0.95, isNine ? 0xf43f5e : 0xe879f9);
        this.vfx.spawnPillar('px2/ui/level-up', ev.x, ev.z, ev.isTwoSlot ? 2.4 : isNine ? 2.0 : 1.7, 1.4, isNine ? 0xf43f5e : 0xfacc15);
        this.vfx.spawnBillboard('px2/ui/star-burst-pickup', ev.x, 1.5, ev.z, 1.8, 3.2, 0.85, 0xfde047);
        AudioManager.playSfx('sfx_upgrade_legend', 0.85);
        this.triggerShake(ev.isTwoSlot ? 0.38 : isNine ? 0.28 : 0.22, 0.28);
        this.pushBanner(
          isNine ? 'THẦN QUÁI 9G GIÁNG LÂM!' : 'THẦN THÚ 7G GIÁNG LÂM!',
          `${ev.name} ${'★'.repeat(ev.star)}${ev.isTwoSlot ? ' • CỰ THÚ 2 SLOT TỐI THƯỢNG!' : isNine ? ' • BẬC 5 THẦN QUÁI!' : ''}`,
          isNine ? '#e11d48' : '#a21caf',
          'ui_stars'
        );
        break;
      }
      case 'monster_unlocked': {
        this.vfx.spawnPillar('px2/ui/level-up', 0, 2.2, 2.4, 1.6, 0xf43f5e);
        this.vfx.spawnDecal('px2/impacts/shockwave-ring', 0, 2.2, 5.2, 1.1, 0xfacc15);
        this.vfx.spawnBillboard('px2/ui/star-burst-pickup', 0, 1.7, 2.2, 2.0, 3.6, 0.95, 0xfde047);
        AudioManager.playSfx('sfx_upgrade_legend', 0.9);
        this.triggerShake(0.3, 0.25);
        this.pushBanner(
          `MỞ KHÓA THẦN QUÁI 9G (${ev.unlockedCount}/${ev.totalMonsters})!`,
          `${ev.name} — ${ev.subtitle}`,
          '#e11d48',
          'ui_unlock'
        );
        break;
      }
      case 'team_synergy_max': {
        this.vfx.spawnDecal('px2/impacts/shockwave-ring', 0, 2.8, 5.2, 1.0, 0x38bdf8);
        AudioManager.playSfx('sfx_synergy', 0.75);
        this.pushBanner(
          `CỘNG HƯỞNG CỰC ĐẠI (6/6)!`,
          `Cả đội P1 + P2 kích hoạt mốc tối thượng ${ev.label}!`,
          '#0284c7',
          'ui_hearts'
        );
        break;
      }
      case 'star_up': {
        this.vfx.spawnDecal('px2/impacts/shockwave-ring', ev.x, ev.z, ev.star === 3 ? 4.2 : 2.8, 0.85, 0xfacc15);
        this.vfx.spawnPillar('px2/ui/level-up', ev.x, ev.z, ev.star === 3 ? 2.2 : 1.5, 1.3, 0xfde047);
        this.vfx.spawnBillboard('px2/ui/star-burst-pickup', ev.x, 1.45, ev.z, 1.6, 3.0, 0.8, 0xfbbf24);
        this.vfx.spawnProjectile('px2/projectiles/holy-lance-flight', ev.x - 1.4, ev.z - 1.0, ev.x, ev.z, 0xfde047, 0.24);
        this.vfx.spawnProjectile('px2/projectiles/holy-lance-flight', ev.x + 1.4, ev.z + 1.0, ev.x, ev.z, 0x38bdf8, 0.24);
        AudioManager.playSfx(ev.star === 3 ? 'sfx_upgrade_3' : 'sfx_upgrade_2');
        this.triggerShake(ev.star === 3 ? 0.36 : 0.16, ev.star === 3 ? 0.26 : 0.12);
        if (ev.star === 3) {
          const bName = BEAST_DEFS[ev.defId]?.name ?? ev.defId;
          this.pushBanner(`ĐỘT PHÁ 3★!`, `${bName} đạt sức mạnh tối thượng!`, '#facc15', 'ui_stars');
        }
        break;
      }
      case 'evolve': {
        if (ev.star === 2) {
          this.pushBanner(`TIẾN HÓA 2★`, `${ev.name} đã biến hình!`, '#38bdf8', 'ui_star');
        }
        break;
      }
      case 'unit_sold': {
        this.vfx.spawnBillboard('px2/ui/coin-pickup', ev.x, 0.9, ev.z, 1.0, 1.9, 0.55, 0xfacc15, 0.9);
        this.spawnFloatingText(ev.x, 1.3, ev.z, `+${ev.gold}G`, '#facc15', true);
        AudioManager.playSfx('sfx_payfee');
        break;
      }
      case 'gold_gift': {
        this.pushBanner(`HỖ TRỢ ĐỒNG ĐỘI`, `P${ev.fromSide + 1} gửi +${ev.amount}G cho P${ev.toSide + 1}!`, '#facc15', 'ui_gold');
        AudioManager.playSfx('sfx_gold');
        break;
      }
      case 'loot_drop': {
        this.vfx.spawnPillar('px2/ui/loot-beam', ev.x, ev.z, 1.7, 1.8, 0xfbbf24);
        this.avatarHop[0] = 1.0;
        AudioManager.playSfx('sfx_victory');
        break;
      }
    }
  }

  private pushBanner(title: string, subtitle: string, color: string, icon: IconKey): void {
    useGameStore.getState().pushBanner({ title, subtitle, color, icon });
  }

  private upsertActor(
    uid: string,
    defId: string,
    star: 1 | 2 | 3,
    team: 0 | 1,
    ownerSide: 0 | 1 | 2,
    isBench: boolean,
    isBoss: boolean,
    x: number,
    z: number,
    yaw: number,
    items: ItemId[],
    isSummon: boolean
  ): ActorState {
    const modelUrl = getBeastModel(defId, star);
    let actor = this.actors.get(uid);

    if (!actor) {
      const overlayEl = document.createElement('div');
      overlayEl.className = 'ebt-unit-hud';
      overlayEl.innerHTML =
        `<div class="ebt-unit-stars"></div>` +
        `<div class="ebt-unit-status"></div>` +
        `<div class="ebt-bar-hp"><div class="ebt-bar-trail"></div><div class="ebt-bar-fill"></div><div class="ebt-bar-shield"></div></div>` +
        `<div class="ebt-bar-mana"><div class="ebt-bar-mfill"></div></div>` +
        `<div class="ebt-unit-items"></div>`;
      this.overlayLayer.appendChild(overlayEl);

      actor = {
        uid, defId, star, team, ownerSide, isBench, isBoss, modelUrl,
        model: null, loading: false,
        x, z, tx: x, tz: z, yaw, tyaw: yaw,
        hp: 100, maxHp: 100, trailHp: 100, shield: 0, mana: 0, maxMana: 100,
        animState: 0, flags: 0, items, isSummon,
        phaseOffset: Math.random() * Math.PI * 2,
        lungeTimer: 0, lungeDx: 0, lungeDz: 0, hitFlashTimer: 0,
        overlayEl,
        lastStarText: '', lastItemText: '', lastStatusKey: '',
        lastHpPct: -1, lastTrailPct: -1, lastShieldPct: -1, lastManaPct: -1,
        lastShowBars: false,
      };
      this.actors.set(uid, actor);
      this.loadActorModel(actor);
    } else {
      actor.tx = x;
      actor.tz = z;
      actor.tyaw = yaw;
      actor.items = items;
      actor.isBench = isBench;
      if (actor.star !== star || actor.modelUrl !== modelUrl) {
        actor.star = star;
        actor.modelUrl = modelUrl;
        if (actor.model) {
          this.scene.remove(actor.model.root);
          AssetManager.releaseBeast(actor.model);
          actor.model = null;
        }
        this.loadActorModel(actor);
      }
    }
    return actor;
  }

  private loadActorModel(actor: ActorState): void {
    if (actor.loading) return;
    actor.loading = true;
    const def = BEAST_DEFS[actor.defId];
    const pveDef = PVE_MONSTER_DEFS[actor.defId];
    const sumDef = SUMMON_DEFS[actor.defId];
    const baseScale = def?.baseScale ?? pveDef?.baseScale ?? sumDef?.baseScale ?? 1.0;
    const bossBoost = actor.isBoss ? 1.28 : 1.0;
    // 0.7x global beast scale * dramatic star scale (1.0 / 1.18 / 1.42)
    const targetH = BASE_BEAST_HEIGHT * baseScale * STAR_SCALE_MULT[actor.star] * bossBoost;
    const url = actor.modelUrl;

    void AssetManager.spawnBeast(url, targetH)
      .then((model) => {
        if (!this.actors.has(actor.uid) || actor.modelUrl !== url) {
          AssetManager.releaseBeast(model);
          return;
        }
        model.root.position.set(actor.x, 0, actor.z);
        model.root.rotation.y = actor.yaw;
        this.scene.add(model.root);
        actor.model = model;
        actor.loading = false;
      })
      .catch(() => {
        actor.loading = false;
      });
  }

  private pruneActors(keep: Set<string>, benchOnly: boolean): void {
    for (const [uid, actor] of this.actors.entries()) {
      if (actor.isBench !== benchOnly) continue;
      if (keep.has(uid)) continue;
      if (actor.model) {
        this.scene.remove(actor.model.root);
        AssetManager.releaseBeast(actor.model);
      }
      actor.overlayEl.remove();
      this.actors.delete(uid);
    }
  }

  private spawnFloatingText(x: number, y: number, z: number, text: string, color: string, big = false): void {
    const slot = this.floatingPool.find((f) => !f.active) ?? this.floatingPool[0];
    slot.active = true;
    slot.x = x; slot.y = y; slot.z = z;
    slot.age = 0; slot.duration = big ? 1.05 : 0.78;
    slot.el.textContent = text;
    slot.el.style.color = color;
    slot.el.style.fontSize = big ? '17px' : '12px';
    slot.el.style.display = 'block';
  }

  private triggerShake(amp: number, duration: number): void {
    this.shakeAmp = Math.max(this.shakeAmp, amp);
    this.shakeTime = Math.max(this.shakeTime, duration);
  }

  private loop = (now: number) => {
    this.rafId = requestAnimationFrame(this.loop);
    if (document.hidden || this.contextLost) {
      this.lastTime = now;
      return;
    }

    const rawDt = (now - this.lastTime) / 1000;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));
    this.lastTime = now;

    // Automatic Adaptive Quality: if average frameTime > 22.2ms (< 45 FPS) over ~90 frames, drop DPR & particles
    if (!this.lowQualityActive && rawDt > 0 && rawDt < 0.25) {
      this.frameSumMs += rawDt * 1000;
      this.frameCount++;
      if (this.frameCount >= 90) {
        const avg = this.frameSumMs / this.frameCount;
        if (avg > 22.2) {
          this.renderer.setPixelRatio(1.0);
          this.arena.setLowQualityMode(true);
          this.lowQualityActive = true;
        }
        this.frameSumMs = 0;
        this.frameCount = 0;
      }
    }

    const st = useGameStore.getState().roomState;
    const isCombat = st?.phase === 'combat';
    const isRoundResult = st?.phase === 'round_result';
    const winnerTeam = st?.lastRoundSummary?.winnerSide === 0 ? 0 : st?.lastRoundSummary?.winnerSide === 1 ? 1 : -1;
    this.arena.update(dt, now);
    this.vfx.update(dt);
    this.auraAngle += dt * 1.4;

    // Camera micro-shake
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      this.camera.position.set(
        (Math.random() - 0.5) * this.shakeAmp,
        this.baseCamY + (Math.random() - 0.5) * this.shakeAmp,
        this.baseCamZ
      );
    } else {
      this.camera.position.set(0, this.baseCamY, this.baseCamZ);
    }

    // Compact Avatar breathing & celebration hop
    for (const side of [0, 1] as Side[]) {
      const av = this.avatarModels[side];
      if (!av) continue;
      if (av.mixer) av.mixer.update(dt);
      const hop = this.avatarHop[side] > 0 ? Math.sin(this.avatarHop[side] * Math.PI) * 0.45 : 0;
      if (this.avatarHop[side] > 0) this.avatarHop[side] = Math.max(0, this.avatarHop[side] - dt * 1.5);
      av.root.position.y = 0.22 + hop + Math.sin(now * 0.003 + side) * 0.03;
    }

    const cw = this.container.clientWidth;
    const ch = this.container.clientHeight;
    let shadowIdx = 0;
    let auraIdx = 0;
    const interp = Math.min(1, dt * 14);
    const yawInterp = Math.min(1, dt * 16);

    for (const a of this.actors.values()) {
      a.x += (a.tx - a.x) * interp;
      a.z += (a.tz - a.z) * interp;
      a.yaw += shortestAngleDelta(a.yaw, a.tyaw) * yawInterp;
      if (a.trailHp > a.hp) a.trailHp = Math.max(a.hp, a.trailHp - a.maxHp * 0.55 * dt);

      let lx = 0;
      let lz = 0;
      if (a.lungeTimer > 0) {
        a.lungeTimer = Math.max(0, a.lungeTimer - dt);
        const s = Math.sin((a.lungeTimer / 0.18) * Math.PI);
        lx = a.lungeDx * s;
        lz = a.lungeDz * s;
      }

      if (a.model) {
        if (a.model.mixer) a.model.mixer.update(dt);
        const isCelebrating = isRoundResult && !a.isBench && winnerTeam !== -1 && a.team === winnerTeam;
        const bob = isCelebrating
          ? Math.abs(Math.sin(now * 0.011 + a.phaseOffset)) * 0.36
          : a.animState === 1
            ? Math.abs(Math.sin(now * 0.012 + a.phaseOffset)) * 0.14
            : Math.sin(now * 0.003 + a.phaseOffset) * 0.03;
        a.model.root.position.set(a.x + lx, bob, a.z + lz);
        a.model.root.rotation.y = a.yaw;
        const polyScale = (a.flags & UNIT_FLAG.POLYMORPH) !== 0 ? 0.6 : 1.0;
        a.model.root.scale.setScalar(polyScale);

        // 80ms hit flash pulse
        if (a.hitFlashTimer > 0) {
          a.hitFlashTimer = Math.max(0, a.hitFlashTimer - dt);
          if (a.hitFlashTimer > 0) {
            for (let m = 0; m < a.model.materials.length; m++) {
              a.model.materials[m].emissive.setHex(0xffffff);
              a.model.materials[m].emissiveIntensity = 0.52;
            }
          } else {
            for (let m = 0; m < a.model.materials.length; m++) {
              a.model.materials[m].emissive.setHex(a.model.baseEmissive[m]);
              a.model.materials[m].emissiveIntensity = 1.0;
            }
          }
        }
      }

      // Instanced blob shadow (up to 112 units for 28v28 + 14 bench + summons)
      if (shadowIdx < 112) {
        const sc = (a.isBoss ? 1.42 : STAR_SCALE_MULT[a.star]) * (a.isBench ? 0.85 : 1.0);
        this.dummy.position.set(a.x, 0.015, a.z);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.setScalar(sc);
        this.dummy.updateMatrix();
        this.shadowMesh.setMatrixAt(shadowIdx++, this.dummy.matrix);
      }

      // Instanced Aura: crimson-starlight for 9G Mythic Monsters, crimson-gold for sole 2-Slot 7G Titan, royal magenta for 1-Slot 7G, gold for 3★, cyan for 2★
      const beastDef = BEAST_DEFS[a.defId];
      const isTwoSlotKing = beastDef?.slotCost === 2 && !a.isSummon;
      const isSevenGold = beastDef?.cost === 7 && !a.isSummon;
      const isNineGold = beastDef?.cost === 9 && !a.isSummon;
      if ((a.star >= 2 || isTwoSlotKing || isSevenGold || isNineGold) && !a.isSummon && auraIdx < 96) {
        const isThree = a.star === 3;
        this.dummy.position.set(a.x, 0.032, a.z);
        this.dummy.rotation.set(0, isThree || isTwoSlotKing || isSevenGold || isNineGold ? this.auraAngle : 0, 0);
        const pulse =
          isThree || isTwoSlotKing || isSevenGold || isNineGold
            ? 1.08 + Math.sin(now * 0.006 + a.phaseOffset) * 0.11
            : 0.9;
        this.dummy.scale.setScalar(
          pulse * (a.isBoss ? 1.38 : isTwoSlotKing ? 1.28 : isNineGold ? 1.20 : isSevenGold ? 1.12 : 1.0)
        );
        this.dummy.updateMatrix();
        this.auraMesh.setMatrixAt(auraIdx, this.dummy.matrix);
        this.tmpColor.setHex(
          isNineGold ? (isThree ? 0xfacc15 : 0xf43f5e) : isTwoSlotKing ? 0xff5a1f : isThree ? 0xfacc15 : isSevenGold ? 0xe879f9 : 0x38bdf8
        );
        this.auraMesh.setColorAt(auraIdx, this.tmpColor);
        auraIdx++;
      }

      // Projected DOM overhead HUD (dirty-checked for zero layout thrash!)
      this.projVec.set(a.x, (a.isBoss ? 1.7 : 1.25) + (a.star - 1) * 0.18, a.z).project(this.camera);
      if (this.projVec.z >= 1) {
        a.overlayEl.style.display = 'none';
      } else {
        const sx = (this.projVec.x * 0.5 + 0.5) * cw;
        const sy = (-this.projVec.y * 0.5 + 0.5) * ch;
        a.overlayEl.style.display = 'flex';
        a.overlayEl.style.transform = `translate3d(${sx}px, ${sy}px, 0) translate(-50%, -100%)`;

        const starKey = a.isSummon ? '' : a.isBoss ? 'BOSS' : String(a.star);
        if (a.lastStarText !== starKey) {
          a.lastStarText = starKey;
          const starEl = a.overlayEl.children[0] as HTMLDivElement;
          starEl.textContent = '';
          if (a.isBoss) {
            const badge = document.createElement('span');
            badge.className = 'ebt-unit-boss-pill';
            const img = document.createElement('img');
            img.src = getIconPath('ui_crown');
            img.width = 10;
            img.height = 10;
            img.draggable = false;
            badge.appendChild(img);
            badge.appendChild(document.createTextNode('BOSS'));
            starEl.appendChild(badge);
          } else if (!a.isSummon) {
            const starSrc = getIconPath('ui_star');
            for (let si = 0; si < a.star; si++) {
              const img = document.createElement('img');
              img.src = starSrc;
              img.width = 11;
              img.height = 11;
              img.draggable = false;
              img.className = `ebt-unit-star-img star-${a.star}`;
              starEl.appendChild(img);
            }
          }
        }

        const showBars = (isCombat || isRoundResult) && !a.isBench;
        const statusMask = showBars
          ? a.flags & (UNIT_FLAG.STUN | UNIT_FLAG.FREEZE | UNIT_FLAG.CHILL | UNIT_FLAG.POISON | UNIT_FLAG.BURN | UNIT_FLAG.SILENCE)
          : 0;
        const statusKey = String(statusMask);
        if (a.lastStatusKey !== statusKey) {
          a.lastStatusKey = statusKey;
          const statusEl = a.overlayEl.children[1] as HTMLDivElement;
          statusEl.textContent = '';
          if (statusMask !== 0) {
            const icons: Array<{ key: IconKey; bg: string }> = [];
            if (statusMask & UNIT_FLAG.STUN) icons.push({ key: 'status_stun', bg: '#713f12' });
            if (statusMask & (UNIT_FLAG.FREEZE | UNIT_FLAG.CHILL)) icons.push({ key: 'status_slow', bg: '#0c4a6e' });
            if (statusMask & UNIT_FLAG.POISON) icons.push({ key: 'status_poison', bg: '#14532d' });
            if (statusMask & UNIT_FLAG.BURN) icons.push({ key: 'trait_fire', bg: '#c2410c' });
            if (statusMask & UNIT_FLAG.SILENCE) icons.push({ key: 'ui_close', bg: '#475569' });
            for (const stIcon of icons.slice(0, 3)) {
              const sp = document.createElement('span');
              sp.className = 'ebt-unit-status-chip';
              sp.style.background = stIcon.bg;
              const img = document.createElement('img');
              img.src = getIconPath(stIcon.key);
              img.width = 9;
              img.height = 9;
              img.draggable = false;
              if (ICON_DEFS[stIcon.key].tone === 'dark') img.style.filter = 'brightness(0) invert(1)';
              sp.appendChild(img);
              statusEl.appendChild(sp);
            }
          }
        }

        const hpWrap = a.overlayEl.children[2] as HTMLDivElement;
        const manaWrap = a.overlayEl.children[3] as HTMLDivElement;
        if (a.lastShowBars !== showBars) {
          a.lastShowBars = showBars;
          hpWrap.style.display = showBars ? 'block' : 'none';
          manaWrap.style.display = showBars && !a.isSummon ? 'block' : 'none';
        }
        if (showBars) {
          const pct = Math.round(Math.max(0, Math.min(100, (a.hp / Math.max(1, a.maxHp)) * 100)));
          const trPct = Math.round(Math.max(0, Math.min(100, (a.trailHp / Math.max(1, a.maxHp)) * 100)));
          const shPct = Math.round(Math.max(0, Math.min(100, (a.shield / Math.max(1, a.maxHp)) * 100)));
          if (a.lastHpPct !== pct) {
            a.lastHpPct = pct;
            const fill = hpWrap.children[1] as HTMLDivElement;
            fill.style.width = `${pct}%`;
            fill.style.background = a.team === 1 ? '#f43f5e' : a.ownerSide === 1 ? '#f59e0b' : '#22d3ee';
          }
          if (a.lastTrailPct !== trPct) {
            a.lastTrailPct = trPct;
            (hpWrap.children[0] as HTMLDivElement).style.width = `${trPct}%`;
          }
          if (a.lastShieldPct !== shPct) {
            a.lastShieldPct = shPct;
            (hpWrap.children[2] as HTMLDivElement).style.width = `${shPct}%`;
          }
          if (!a.isSummon) {
            const mpPct = Math.round(Math.min(100, (a.mana / Math.max(1, a.maxMana)) * 100));
            if (a.lastManaPct !== mpPct) {
              a.lastManaPct = mpPct;
              (manaWrap.children[0] as HTMLDivElement).style.width = `${mpPct}%`;
            }
          }
        }

        const itemKeySig = a.items.join(',');
        if (a.lastItemText !== itemKeySig) {
          a.lastItemText = itemKeySig;
          const itemsEl = a.overlayEl.children[4] as HTMLDivElement;
          itemsEl.textContent = '';
          for (const id of a.items) {
            const idef = ITEM_DEFS[id];
            if (!idef) continue;
            const iMeta = ICON_DEFS[idef.icon];
            const chip = document.createElement('span');
            chip.className = 'ebt-unit-item-chip';
            chip.style.borderColor = idef.color;
            chip.style.background =
              iMeta.tone === 'light'
                ? (iMeta.defaultBg ?? idef.color)
                : iMeta.tone === 'outlined'
                  ? 'rgba(255,255,255,0.92)'
                  : (iMeta.defaultBg ?? '#1e293b');
            const img = document.createElement('img');
            img.src = iMeta.path;
            img.width = 11;
            img.height = 11;
            img.draggable = false;
            chip.appendChild(img);
            itemsEl.appendChild(chip);
          }
        }
      }
    }

    this.shadowMesh.count = shadowIdx;
    this.shadowMesh.instanceMatrix.needsUpdate = true;
    this.auraMesh.count = auraIdx;
    if (auraIdx > 0) {
      this.auraMesh.instanceMatrix.needsUpdate = true;
      if (this.auraMesh.instanceColor) this.auraMesh.instanceColor.needsUpdate = true;
    }

    // Floating damage text pool
    for (let i = 0; i < this.floatingPool.length; i++) {
      const f = this.floatingPool[i];
      if (!f.active) continue;
      f.age += dt;
      if (f.age >= f.duration) {
        f.active = false;
        f.el.style.display = 'none';
        continue;
      }
      const p = f.age / f.duration;
      this.projVec.set(f.x, f.y + p * 1.15, f.z).project(this.camera);
      f.el.style.transform = `translate3d(${(this.projVec.x * 0.5 + 0.5) * cw}px, ${(-this.projVec.y * 0.5 + 0.5) * ch}px, 0) translate(-50%, -50%)`;
      f.el.style.opacity = String(1 - p * p);
    }

    // Emote bubbles above compact bottom-edge Avatars
    const wallNow = Date.now();
    for (const side of [0, 1] as Side[]) {
      const bubble = this.emoteEls[side];
      const em = st?.players[side].active ? st.players[side].lastEmote : null;
      if (em && wallNow - em.at < 3000) {
        if (this.emoteLastAt[side] !== em.at) {
          this.emoteLastAt[side] = em.at;
          (bubble.children[0] as HTMLImageElement).src = getIconPath(em.id);
        }
        this.projVec.set(side === 0 ? -8.0 : 8.0, 1.55 + Math.sin(now * 0.006) * 0.06, BENCH_Z).project(this.camera);
        bubble.style.display = 'block';
        bubble.style.transform = `translate3d(${(this.projVec.x * 0.5 + 0.5) * cw}px, ${(-this.projVec.y * 0.5 + 0.5) * ch}px, 0) translate(-50%, -100%)`;
      } else {
        bubble.style.display = 'none';
      }
    }

    this.renderer.render(this.scene, this.camera);
  };

  /** Thorough match reset: releases all actors, mixers, VFX, floating text, pings, and combat SFX with zero leak */
  public resetMatchScene(): void {
    for (const a of this.actors.values()) {
      if (a.model) {
        this.scene.remove(a.model.root);
        AssetManager.releaseBeast(a.model);
        a.model = null;
      }
      a.overlayEl.remove();
    }
    this.actors.clear();
    this.shadowMesh.count = 0;
    this.auraMesh.count = 0;
    this.vfx.resetAll();
    this.arena.resetMatchVisuals();
    for (const f of this.floatingPool) {
      f.active = false;
      f.el.style.display = 'none';
    }
    for (const el of this.emoteEls) el.style.display = 'none';
    this.shakeTime = 0;
    this.shakeAmp = 0;
    this.lastPhase = '';
    this.lastLevel = -1;
    this.lastElemHexKey = '';
    this.lastLowHp = false;
    AudioManager.stopAllSfx();
    AssetManager.trimCache(24);
  }

  public disposeMatch(): void {
    this.resetMatchScene();
  }

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost, false);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored, false);
    this.resetMatchScene();
    this.input.dispose();
    for (let s = 0; s < 2; s++) {
      const av = this.avatarModels[s];
      if (av) {
        this.scene.remove(av.root);
        AssetManager.releaseBeast(av);
        this.avatarModels[s] = null;
      }
    }
    this.vfx.dispose();
    this.arena.dispose();
    this.shadowMesh.geometry.dispose();
    (this.shadowMesh.material as THREE.Material).dispose();
    this.auraMesh.geometry.dispose();
    (this.auraMesh.material as THREE.Material).dispose();
    this.envRT.dispose();
    for (const f of this.floatingPool) f.el.remove();
    this.floatingPool.length = 0;
    for (const el of this.emoteEls) el.remove();
    AssetManager.disposeAll();
    this.scene.clear();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
