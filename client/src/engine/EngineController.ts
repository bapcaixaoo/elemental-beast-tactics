import * as THREE from 'three';
import {
  ARENA_MODIFIERS,
  AVATAR_DEFS,
  BEAST_DEFS,
  ITEM_DEFS,
  PVE_MONSTER_DEFS,
  SUMMON_DEFS,
  TILE_SIZE,
  UNIT_FLAG,
  benchToWorld,
  boardToWorld,
  getBeastModel,
  type CombatEvent,
  type CombatFrameSnapshot,
  type ItemId,
  type OwnedUnit,
  type RoomStateSnapshot,
  type Side,
  type SpellSlot,
} from '@ebt/shared';
import { AssetManager, type SpawnedModel } from './AssetManager';
import { ArenaScene } from './ArenaScene';
import { Vfx3DEngine } from './Vfx3DEngine';
import { InputController, type InputCallbacks } from './InputController';
import { useGameStore } from '../store/gameStore';
import { AudioManager } from '../audio/AudioManager';

interface ActorState {
  uid: string;
  defId: string;
  star: 1 | 2 | 3;
  side: Side;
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
  overlayEl: HTMLDivElement;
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

/** Pure Three.js 60 FPS Engine decoupled completely from React state */
export class EngineController {
  private renderer: THREE.WebGLRenderer;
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

  // Instanced blob shadows (0 real-time shadowMap cost!)
  private shadowMesh: THREE.InstancedMesh;
  private dummy = new THREE.Object3D();

  // Pooled floating damage text DOM nodes
  private floatingPool: FloatingText[] = [];
  private emoteEls: [HTMLDivElement, HTMLDivElement];
  private emoteLastAt: [number, number] = [0, 0];
  private projVec = new THREE.Vector3();

  private rafId = 0;
  private lastTime = 0;
  private shakeTime = 0;
  private shakeAmp = 0;
  private frameTimes: number[] = [];
  private dprLowered = false;
  private activeTelegraphIds = new Set<string>();
  private lastRoundPhase = '';
  private lastRoundNum = -1;
  private lastSuddenDeath = false;

  constructor(container: HTMLElement, overlayLayer: HTMLDivElement, inputCb: InputCallbacks) {
    this.container = container;
    this.overlayLayer = overlayLayer;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.5, 160);
    this.camera.position.set(0, 15.8, 14.4);
    this.camera.lookAt(0, 0, 0.6);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    // STRICTLY disable shadowMap for 60 FPS on weak iGPU
    this.renderer.shadowMap.enabled = false;
    const isLite = useGameStore.getState().graphicsQuality === 'lite';
    this.renderer.setPixelRatio(isLite ? 1.0 : Math.min(window.devicePixelRatio || 1, 1.25));
    container.appendChild(this.renderer.domElement);

    // Lightweight lighting (Hemisphere + Directional only)
    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 1.15);
    this.scene.add(hemi);
    const dir = new THREE.DirectionalLight(0xfff7ed, 1.25);
    dir.position.set(10, 22, 14);
    this.scene.add(dir);

    this.arena = new ArenaScene();
    this.scene.add(this.arena.group);

    this.vfx = new Vfx3DEngine();
    this.scene.add(this.vfx.group);
    void this.vfx.loadManifest();

