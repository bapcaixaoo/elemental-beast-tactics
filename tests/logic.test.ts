import { describe, expect, it } from 'vitest';
import {
  ALL_ARENA_MODIFIER_IDS,
  ALL_ELEMENTS,
  ALL_ORIGINS,
  AUGMENT_DEFS,
  BEAST_DEFS,
  BEAST_LIST,
  BENCH_SIZE,
  BOSS_WIN_HEAL_HP,
  COMBINED_ITEM_IDS,
  HEX_COLS,
  HEX_ROWS,
  ITEM_DEFS,
  POOL_COUNTS,
  PREP_YAW_ALLY,
  PREP_YAW_ENEMY,
  SHOP_ODDS,
  SIGIL_IDS,
  START_HP,
  CombatSimulator,
  GameSession,
  SeededRng,
  axialToOffset,
  calcCoopLossDamage,
  combineItems,
  combineSigils,
  computeDamage,
  computeFacingYaw,
  countBoardTraits,
  forwardDotTarget,
  generateEnemyWave,
  getElementCounterMultiplier,
  getHexNeighbors,
  hexDistance,
  hexToWorld,
  isAllyPrepHex,
  isEnemyPrepHex,
  offsetToAxial,
  worldToHex,
  type OwnedUnit,
} from '@ebt/shared';
import { RoomManager } from '../server/src/RoomManager.js';
import { createHealthPayload } from '../server/src/index.js';
import { ArenaScene } from '../client/src/engine/ArenaScene.js';
import { Vfx3DEngine } from '../client/src/engine/Vfx3DEngine.js';
import { useGameStore } from '../client/src/store/gameStore.js';
import { selectShopBarSlice } from '../client/src/ui/BottomDock.js';

describe('8x8 Pointy-Top Hex Grid Math (hexMath.ts)', () => {
  it('round-trips worldToHex(hexToWorld(col, row)) accurately on ALL 64 cells', () => {
    for (let row = 0; row < HEX_ROWS; row++) {
      for (let col = 0; col < HEX_COLS; col++) {
        const ax = offsetToAxial(col, row);
        const back = axialToOffset(ax.q, ax.r);
        expect(back).toEqual({ col, row });

        const wp = hexToWorld(col, row);
        const recovered = worldToHex(wp.x, wp.z);
        expect(recovered, `Failed round-trip at (${col},${row})`).toEqual({ col, row });
      }
    }
  });

  it('gives exactly 6 valid neighbors for every interior hex and symmetric hexDistance', () => {
    for (let row = 1; row <= 6; row++) {
      for (let col = 1; col <= 6; col++) {
        const nbs = getHexNeighbors(col, row);
        expect(nbs.length).toBe(6);
        for (const nb of nbs) {
          expect(hexDistance({ col, row }, nb)).toBe(1);
          expect(hexDistance(nb, { col, row })).toBe(1);
        }
      }
    }
    const pairs: Array<[{ col: number; row: number }, { col: number; row: number }]> = [
      [{ col: 0, row: 0 }, { col: 7, row: 7 }],
      [{ col: 2, row: 5 }, { col: 6, row: 1 }],
      [{ col: 1, row: 4 }, { col: 5, row: 6 }],
    ];
    for (const [a, b] of pairs) {
      expect(hexDistance(a, b)).toBe(hexDistance(b, a));
      expect(hexDistance(a, b)).toBeGreaterThan(0);
    }
  });

  it('enforces horizontal 8x8 layout: upper Enemy (row 0..3), lower Ally (row 4..7) split Left P1 / Right P2 in Co-op', () => {
    expect(isEnemyPrepHex(3, 0)).toBe(true);
    expect(isEnemyPrepHex(4, 3)).toBe(true);
    expect(isEnemyPrepHex(4, 4)).toBe(false);

    expect(isAllyPrepHex(0, 4, 0, 'coop')).toBe(true);
    expect(isAllyPrepHex(3, 7, 0, 'coop')).toBe(true);
    expect(isAllyPrepHex(4, 5, 0, 'coop')).toBe(false);
    expect(isAllyPrepHex(4, 5, 1, 'coop')).toBe(true);
    expect(isAllyPrepHex(7, 7, 1, 'coop')).toBe(true);
    expect(isAllyPrepHex(2, 5, 1, 'coop')).toBe(false);

    expect(isAllyPrepHex(0, 4, 0, 'solo')).toBe(true);
    expect(isAllyPrepHex(7, 7, 0, 'solo')).toBe(true);
    expect(isAllyPrepHex(3, 3, 0, 'solo')).toBe(false);
  });
});

