import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  ARENA_MODIFIERS,
  AVATAR_DEFS,
  BEAST_DEFS,
  BEAST_SCALE_GLOBAL,
  HEX_RADIUS,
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
  hexToWorld,
  shortestAngleDelta,
  type CombatEvent,
  type CombatFrameSnapshot,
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
  private baseCamY = 17.8;
  private baseCamZ = 15.6;

  // Automatic adaptive quality rolling frame-time monitor
  private frameSumMs = 0;
  private frameCount = 0;
  private lowQualityActive = false;

  private lastPhase = '';
  private lastLevel = -1;
  private lastMode = '';
  private lastElemHexKey = '';
  private lastLowHp = false;
  private auraAngle = 0;

  constructor(container: HTMLElement, overlayLayer: HTMLDivElement, inputCb: Omit<InputCallbacks, 'onHoverUnitChange' | 'onHighlightHex' | 'onShowValidDrops'>) {
    this.container = container;
    this.overlayLayer = overlayLayer;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#8cd3fa');
    this.camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.5, 180);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.32;
    this.renderer.shadowMap.enabled = false;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
    container.appendChild(this.renderer.domElement);

    // Lightweight PMREM RoomEnvironment so PBR GLBs reflect bright ambient light (never black!)
    const pmremGen = new THREE.PMREMGenerator(this.renderer);
    this.envRT = pmremGen.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    pmremGen.dispose();

    // Bright 3-point sunlit fantasy light rig
    const hemi = new THREE.HemisphereLight(0xe6f6ff, 0xebdec4, 1.55);
    const keyLight = new THREE.DirectionalLight(0xfff7e6, 1.75);
    keyLight.position.set(8, 22, 18);
    const fillLight = new THREE.DirectionalLight(0xd4ecff, 0.72);
    fillLight.position.set(-12, 14, -14);
    this.scene.add(hemi, keyLight, fillLight);

    this.arena = new ArenaScene();
    this.scene.add(this.arena.group);

    this.vfx = new Vfx3DEngine();
    this.scene.add(this.vfx.group);
    void this.vfx.loadManifest();

    // Instanced Blob Shadows (0.7x scaled)
    const shGeo = new THREE.CircleGeometry(0.46, 14);
    shGeo.rotateX(-Math.PI / 2);
    this.shadowMesh = new THREE.InstancedMesh(
      shGeo,
      new THREE.MeshBasicMaterial({ color: 0x1e293b, transparent: true, opacity: 0.3, depthWrite: false }),
      48
    );
    this.shadowMesh.frustumCulled = false;
    this.scene.add(this.shadowMesh);

    // Instanced Star Auras (2★ & 3★ pointy-top glowing rings!)
    const auraGeo = new THREE.RingGeometry(HEX_RADIUS * 0.48, HEX_RADIUS * 0.62, 6);
    auraGeo.rotateZ(Math.PI / 6);
    auraGeo.rotateX(-Math.PI / 2);
    this.auraMesh = new THREE.InstancedMesh(
      auraGeo,
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }),
      40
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
    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  private handleResize = () => {
    const w = Math.max(320, this.container.clientWidth);
    const h = Math.max(240, this.container.clientHeight);
    this.camera.aspect = w / h;
    // Fixed bottom-to-top camera auto-fit for 8x8 Hex Grid + 12-slot Bench on 1366x768, 16:9, Fullscreen
    const zoom = w / h < 1.55 ? 1.16 : w / h < 1.72 ? 1.06 : 1.0;
    this.baseCamY = 17.6 * zoom;
    this.baseCamZ = 15.8 * zoom;
    this.camera.position.set(0, this.baseCamY, this.baseCamZ);
    this.camera.lookAt(0, 0, 1.05);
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
    const mod = ARENA_MODIFIERS[state.arenaModifier];
    const isLowHp = state.teamHp <= LOW_HP_WARNING;
    const elemKey = state.elementalHexes.map((h) => `${h.col},${h.row},${h.kind}`).join('|');

    if (this.lastPhase !== state.phase || this.lastMode !== state.mode || this.lastElemHexKey !== elemKey) {
      this.arena.refreshHexColors(state.mode, state.phase, state.elementalHexes);
      this.lastElemHexKey = elemKey;
      this.lastMode = state.mode;
    }

    this.arena.setAtmosphere(state.level, state.isBossLevel, isLowHp, mod?.skyTint);
    this.arena.setBossChestVisible(state.isBossLevel);

    if (isLowHp && !this.lastLowHp) {
      this.lastLowHp = true;
      this.pushBanner('BÁO ĐỘNG ĐỎ!', 'HP đội dưới 25 — Cố thủ sống sót!', '#ef4444', 'emote_heartBroken');
      this.triggerShake(0.28, 0.2);
    } else if (!isLowHp) {
      this.lastLowHp = false;
    }

    if (this.lastPhase !== state.phase || this.lastLevel !== state.level) {
      this.lastPhase = state.phase;
      this.lastLevel = state.level;
      AudioManager.playBgmForState(state.phase, state.level, state.isBossLevel, isLowHp);

      if (state.phase === 'prep' && state.level === 1) {
        this.pushBanner(mod.name, mod.desc, mod.color, mod.emote);
      } else if (state.phase === 'prep' && state.isBossLevel && state.bossTitle) {
        this.pushBanner(state.bossTitle, 'Hạ gục Boss để hồi +3 HP & mở Rương Kho Báu!', '#f43f5e', 'emote_alert');
        AudioManager.playSfx('sfx_warning');
      } else if (state.phase === 'round_result' && state.lastRoundSummary?.winnerSide === 0) {
        this.avatarHop[0] = 1.0;
        if (state.mode === 'coop') this.avatarHop[1] = 1.0;
        AudioManager.playSfx('sfx_win', 0.5);
      }
    }

    // Sync compact Tactician Avatars at bottom-left / bottom-right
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
          m.root.position.set(side === 0 ? -7.35 : 7.35, 0.22, 6.95);
          m.root.rotation.y = PREP_YAW_ALLY; // look UP toward the battlefield!
          this.scene.add(m.root);
          this.avatarModels[side] = m;
        });
      }
    }

    // FIX BUG 2: ALWAYS upsert & display local player's 12-slot 3D Bench in ALL phases including COMBAT!
    const me = state.players[state.mySide];
    const desiredBench = new Set<string>();
    for (const bu of me.bench) {
      desiredBench.add(bu.uid);
      const bp = benchToWorld(bu.benchIndex);
      this.upsertActor(bu.uid, bu.defId, bu.star, 0, state.mySide, true, false, bp.x, bp.z, PREP_YAW_ALLY, bu.items, false);
    }
    this.pruneActors(desiredBench, true);

    // Outside combat, also sync ally board + upper-half enemy preview wave facing EACH OTHER!
    if (state.phase !== 'combat') {
      const desiredBoard = new Set<string>();
      for (const side of [0, 1] as Side[]) {
        if (!state.players[side].active) continue;
        for (const u of state.players[side].board) {
          desiredBoard.add(u.uid);
          const wp = hexToWorld(u.col, u.row);
          this.upsertActor(u.uid, u.defId, u.star, 0, side, false, false, wp.x, wp.z, PREP_YAW_ALLY, u.items, false);
        }
      }
      for (const eu of state.nextEnemyWave) {
        desiredBoard.add(eu.uid);
        const wp = hexToWorld(eu.col, eu.row);
        this.upsertActor(eu.uid, eu.defId, eu.star, 1, 2, false, eu.isBoss, wp.x, wp.z, PREP_YAW_ENEMY, eu.items, false);
      }
      this.pruneActors(desiredBoard, false);
    }
  }

  public syncCombatFrame(frame: CombatFrameSnapshot): void {
    useGameStore.getState().setCombatHud(frame.t, frame.overtime, frame.damageMeter);

    // ONLY update & prune board actors (isBench === false). Bench units remain 100% visible!
    const aliveBoard = new Set<string>();
    for (let i = 0; i < frame.units.length; i++) {
      const tup = frame.units[i];
      const [uid, team, ownerSide, defId, star, _col, _row, x, z, yaw, hp, maxHp, shield, mana, maxMana, animState, flags, items, isSum, isBoss] = tup;
      if (hp <= 0) continue;
      aliveBoard.add(uid);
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
    this.pruneActors(aliveBoard, false);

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
          // Melee lunge juice!
          const a = this.actors.get(ev.fromUid);
          if (a) {
            const dx = ev.tx - ev.x;
            const dz = ev.tz - ev.z;
            const d = Math.hypot(dx, dz) || 1;
            a.lungeTimer = 0.14;
            a.lungeDx = (dx / d) * 0.24;
            a.lungeDz = (dz / d) * 0.24;
          }
          this.vfx.spawnBillboard('px2/melee/dual-claw-rend', (ev.x + ev.tx) * 0.5, 0.65, (ev.z + ev.tz) * 0.5, 0.65, 1.15, 0.22);
        }
        break;
      }
      case 'cast_skill': {
        this.vfx.spawnDecal(ev.vfx, ev.tx, ev.tz, ev.star === 3 ? 3.2 : 2.2, 0.65);
        this.vfx.spawnBillboard('px2/impacts/shockwave-ring', ev.x, 0.7, ev.z, 0.9, ev.star === 3 ? 2.6 : 1.8, 0.42);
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
        this.pushBanner('CUỒNG NỘ!', '+100% Tốc Đánh · -50% Hồi Máu', '#ef4444', 'emote_exclamations');
        AudioManager.playSfx('sfx_warning');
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
          this.pushBanner(`ĐỘT PHÁ 3★!`, `${bName} đạt sức mạnh tối thượng!`, '#facc15', 'emote_stars');
        }
        break;
      }
      case 'evolve': {
        if (ev.star === 2) {
          this.pushBanner(`TIẾN HÓA 2★`, `${ev.name} đã biến hình!`, '#38bdf8', 'emote_star');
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
        this.pushBanner(`HỖ TRỢ ĐỒNG ĐỘI`, `P${ev.fromSide + 1} gửi +${ev.amount}G cho P${ev.toSide + 1}!`, '#facc15', 'emote_cash');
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

  private pushBanner(title: string, subtitle: string, color: string, emote: string): void {
    useGameStore.getState().pushBanner({ title, subtitle, color, emote });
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
        lastStarText: '', lastItemText: '',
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
    if (document.hidden) {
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
        const s = Math.sin((a.lungeTimer / 0.14) * Math.PI);
        lx = a.lungeDx * s;
        lz = a.lungeDz * s;
      }

      if (a.model) {
        if (a.model.mixer) a.model.mixer.update(dt);
        const bob =
          a.animState === 1
            ? Math.abs(Math.sin(now * 0.013 + a.phaseOffset)) * 0.14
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
              a.model.materials[m].emissiveIntensity = 0.6;
            }
          } else {
            for (let m = 0; m < a.model.materials.length; m++) {
              a.model.materials[m].emissive.setHex(a.model.baseEmissive[m]);
              a.model.materials[m].emissiveIntensity = 1.0;
            }
          }
        }
      }

      // Instanced blob shadow
      if (shadowIdx < 48) {
        const sc = (a.isBoss ? 1.4 : STAR_SCALE_MULT[a.star]) * (a.isBench ? 0.85 : 1.0);
        this.dummy.position.set(a.x, 0.015, a.z);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.setScalar(sc);
        this.dummy.updateMatrix();
        this.shadowMesh.setMatrixAt(shadowIdx++, this.dummy.matrix);
      }

      // Instanced Aura: radiant crimson-gold for sole 2-Slot King (dino_trex), silver/cyan for 2★, golden for 3★
      const isApexKing = a.defId === 'dino_trex' && !a.isSummon;
      if ((a.star >= 2 || isApexKing) && !a.isSummon && auraIdx < 40) {
        const isThree = a.star === 3;
        this.dummy.position.set(a.x, 0.032, a.z);
        this.dummy.rotation.set(0, isThree || isApexKing ? this.auraAngle : 0, 0);
        const pulse = isThree || isApexKing ? 1.08 + Math.sin(now * 0.006 + a.phaseOffset) * 0.1 : 0.9;
        this.dummy.scale.setScalar(pulse * (a.isBoss ? 1.35 : isApexKing ? 1.24 : 1.0));
        this.dummy.updateMatrix();
        this.auraMesh.setMatrixAt(auraIdx, this.dummy.matrix);
        this.tmpColor.setHex(isThree ? 0xfacc15 : isApexKing ? 0xff6b2b : 0x0284c7);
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

        const starStr = a.isSummon ? '' : a.isBoss ? 'BOSS' : '★'.repeat(a.star);
        if (a.lastStarText !== starStr) {
          a.lastStarText = starStr;
          const starEl = a.overlayEl.children[0] as HTMLDivElement;
          starEl.textContent = starStr;
          starEl.style.color = a.isBoss ? '#fb7185' : a.star === 3 ? '#facc15' : a.star === 2 ? '#7dd3fc' : '#cbd5e1';
          starEl.style.fontWeight = a.isBoss || a.star === 3 ? '900' : '700';
        }

        const showBars = isCombat && !a.isBench;
        const hpWrap = a.overlayEl.children[1] as HTMLDivElement;
        const manaWrap = a.overlayEl.children[2] as HTMLDivElement;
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

        const itemStr = a.items.map((id) => ITEM_DEFS[id]?.icon ?? '').join('');
        if (a.lastItemText !== itemStr) {
          a.lastItemText = itemStr;
          (a.overlayEl.children[3] as HTMLDivElement).textContent = itemStr;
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
          (bubble.children[0] as HTMLImageElement).src = `/assets/ui/emotes/${em.id}`;
        }
        this.projVec.set(side === 0 ? -7.35 : 7.35, 1.55 + Math.sin(now * 0.006) * 0.06, 6.95).project(this.camera);
        bubble.style.display = 'block';
        bubble.style.transform = `translate3d(${(this.projVec.x * 0.5 + 0.5) * cw}px, ${(-this.projVec.y * 0.5 + 0.5) * ch}px, 0) translate(-50%, -100%)`;
      } else {
        bubble.style.display = 'none';
      }
    }

    this.renderer.render(this.scene, this.camera);
  };

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    this.input.dispose();
    this.envRT.dispose();
    for (const a of this.actors.values()) {
      if (a.model) AssetManager.releaseBeast(a.model);
      a.overlayEl.remove();
    }
    this.actors.clear();
    for (const av of this.avatarModels) AssetManager.releaseBeast(av);
    for (const f of this.floatingPool) f.el.remove();
    for (const el of this.emoteEls) el.remove();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