    // Blob shadows pool (max 32 units + 2 avatars)
    const shGeo = new THREE.CircleGeometry(0.62, 16);
    shGeo.rotateX(-Math.PI / 2);
    const shMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.42, depthWrite: false });
    this.shadowMesh = new THREE.InstancedMesh(shGeo, shMat, 36);
    this.shadowMesh.frustumCulled = false;
    this.scene.add(this.shadowMesh);

    // Pool floating damage text DOM nodes
    for (let i = 0; i < 36; i++) {
      const el = document.createElement('div');
      el.className = 'ebt-dmg-pop';
      el.style.display = 'none';
      this.overlayLayer.appendChild(el);
      this.floatingPool.push({ el, active: false, x: 0, y: 1, z: 0, age: 0, duration: 0.9 });
    }

    // 2 pooled 3D Tactician Emote bubbles above P1/P2 pedestals
    const makeEmoteBubble = () => {
      const el = document.createElement('div');
      el.style.cssText =
        'position:absolute;left:0;top:0;display:none;padding:4px 6px;border-radius:12px;' +
        'background:rgba(15,23,42,0.92);border:2px solid #facc15;box-shadow:0 4px 12px rgba(0,0,0,0.5);pointer-events:none;';
      const img = document.createElement('img');
      img.width = 28;
      img.height = 28;
      img.style.display = 'block';
      el.appendChild(img);
      this.overlayLayer.appendChild(el);
      return el;
    };
    this.emoteEls = [makeEmoteBubble(), makeEmoteBubble()];

    this.input = new InputController(this.renderer.domElement, this.camera, {
      ...inputCb,
      onHoverUnitChange: (uid, sx, sy) => this.handleHoverUnit(uid, sx, sy),
      onHighlightBoard: (pos, rangeOrRadius, spellColor) => {
        if (spellColor) {
          this.arena.setSpellReticle(pos, rangeOrRadius ?? 1.8, spellColor);
          this.arena.setTileHighlight(null);
        } else {
          this.arena.setSpellReticle(null);
          this.arena.setTileHighlight(pos);
        }
      },
    });

    this.handleResize();
    window.addEventListener('resize', this.handleResize);
    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  public setGraphicsQuality(lite: boolean): void {
    this.renderer.setPixelRatio(lite ? 1.0 : Math.min(window.devicePixelRatio || 1, 1.25));
  }

  private handleResize = () => {
    const w = Math.max(320, this.container.clientWidth);
    const h = Math.max(240, this.container.clientHeight);
    this.camera.aspect = w / h;
    // Auto-frame camera cleanly for 1366x768, 16:9, or narrow viewports
    const zoomAdjust = w / h < 1.6 ? 1.12 : 1.0;
    this.camera.position.set(0, 15.8 * zoomAdjust, 14.4 * zoomAdjust);
    this.camera.lookAt(0, 0, 0.55);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
  };

  private handleHoverUnit(uid: string | null, sx: number, sy: number): void {
    const st = useGameStore.getState().roomState;
    if (!uid || !st) {
      useGameStore.getState().setHoveredUnit(null);
      this.arena.setRangeRing(null);
      this.arena.setSynergyLines(null, []);
      return;
    }
    const me = st.players[st.mySide];
    const unit = [...me.board, ...me.bench].find((u) => u.uid === uid);
    if (!unit) return;
    useGameStore.getState().setHoveredUnit({ unit, screenX: sx, screenY: sy });

    const def = BEAST_DEFS[unit.defId];
    const pos = unit.location === 'board' ? boardToWorld(unit.col, unit.row) : benchToWorld(st.mySide, unit.benchIndex);
    if (def) {
      this.arena.setRangeRing(pos, def.range);
      // Synergy arcs linking matching origin/element allies on board
      const links: Array<{ x: number; z: number; color: string }> = [];
      for (const ally of me.board) {
        if (ally.uid === unit.uid) continue;
        const adef = BEAST_DEFS[ally.defId];
        if (!adef) continue;
        if (adef.origin === def.origin || adef.element === def.element) {
          const ap = boardToWorld(ally.col, ally.row);
          links.push({ x: ap.x, z: ap.z, color: adef.element === def.element ? '#facc15' : '#22d3ee' });
        }
      }
      this.arena.setSynergyLines(pos, links);
    }
  }

  public syncRoomState(state: RoomStateSnapshot): void {
    const mod = ARENA_MODIFIERS[state.arenaModifier];
    this.arena.setAtmosphere(state.round, state.isSuddenDeath, mod?.skyTint);
    this.arena.setInterestCoins(0, state.players[0].interest);
    this.arena.setInterestCoins(1, state.players[1].interest);
    this.arena.setChestVisible(state.isPveRound);

    // Sudden death dramatic callout
    if (state.isSuddenDeath && !this.lastSuddenDeath) {
      this.lastSuddenDeath = true;
      useGameStore.getState().pushBanner({
        title: '🔥 VÒNG SINH TỬ!',
        subtitle: 'Bầu trời rực cháy — Tốc chiến định đoạt ngôi vương!',
        color: '#ef4444',
        kind: 'sudden_death',
      });
      this.triggerShake(0.35, 0.25);
    } else if (!state.isSuddenDeath) {
      this.lastSuddenDeath = false;
    }

    // Audio BGM switching
    if (this.lastRoundPhase !== state.phase || this.lastRoundNum !== state.round) {
      this.lastRoundPhase = state.phase;
      this.lastRoundNum = state.round;
      AudioManager.playBgmForState(state.phase, state.round, state.isSuddenDeath, state.isPveRound);

      if (state.phase === 'prep' && state.round === 1) {
        useGameStore.getState().pushBanner({
          title: `${mod.icon} ${mod.name}`,
          subtitle: mod.desc,
          color: mod.color,
          kind: 'modifier',
        });
      }
      if (state.phase === 'round_result' && state.lastRoundSummary) {
        const ws = state.lastRoundSummary.winnerSide;
        if (ws === 0 || ws === 1) {
          this.avatarHop[ws] = 1.0;
          const loser: Side = ws === 0 ? 1 : 0;
          this.vfx.spawnProjectile('px2/projectiles/holy-lance-flight', ws === 0 ? -8.3 : 8.3, -4.1, loser === 0 ? -8.3 : 8.3, -4.1, 0xfbbf24, 0.45);
          AudioManager.playSfx('sfx_gate_hit');
        }
      }
    }

    // Sync Tactician Avatars
    for (const side of [0, 1] as Side[]) {
      const avDef = AVATAR_DEFS.find((a) => a.id === state.players[side].avatarId) ?? AVATAR_DEFS[0];
      if (this.avatarUrls[side] !== avDef.model) {
        this.avatarUrls[side] = avDef.model;
        if (this.avatarModels[side]) {
          this.scene.remove(this.avatarModels[side]!.root);
          AssetManager.releaseBeast(this.avatarModels[side]);
          this.avatarModels[side] = null;
        }
        void AssetManager.spawnBeast(avDef.model, 1.75, side === 0).then((m) => {
          if (this.avatarUrls[side] !== avDef.model) {
            AssetManager.releaseBeast(m);
            return;
          }
          m.root.position.set(side === 0 ? -8.3 : 8.3, 0.45, -4.1);
          this.scene.add(m.root);
          this.avatarModels[side] = m;
        });
      }
    }

    // Outside combat, sync prep/lobby units
    if (state.phase !== 'combat') {
      this.activeTelegraphIds.clear();
      const desired = new Set<string>();
      for (const side of [0, 1] as Side[]) {
        const pl = state.players[side];
        const list: OwnedUnit[] = [...pl.board, ...pl.bench];
        for (const u of list) {
          // Hide opponent bench details minimally if preferred, keep visible for scouting!
          desired.add(u.uid);
          const pos = u.location === 'board' ? boardToWorld(u.col, u.row) : benchToWorld(side, u.benchIndex);
          this.upsertActor(u.uid, u.defId, u.star, side, pos.x, pos.z, side === 0 ? Math.PI / 2 : -Math.PI / 2, u.items, false);
        }
      }
      this.pruneActors(desired);

      // Async preload shop units so buying feels instant
      const me = state.players[state.mySide];
      const shopUrls = me.shop.map((s) => (s.defId ? getBeastModel(s.defId, 1) : '')).filter(Boolean);
      if (shopUrls.length > 0) void AssetManager.preload(shopUrls);
    }
  }

  public syncCombatFrame(frame: CombatFrameSnapshot): void {
    const store = useGameStore.getState();
    const mySide = store.roomState?.mySide ?? 0;
    store.setCombatHud(frame.t, frame.overtime, frame.spirit[mySide], frame.cooldowns[mySide], frame.damageMeter);

    // Sync unit tuples
    const aliveUids = new Set<string>();
    for (const tup of frame.units) {
      const [uid, side, defId, star, x, z, yaw, hp, maxHp, shield, mana, maxMana, animState, flags, items, isSum] = tup;
      if (hp <= 0) continue;
      aliveUids.add(uid);
      const actor = this.upsertActor(uid, defId, star, side, x, z, yaw, items, isSum === 1);
      actor.hp = hp;
      actor.maxHp = maxHp;
      if (actor.trailHp < hp) actor.trailHp = hp;
      actor.shield = shield;
      actor.mana = mana;
      actor.maxMana = maxMana;
      actor.animState = animState;
      actor.flags = flags;
    }
    this.pruneActors(aliveUids);

    // Spawn 3D telegraphs for newly added ones
    const curTg = new Set<string>();
    for (const tg of frame.telegraphs) {
      curTg.add(tg.id);
      if (!this.activeTelegraphIds.has(tg.id)) {
        this.activeTelegraphIds.add(tg.id);
        this.vfx.spawnDecal(
          tg.vfxKey,
          tg.x,
          tg.z,
          tg.radius * TILE_SIZE * 2,
          Math.max(0.3, tg.duration),
          tg.side === mySide ? 0x38bdf8 : 0xef4444,
          false
        );
      }
    }
    this.activeTelegraphIds = curTg;

    // Handle combat delta events
    for (const ev of frame.events) {
      this.handleCombatEvent(ev);
    }
  }

  public handleCombatEvent(ev: CombatEvent): void {
    switch (ev.type) {
      case 'attack': {
        if (ev.ranged && ev.projectileVfx) {
          this.vfx.spawnProjectile(ev.projectileVfx, ev.x, ev.z, ev.tx, ev.tz);
        }
        break;
      }
      case 'cast_skill': {
        this.vfx.spawnDecal(ev.vfx, ev.tx, ev.tz, 2.8, 0.65);
        this.vfx.spawnBillboard('px2/impacts/shockwave-ring', ev.x, 0.9, ev.z, 1.0, 2.2, 0.45);
        break;
      }
      case 'spell_impact': {
        this.vfx.spawnPillar(ev.vfx, ev.x, ev.z, ev.radius * 1.4, 0.85);
        this.vfx.spawnBillboard('px2/impacts/shockwave-ring', ev.x, 0.6, ev.z, 1.5, ev.radius * 2.5, 0.55);
        if (ev.spellId === 'spell_w_aegis') this.vfx.spawnShieldDome(ev.x, ev.z, ev.radius * 1.2, 0xfde047, 1.3);
        this.triggerShake(0.24, 0.2);
        AudioManager.playSfx(ev.sfx);
        break;
      }
      case 'perfect_parry': {
        this.vfx.spawnBillboard('px2/impacts/perfect-parry-flash', ev.x, 1.6, ev.z, 2.4, 3.8, 0.75, 0xfde047, 0.4);
        this.spawnFloatingText(ev.x, 2.2, ev.z, `PHẢN ĐÒN! +${ev.bonusSpirit}`, '#fde047', true);
        useGameStore.getState().pushBanner({
          title: '🛡️ PHẢN ĐÒN HOÀN HẢO!',
          subtitle: `${ev.spellCode} chặn trúng phép đối thủ (+${ev.bonusSpirit} Linh Lực)!`,
          color: '#fde047',
          kind: 'parry',
        });
        this.triggerShake(0.28, 0.22);
        AudioManager.playSfx('sfx_shield_break');
        break;
      }
      case 'damage_pop': {
        const col =
          ev.kind === 'physical'
            ? '#fb923c'
            : ev.kind === 'magic'
              ? '#38bdf8'
              : ev.kind === 'true'
                ? '#f8fafc'
                : ev.kind === 'shield'
                  ? '#fde047'
                  : '#4ade80';
        const prefix = ev.kind === 'heal' ? '+' : ev.kind === 'shield' ? '🛡 ' : '';
        const suffix = ev.counter ? ' ▲' : ev.crit ? '!' : '';
        this.spawnFloatingText(ev.x, 1.75, ev.z, `${prefix}${ev.amount}${suffix}`, col, ev.crit);
        break;
      }
      case 'death': {
        this.vfx.spawnBillboard('px2/impacts/death-poof', ev.x, 0.9, ev.z, 1.2, 2.0, 0.5);
        AudioManager.playSfx('sfx_pop', 0.45);
        break;
      }
      case 'overtime': {
        useGameStore.getState().pushBanner({
          title: '⚡ CUỒNG NỘ OVERTIME!',
          subtitle: '+100% Tốc Đánh · +100% Mana · -50% Hồi Máu',
          color: '#ef4444',
          kind: 'overtime',
        });
        this.triggerShake(0.3, 0.24);
        AudioManager.playSfx('sfx_warning');
        break;
      }
      case 'star_up': {
        this.vfx.spawnDecal('px2/impacts/shockwave-ring', ev.x, ev.z, ev.star === 3 ? 4.4 : 3.1, 0.85, 0xfacc15);
        this.vfx.spawnPillar('px2/ui/level-up', ev.x, ev.z, ev.star === 3 ? 2.5 : 1.8, 1.35, 0xfde047);
        this.vfx.spawnBillboard('px2/ui/star-burst-pickup', ev.x, 1.65, ev.z, 1.9, 3.4, 0.85, 0xfbbf24);
        // Converging energy beams into the merged unit
        this.vfx.spawnProjectile('px2/projectiles/holy-lance-flight', ev.x - 1.6, ev.z - 1.2, ev.x, ev.z, 0xfde047, 0.26);
        this.vfx.spawnProjectile('px2/projectiles/holy-lance-flight', ev.x + 1.6, ev.z + 1.2, ev.x, ev.z, 0x38bdf8, 0.26);
        AudioManager.playSfx(ev.star === 3 ? 'sfx_upgrade_3' : 'sfx_upgrade_2');
        this.triggerShake(ev.star === 3 ? 0.36 : 0.18, ev.star === 3 ? 0.28 : 0.14);
        break;
      }
      case 'evolve': {
        useGameStore.getState().pushBanner({
          title: `🌟 TIẾN HÓA ${'★'.repeat(ev.star)}!`,
          subtitle: `${ev.name} đã biến đổi sang hình thái mới!`,
          color: ev.star === 3 ? '#f59e0b' : '#38bdf8',
          kind: 'evolve',
        });
        break;
      }
      case 'loot_drop': {
        this.vfx.spawnPillar('px2/ui/loot-beam', ev.x, ev.z, 1.6, 1.6, 0xfbbf24);
        AudioManager.playSfx('sfx_gold');
        break;
      }
    }
  }

  private upsertActor(
    uid: string,
    defId: string,
    star: 1 | 2 | 3,
    side: Side,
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
        uid,
        defId,
        star,
        side,
        modelUrl,
        model: null,
        loading: false,
        x,
        z,
        tx: x,
        tz: z,
        yaw,
        tyaw: yaw,
        hp: 100,
        maxHp: 100,
        trailHp: 100,
        shield: 0,
        mana: 0,
        maxMana: 100,
        animState: 0,
        flags: 0,
        items,
        isSummon,
        phaseOffset: Math.random() * Math.PI * 2,
        overlayEl,
      };
      this.actors.set(uid, actor);
      this.loadActorModel(actor);
    } else {
      actor.tx = x;
      actor.tz = z;
      actor.tyaw = yaw;
      actor.items = items;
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
    const starBoost = actor.star === 1 ? 1.0 : actor.star === 2 ? 1.15 : 1.32;
    const targetH = 1.25 * baseScale * starBoost;
    const url = actor.modelUrl;

    void AssetManager.spawnBeast(url, targetH, actor.side === 0)
      .then((model) => {
        if (!this.actors.has(actor.uid) || actor.modelUrl !== url) {
          AssetManager.releaseBeast(model);
          return;
        }
        model.root.position.set(actor.x, 0, actor.z);
        this.scene.add(model.root);
        actor.model = model;
        actor.loading = false;
      })
      .catch(() => {
        actor.loading = false;
      });
  }

  private pruneActors(keep: Set<string>): void {
    for (const [uid, actor] of this.actors.entries()) {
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
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.age = 0;
    slot.duration = big ? 1.15 : 0.85;
    slot.el.textContent = text;
    slot.el.style.color = color;
    slot.el.style.fontSize = big ? '18px' : '13px';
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

    // Auto-lower DPR to 1.0 if frame time consistently > 22ms
    if (!this.dprLowered && rawDt > 0) {
      this.frameTimes.push(rawDt * 1000);
      if (this.frameTimes.length >= 60) {
        const avg = this.frameTimes.reduce((s, v) => s + v, 0) / this.frameTimes.length;
        if (avg > 22) {
          this.renderer.setPixelRatio(1.0);
          this.dprLowered = true;
        }
        this.frameTimes.length = 0;
      }
    }

    const st = useGameStore.getState().roomState;
    const spirit: [number, number] = st ? [st.players[0].spirit, st.players[1].spirit] : [30, 30];
    this.arena.update(dt, spirit);
    this.vfx.update(dt);

    // Camera micro-shake
    const baseZ = this.camera.aspect < 1.6 ? 16.1 : 14.4;
    const baseY = this.camera.aspect < 1.6 ? 17.7 : 15.8;
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      this.camera.position.set(
        (Math.random() - 0.5) * this.shakeAmp,
        baseY + (Math.random() - 0.5) * this.shakeAmp,
        baseZ
      );
    } else {
      this.camera.position.set(0, baseY, baseZ);
    }

    // Update avatars hop & mixer
    for (const side of [0, 1] as Side[]) {
      const av = this.avatarModels[side];
      if (!av) continue;
      if (av.mixer) av.mixer.update(dt);
      const hop = this.avatarHop[side] > 0 ? Math.sin(this.avatarHop[side] * Math.PI) * 0.6 : 0;
      if (this.avatarHop[side] > 0) this.avatarHop[side] = Math.max(0, this.avatarHop[side] - dt * 1.4);
      av.root.position.y = 0.45 + hop + Math.sin(now * 0.002 + side) * 0.05;
    }

    // Update actors & instanced blob shadows
    const cw = this.container.clientWidth;
    const ch = this.container.clientHeight;
    let shadowIdx = 0;
    const isCombat = st?.phase === 'combat';

    for (const a of this.actors.values()) {
      a.x += (a.tx - a.x) * Math.min(1, dt * 14);
      a.z += (a.tz - a.z) * Math.min(1, dt * 14);
      if (a.trailHp > a.hp) a.trailHp = Math.max(a.hp, a.trailHp - a.maxHp * 0.55 * dt);

      if (a.model) {
        if (a.model.mixer) a.model.mixer.update(dt);
        // Procedural lively bob/lunge fallback so even static GLBs look alive
        const bob =
          a.animState === 1
            ? Math.abs(Math.sin(now * 0.012 + a.phaseOffset)) * 0.2
            : a.animState === 2
              ? Math.sin(now * 0.025) * 0.12
              : Math.sin(now * 0.003 + a.phaseOffset) * 0.04;
        a.model.root.position.set(a.x, bob, a.z);
        const polyScale = (a.flags & UNIT_FLAG.POLYMORPH) !== 0 ? 0.6 : 1.0;
        a.model.root.scale.setScalar(polyScale);
      }

      if (shadowIdx < 36) {
        const sc = a.star === 3 ? 1.35 : a.star === 2 ? 1.15 : 1.0;
        this.dummy.position.set(a.x, 0.015, a.z);
        this.dummy.scale.setScalar(sc);
        this.dummy.updateMatrix();
        this.shadowMesh.setMatrixAt(shadowIdx++, this.dummy.matrix);
      }

      // Project overhead HP/Star/Mana bar directly in DOM (outside React!)
      this.projVec.set(a.x, 2.0 + (a.star - 1) * 0.25, a.z).project(this.camera);
      if (this.projVec.z >= 1) {
        a.overlayEl.style.display = 'none';
      } else {
        const sx = (this.projVec.x * 0.5 + 0.5) * cw;
        const sy = (-this.projVec.y * 0.5 + 0.5) * ch;
        a.overlayEl.style.display = 'flex';
        a.overlayEl.style.transform = `translate3d(${sx}px, ${sy}px, 0) translate(-50%, -100%)`;

        const starEl = a.overlayEl.children[0] as HTMLDivElement;
        starEl.textContent = a.isSummon ? '' : '★'.repeat(a.star);
        starEl.style.color = a.star === 3 ? '#facc15' : a.star === 2 ? '#7dd3fc' : '#cbd5e1';

        const hpWrap = a.overlayEl.children[1] as HTMLDivElement;
        hpWrap.style.display = isCombat ? 'block' : 'none';
        if (isCombat) {
          const pct = Math.max(0, Math.min(100, (a.hp / Math.max(1, a.maxHp)) * 100));
          const trPct = Math.max(0, Math.min(100, (a.trailHp / Math.max(1, a.maxHp)) * 100));
          const shPct = Math.max(0, Math.min(100, (a.shield / Math.max(1, a.maxHp)) * 100));
          const fill = hpWrap.children[1] as HTMLDivElement;
          fill.style.width = `${pct}%`;
          fill.style.background = a.side === 0 ? '#22d3ee' : '#f97316';
          (hpWrap.children[0] as HTMLDivElement).style.width = `${trPct}%`;
          (hpWrap.children[2] as HTMLDivElement).style.width = `${shPct}%`;
        }

        const manaWrap = a.overlayEl.children[2] as HTMLDivElement;
        manaWrap.style.display = isCombat && !a.isSummon ? 'block' : 'none';
        if (isCombat && !a.isSummon) {
          (manaWrap.children[0] as HTMLDivElement).style.width = `${Math.min(100, (a.mana / Math.max(1, a.maxMana)) * 100)}%`;
        }

        const itemsEl = a.overlayEl.children[3] as HTMLDivElement;
        const itemText = a.items.map((id) => ITEM_DEFS[id]?.icon ?? '').join('');
        if (itemsEl.textContent !== itemText) itemsEl.textContent = itemText;
      }
    }
    this.shadowMesh.count = shadowIdx;
    this.shadowMesh.instanceMatrix.needsUpdate = true;

    // Update floating damage text pool
    for (const f of this.floatingPool) {
      if (!f.active) continue;
      f.age += dt;
      if (f.age >= f.duration) {
        f.active = false;
        f.el.style.display = 'none';
        continue;
      }
      const p = f.age / f.duration;
      this.projVec.set(f.x, f.y + p * 1.4, f.z).project(this.camera);
      const sx = (this.projVec.x * 0.5 + 0.5) * cw;
      const sy = (-this.projVec.y * 0.5 + 0.5) * ch;
      f.el.style.transform = `translate3d(${sx}px, ${sy}px, 0) translate(-50%, -50%)`;
      f.el.style.opacity = String(1 - Math.pow(p, 2));
    }

    // Update 3D Tactician Emote bubbles
    const wallNow = Date.now();
    for (const side of [0, 1] as Side[]) {
      const bubble = this.emoteEls[side];
      const em = st?.players[side].lastEmote;
      if (em && wallNow - em.at < 3200) {
        if (this.emoteLastAt[side] !== em.at) {
          this.emoteLastAt[side] = em.at;
          const img = bubble.children[0] as HTMLImageElement;
          img.src = `/assets/emotes/${em.id}`;
        }
        const bx = side === 0 ? -8.3 : 8.3;
        this.projVec.set(bx, 2.85 + Math.sin(now * 0.006) * 0.08, -4.1).project(this.camera);
        const sx = (this.projVec.x * 0.5 + 0.5) * cw;
        const sy = (-this.projVec.y * 0.5 + 0.5) * ch;
        bubble.style.display = 'block';
        bubble.style.transform = `translate3d(${sx}px, ${sy}px, 0) translate(-50%, -100%)`;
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

export type { SpellSlot };