describe('Strict 1-Unit-Per-Hex & Anti-Back-to-Back Facing', () => {
  it('guarantees zero overlapping hexes across 100% of combat ticks (including summons & assassins)', () => {
    const rng = new SeededRng(4242);
    const wave = generateEnemyWave(15, 2, rng);

    const p1Units: OwnedUnit[] = [
      { uid: 'a1', defId: 'dino_trex', star: 2, location: 'board', col: 1, row: 4, benchIndex: -1, items: [] },
      { uid: 'a2', defId: 'jungle_wolf', star: 2, location: 'board', col: 2, row: 4, benchIndex: -1, items: [] },
      { uid: 'a3', defId: 'plains_goat', star: 2, location: 'board', col: 3, row: 4, benchIndex: -1, items: [] },
      { uid: 'a4', defId: 'ocean_stonefish', star: 2, location: 'board', col: 1, row: 6, benchIndex: -1, items: [] },
    ];
    const p2Units: OwnedUnit[] = [
      { uid: 'b1', defId: 'toon_trex', star: 2, location: 'board', col: 4, row: 4, benchIndex: -1, items: [] },
      { uid: 'b2', defId: 'jungle_tiger', star: 2, location: 'board', col: 5, row: 4, benchIndex: -1, items: [] },
      { uid: 'b3', defId: 'sky_phoenix', star: 2, location: 'board', col: 6, row: 6, benchIndex: -1, items: [] },
      { uid: 'b4', defId: 'bfly_swallow', star: 2, location: 'board', col: 7, row: 7, benchIndex: -1, items: [] },
    ];

    const sim = new CombatSimulator(
      [
        { side: 0, units: p1Units, augments: [], emblemTrait: 'ocean', pactBonusRounds: 0 },
        { side: 1, units: p2Units, augments: [], emblemTrait: 'cartoon', pactBonusRounds: 0 },
      ],
      wave,
      { seed: 777 }
    );

    expect(sim.verifySingleUnitPerHex()).toBe(true);
    let crossedMidline = false;
    let guard = 0;

    while (!sim.finished && guard++ < 450) {
      sim.step(0.1);
      expect(sim.verifySingleUnitPerHex(), `Overlap detected at tick ${guard}`).toBe(true);

      const snap = sim.getSnapshot();
      const occupied = new Set<string>();
      for (const u of snap.units) {
        if (u[10] <= 0) continue;
        const key = `${u[5]},${u[6]}`;
        expect(occupied.has(key), `Duplicate tuple hex ${key} at tick ${guard}`).toBe(false);
        occupied.add(key);
        if (u[1] === 0 && u[6] <= 3) crossedMidline = true;
      }
    }
    expect(sim.finished).toBe(true);
    expect(crossedMidline).toBe(true);
  });

  it('faces straight toward opposing team in Prep & toward target in Combat (dot > 0.99)', () => {
    expect(forwardDotTarget(PREP_YAW_ALLY, 0, 4, 0, -4)).toBeGreaterThan(0.99);
    expect(forwardDotTarget(PREP_YAW_ENEMY, 0, -4, 0, 4)).toBeGreaterThan(0.99);

    const pairs = [
      [0, 5, 3, -2],
      [-4, 2, 5, -3],
      [4, -3, -4, 4],
      [2, 1, 2, 6],
    ];
    for (const [fx, fz, tx, tz] of pairs) {
      const yaw = computeFacingYaw(fx, fz, tx, tz);
      expect(forwardDotTarget(yaw, fx, fz, tx, tz)).toBeGreaterThan(0.99);
    }

    const rng = new SeededRng(51);
    const sim = new CombatSimulator(
      [{ side: 0, units: [{ uid: 'f1', defId: 'dino_raptor', star: 2, location: 'board', col: 3, row: 4, benchIndex: -1, items: [] }], augments: [], emblemTrait: null, pactBonusRounds: 0 }],
      { level: 1, playerCount: 1, isBoss: false, title: 'Test', themeTraits: ['dino'], hpMult: 1, adMult: 1, units: [{ uid: 'e1', defId: 'plains_goat', star: 1, col: 3, row: 3, isBoss: false, hpMult: 1, adMult: 1, items: [] }] },
      { seed: rng.int(1, 999) }
    );
    let checkedAttack = false;
    for (let i = 0; i < 60 && !sim.finished; i++) {
      sim.step(0.1);
      const snap = sim.getSnapshot();
      for (const ev of snap.events) {
        if (ev.type === 'attack') {
          const attacker = snap.units.find((u) => u[0] === ev.fromUid);
          if (attacker) {
            const dot = forwardDotTarget(attacker[9], ev.x, ev.z, ev.tx, ev.tz);
            expect(dot).toBeGreaterThan(0.99);
            checkedAttack = true;
          }
        }
      }
    }
    expect(checkedAttack).toBe(true);
  });
});

describe('Combat-Phase Shop & 12-Slot Bench Operations (Fix Bug 2)', () => {
  it('allows buy, roll, buy_xp, bench sell, bench swap & bench merge during combat, while locking board units', () => {
    const s = new GameSession('COMB01', 'coop', 101);
    s.startMatch('mod_balanced');
    s.enterPrepPhase();
    s.players[0].gold = 60;
    s.players[1].gold = 60;

    // Fill player 0's board to maxBoardSlots (3) so the 2 dino_raptors stay on the bench during combat!
    s.players[0].units = [
      { uid: 'b_fill_1', defId: 'ocean_stonefish', star: 1, location: 'board', col: 1, row: 5, benchIndex: -1, items: [] },
      { uid: 'b_fill_2', defId: 'ocean_turtle', star: 1, location: 'board', col: 2, row: 5, benchIndex: -1, items: [] },
      { uid: 'b_fill_3', defId: 'plains_skunk', star: 1, location: 'board', col: 3, row: 5, benchIndex: -1, items: [] },
    ];
    const boardUid = 'b_fill_1';
    s.grantUnitToBench(0, 'dino_raptor');
    s.grantUnitToBench(0, 'dino_raptor');
    expect(s.getBenchUnits(0).length).toBe(2);

    s.players[0].shop[0] = { defId: 'dino_raptor', bought: false };
    s.startCombat();
    expect(s.phase).toBe('combat');

    expect(s.buyShopSlot(0, 0).ok).toBe(true);
    const benchAfterMerge = s.getBenchUnits(0);
    expect(benchAfterMerge.length).toBe(1);
    expect(benchAfterMerge[0].star).toBe(2);

    expect(s.rollShop(0)).toBe(true);
    expect(s.buyXp(0)).toBe(true);

    const mergedUid = benchAfterMerge[0].uid;
    expect(s.moveUnit(0, mergedUid, 'bench', undefined, undefined, 11).ok).toBe(true);
    expect(s.getBenchUnits(0)[0].benchIndex).toBe(11);
    expect(BENCH_SIZE).toBe(12);

    expect(s.moveUnit(0, boardUid, 'bench', undefined, undefined, 0).ok).toBe(false);
    expect(s.moveUnit(0, mergedUid, 'board', 1, 5).ok).toBe(false);
    expect(s.sellUnit(0, boardUid).ok).toBe(false);

    const goldBeforeSell = s.players[0].gold;
    const sellRes = s.sellUnit(0, mergedUid);
    expect(sellRes.ok).toBe(true);
    expect(s.players[0].gold).toBe(goldBeforeSell + sellRes.goldGained);

    const p1Gold = s.players[1].gold;
    expect(s.sendGold(0, 10).ok).toBe(true);
    expect(s.players[1].gold).toBe(p1Gold + 10);
  });
});

describe('Single 2-Slot King, 3★ Power Spike, Gentle HP Loss, Item Matrix & 3★ Shop Exclusion', () => {
  it('enforces EXACTLY ONE slotCost: 2 beast (dino_trex) while occupying 1 hex', () => {
    const giants = BEAST_LIST.filter((b) => b.slotCost === 2);
    expect(giants.map((b) => b.id)).toEqual(['dino_trex']);
    expect(BEAST_LIST.filter((b) => b.slotCost === 1).length).toBe(41);

    const s = new GameSession('SLOT02', 'solo', 202);
    s.startMatch('mod_balanced');
    s.enterPrepPhase();
    s.players[0].units = [];
    s.players[0].level = 3;

    const g1 = s.grantUnitToBench(0, 'dino_trex')!;
    const g2 = s.grantUnitToBench(0, 'dino_trex')!;
    expect(BEAST_DEFS['dino_trex'].slotCost).toBe(2);
    expect(BEAST_DEFS['ocean_megalodon'].slotCost).toBe(1);

    expect(s.moveUnit(0, g1.uid, 'board', 2, 5).ok).toBe(true);
    expect(s.getUsedBoardSlots(0)).toBe(2);
    expect(s.moveUnit(0, g2.uid, 'board', 3, 5).ok).toBe(false);

    const u1 = s.grantUnitToBench(0, 'dino_raptor')!;
    expect(s.moveUnit(0, u1.uid, 'board', 3, 5).ok).toBe(true);
    expect(s.getUsedBoardSlots(0)).toBe(3);
  });

  it('excludes 3★ owned beasts from shop rolls (per-player) and rolls 1,000 times in < 20ms', () => {
    const s = new GameSession('NO3STR', 'coop', 909);
    s.startMatch('mod_balanced');
    s.enterPrepPhase();
    s.players[0].gold = 99999;
    s.players[1].gold = 99999;
    s.players[0].level = 8;
    s.players[1].level = 8;

    // Give P0 two 3★ beasts: one on board, one on bench
    s.players[0].units = [
      { uid: 'mx_board', defId: 'dino_raptor', star: 3, location: 'board', col: 2, row: 5, benchIndex: -1, items: [] },
      { uid: 'mx_bench', defId: 'ocean_turtle', star: 3, location: 'bench', col: 0, row: 5, benchIndex: 0, items: [] },
      { uid: 'mx_bench2', defId: 'dino_dilo', star: 3, location: 'bench', col: 0, row: 5, benchIndex: 1, items: [] },
    ];
    const banned = new Set(['dino_raptor', 'ocean_turtle', 'dino_dilo']);

    for (let i = 0; i < 500; i++) {
      expect(s.rollShop(0)).toBe(true);
      for (const slot of s.players[0].shop) {
        if (slot.defId) {
          expect(banned.has(slot.defId), `Banned 3★ beast ${slot.defId} appeared on roll ${i}`).toBe(false);
        }
      }
    }

    // Co-op partner P1 without 3★ can STILL roll them!
    let p1SawBanned = false;
    for (let i = 0; i < 200; i++) {
      s.rollShop(1);
      if (s.players[1].shop.some((sl) => sl.defId && banned.has(sl.defId))) {
        p1SawBanned = true;
        break;
      }
    }
    expect(p1SawBanned).toBe(true);

    // Server Roll performance: 1,000 consecutive rolls < 20ms
    const t0 = performance.now();
    for (let i = 0; i < 1000; i++) {
      s.rollShop(0);
    }
    const elapsedMs = performance.now() - t0;
    console.log(`[PERF ROLL] 1,000 rollShop() calls in ${elapsedMs.toFixed(2)} ms`);
    expect(elapsedMs).toBeLessThan(20);
  });

  it('completes 100% 6x6 item fusion matrix (21 unique combined items including A+A) and fuses identical sigils in equipItem', () => {
    expect(SIGIL_IDS.length).toBe(6);
    expect(COMBINED_ITEM_IDS.length).toBe(21);

    const seen = new Set<string>();
    for (const a of SIGIL_IDS) {
      for (const b of SIGIL_IDS) {
        const ab = combineItems(a, b);
        const ba = combineItems(b, a);
        expect(ab, `Missing fusion for ${a} + ${b}`).not.toBeNull();
        expect(ab).toBe(ba);
        const def = ITEM_DEFS[ab!];
        expect(def.isCombined).toBe(true);
        expect(def.passive && def.passive.length > 5).toBe(true);
        expect(Object.keys(def.stats).length).toBeGreaterThan(0);
        seen.add(ab!);
      }
    }
    expect(seen.size).toBe(21);

    // Verify equipItem actually fuses two identical sigils (A + A)
    const s = new GameSession('ITEMAA', 'solo', 515);
    s.startMatch('mod_balanced');
    s.enterPrepPhase();
    const u = s.getBoardUnits(0)[0];
    s.players[0].items = ['sigil_fire', 'sigil_fire'];
    expect(s.equipItem(0, 0, u.uid).ok).toBe(true);
    const fuseRes = s.equipItem(0, 0, u.uid);
    expect(fuseRes.ok).toBe(true);
    expect(fuseRes.combined).toBe('item_inferno_greatsword');
    expect(u.items).toEqual(['item_inferno_greatsword']);
  });

  it('drops abundant sigils/items (>= 10 across Levels 1..15)', () => {
    const s = new GameSession('DROP15', 'solo', 777);
    s.startMatch('mod_balanced');
    // Level 1 starts with 2 sigils!
    expect(s.players[0].items.length).toBe(2);

    // Simulate winning Levels 1..15 directly through resolveCombatEnd
    for (let lv = 1; lv <= 15; lv++) {
      s.level = lv;
      s.phase = 'combat';
      s.combatSim = {
        result: {
          winnerSide: 0,
          durationSec: 12,
          survivingAllies: 3,
          survivingEnemies: 0,
          bossAlive: false,
          bossSlain: lv % 5 === 0,
          damageMeter: [],
        },
      } as unknown as CombatSimulator;
      s.resolveCombatEnd();
      s.advanceAfterRoundResult();
    }
    console.log(`[ITEMS Lv1..15] player items count = ${s.players[0].items.length}`);
    expect(s.players[0].items.length).toBeGreaterThanOrEqual(10);
  });

  it('has dramatic 3★ vs 1★ spike (>= 3.4x stats) and 1x 3★ crushes 3x 1★ in combat', () => {
    for (const b of BEAST_LIST) {
      expect(b.hp[2] / b.hp[0]).toBeGreaterThanOrEqual(3.75);
      expect(b.ad[2] / b.ad[0]).toBeGreaterThanOrEqual(3.45);
    }

    const sim = new CombatSimulator(
      [{
        side: 0,
        units: [{ uid: 'hero3', defId: 'jungle_tiger', star: 3, location: 'board', col: 3, row: 4, benchIndex: -1, items: [] }],
        augments: [],
        emblemTrait: null,
        pactBonusRounds: 0,
      }],
      {
        level: 5,
        playerCount: 1,
        isBoss: false,
        title: '3x1★ test',
        themeTraits: ['jungle'],
        hpMult: 1,
        adMult: 1,
        units: [
          { uid: 'e1', defId: 'jungle_tiger', star: 1, col: 2, row: 3, isBoss: false, hpMult: 1, adMult: 1, items: [] },
          { uid: 'e2', defId: 'jungle_tiger', star: 1, col: 3, row: 3, isBoss: false, hpMult: 1, adMult: 1, items: [] },
          { uid: 'e3', defId: 'jungle_tiger', star: 1, col: 4, row: 3, isBoss: false, hpMult: 1, adMult: 1, items: [] },
        ],
      },
      { seed: 303 }
    );
    let guard = 0;
    while (!sim.finished && guard++ < 400) sim.step(0.1);
    expect(sim.result?.winnerSide).toBe(0);
  });

  it('caps gentle HP loss at 5/7/9 HP, heals +3 HP on Boss kill, and has zero Spirit/Spell logic', () => {
    expect(START_HP).toBe(100);
    expect(BOSS_WIN_HEAL_HP).toBe(3);
    expect(calcCoopLossDamage(1, 10, false)).toBe(5);
    expect(calcCoopLossDamage(10, 8, true)).toBe(5);
    expect(calcCoopLossDamage(11, 10, true)).toBe(7);
    expect(calcCoopLossDamage(20, 10, true)).toBe(7);
    expect(calcCoopLossDamage(21, 12, true)).toBe(9);
    expect(calcCoopLossDamage(3, 1, false)).toBe(2);

    expect(BEAST_LIST.length).toBe(42);
    expect(COMBINED_ITEM_IDS.length).toBe(21);
    expect(Object.keys(AUGMENT_DEFS).length).toBe(15);
    expect(ALL_ARENA_MODIFIER_IDS.length).toBe(6);
    for (const def of Object.values(AUGMENT_DEFS)) {
      expect(def.desc).not.toContain('Linh Lực');
    }
    for (let lv = 3; lv <= 10; lv++) {
      expect(SHOP_ODDS[lv].reduce((s, v) => s + v, 0)).toBe(100);
    }

    expect(combineSigils('sigil_fire', 'sigil_ice')).toBe('item_frostfire_blades');
    expect(combineSigils('sigil_fire', 'sigil_fire')).toBe('item_inferno_greatsword');
    expect(getElementCounterMultiplier('fire', 'poison')).toBeCloseTo(1.12);
    expect(computeDamage({ raw: 200, kind: 'physical', targetArmor: 100, targetMr: 0 }).finalDamage).toBe(100);
    expect(POOL_COUNTS[1]).toBeGreaterThan(0);
    expect(ALL_ORIGINS.length).toBe(7);
    expect(ALL_ELEMENTS.length).toBe(6);
    expect(SIGIL_IDS.length).toBe(6);
    expect(ITEM_DEFS['item_frostfire_blades'].isCombined).toBe(true);
    expect(countBoardTraits([], null).length).toBe(0);
  });

  it('applies Elemental Hex Tile buffs (Bastion shield) in CombatSimulator', () => {
    const sim = new CombatSimulator(
      [{
        side: 0,
        units: [{ uid: 'eh1', defId: 'dino_raptor', star: 1, location: 'board', col: 6, row: 5, benchIndex: -1, items: [] }],
        augments: [],
        emblemTrait: null,
        pactBonusRounds: 0,
      }],
      {
        level: 1, playerCount: 1, isBoss: false, title: 'T', themeTraits: ['dino'], hpMult: 1, adMult: 1,
        units: [{ uid: 'e1', defId: 'dino_raptor', star: 1, col: 6, row: 1, isBoss: false, hpMult: 1, adMult: 1, items: [] }],
      },
      { seed: 88, elementalHexes: [{ col: 6, row: 5, kind: 'bastion' }] }
    );
    const ally = sim.getSnapshot().units.find((u) => u[0].includes('eh1'))!;
    expect(ally[12]).toBeGreaterThan(0);
  });

  it('RoomManager enforces 20-room cap, GC cleanup, and healthy /healthz payload', () => {
    const rm = new RoomManager(20);
    for (let i = 0; i < 20; i++) expect(rm.createRoom('coop')).not.toBeNull();
    expect(rm.createRoom('coop')).toBeNull();

    const first = Array.from(rm.rooms.values())[0];
    first.emptySince = Date.now() - 70_000;
    expect(rm.sweep()).toBe(1);
    expect(rm.rooms.size).toBe(19);

    const health = createHealthPayload(rm.rooms.size);
    expect(health.ok).toBe(true);
    expect(health.rooms).toBe(19);
    expect(health.memMB).toBeGreaterThan(0);

    rm.disposeAll();
    expect(rm.rooms.size).toBe(0);
  });

  it('constructs ArenaScene and Vfx3DEngine cleanly without runtime constructor-order crashes', () => {
    const arena = new ArenaScene();
    arena.refreshHexColors('coop', 'prep', [
      { col: 1, row: 5, kind: 'ember' },
      { col: 6, row: 5, kind: 'bastion' },
      { col: 3, row: 6, kind: 'mana_well' },
    ]);
    arena.setRangeHexes({ col: 3, row: 5 }, 2);
    arena.setValidDropHexes(true, 0, 'coop');
    arena.setSynergyLines({ x: 0, z: 0 }, [{ x: 1.5, z: 2, color: '#22d3ee' }]);
    arena.update(0.016, 1000);

    const vfx = new Vfx3DEngine();
    vfx.update(0.016);
    expect(arena.group.children.length).toBeGreaterThan(0);
    expect(vfx.group.children.length).toBeGreaterThan(0);
  });

  it('upgrades a lobby room via create_coop, lets P2 join, and starts Co-op when both ready', () => {
    const rm = new RoomManager(10);
    const room = rm.createRoom('solo', 'COOP99')!;
    const makeMockWs = () => ({ readyState: 1, send: () => {}, close: () => {} }) as never;

    room.attachClient(makeMockWs(), 0, 'P1');
    expect(room.session.mode).toBe('solo');
    room.handleMessage(0, { type: 'create_coop' });
    expect(room.session.mode).toBe('coop');
    expect(room.session.players[1].active).toBe(true);

    room.attachClient(makeMockWs(), 1, 'P2');
    room.handleMessage(0, { type: 'toggle_ready' });
    expect(room.session.phase).toBe('lobby');
    room.handleMessage(1, { type: 'toggle_ready' });
    expect(room.session.phase).toBe('augment');

    rm.disposeAll();
  });

  it('returns referentially stable keys from selectShopBarSlice (no React #185 update loop)', () => {
    const sess = new GameSession('SHALOW', 'coop', 321);
    sess.startMatch('mod_balanced');
    sess.enterPrepPhase();
    useGameStore.getState().setRoomState(sess.getPublicState(0));

    const a = selectShopBarSlice(useGameStore.getState());
    const b = selectShopBarSlice(useGameStore.getState());
    for (const k of Object.keys(a) as Array<keyof typeof a>) {
      expect(Object.is(a[k], b[k]), `Unstable selector key: ${String(k)}`).toBe(true);
    }

    // Also test null roomState stability
    useGameStore.getState().setRoomState(null);
    const n1 = selectShopBarSlice(useGameStore.getState());
    const n2 = selectShopBarSlice(useGameStore.getState());
    for (const k of Object.keys(n1) as Array<keyof typeof n1>) {
      expect(Object.is(n1[k], n2[k]), `Unstable null selector key: ${String(k)}`).toBe(true);
    }
  });
});
