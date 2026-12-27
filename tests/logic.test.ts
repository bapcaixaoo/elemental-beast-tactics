import { describe, expect, it } from 'vitest';
import {
  ALL_ARENA_MODIFIER_IDS,
  ALL_ELEMENTS,
  ALL_ORIGINS,
  ALL_TRAITS,
  AUGMENT_DEFS,
  BEASTS_BY_COST,
  BEASTS_BY_DAMAGE_TYPE,
  BEASTS_BY_ROLL_TIER,
  BEAST_DEFS,
  BEAST_LIST,
  BENCH_SIZE,
  BOSS_WIN_HEAL_HP,
  COMBAT_MAX_SEC,
  COMBINED_ITEM_IDS,
  DAMAGE_TYPE_META,
  ENEMY_MAX_SLOTS_COOP,
  ENEMY_MAX_SLOTS_SOLO,
  FINAL_BOSS_LEVEL,
  HEX_COLS,
  HEX_ROWS,
  ICON_DEFS,
  ITEM_DEFS,
  MAX_LEVEL,
  MYTHIC_MONSTER_IDS,
  OVERTIME_START_SEC,
  POOL_COUNTS,
  PREP_DURATION_SEC,
  PREP_YAW_ALLY,
  PREP_YAW_ENEMY,
  ROUND_RESULT_SEC,
  SELL_VALUES,
  SHARED_POOL_SIZES,
  SHOP_ODDS,
  SHOP_TIERS,
  SIGIL_IDS,
  START_HP,
  CombatSimulator,
  GameSession,
  SeededRng,
  axialToOffset,
  benchToWorld,
  calcBeastPowerPerSlot,
  calcCoopLossDamage,
  calcWaveTotalSlots,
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
  worldToBench,
  worldToHex,
  type OwnedUnit,
} from '@ebt/shared';
import { RoomManager } from '../server/src/RoomManager.js';
import { createHealthPayload } from '../server/src/index.js';
import { ArenaScene } from '../client/src/engine/ArenaScene.js';
import { Vfx3DEngine } from '../client/src/engine/Vfx3DEngine.js';
import { useGameStore } from '../client/src/store/gameStore.js';
import { selectShopBarSlice } from '../client/src/ui/BottomDock.js';

describe('10x10 Pointy-Top Hex Grid Math (100 cells)', () => {
  it('round-trips worldToHex(hexToWorld(col, row)) accurately on ALL 100 cells', () => {
    expect(HEX_COLS).toBe(10);
    expect(HEX_ROWS).toBe(10);
    let count = 0;
    for (let row = 0; row < HEX_ROWS; row++) {
      for (let col = 0; col < HEX_COLS; col++) {
        const ax = offsetToAxial(col, row);
        const back = axialToOffset(ax.q, ax.r);
        expect(back).toEqual({ col, row });

        const wp = hexToWorld(col, row);
        const recovered = worldToHex(wp.x, wp.z);
        expect(recovered, `Failed round-trip at (${col},${row})`).toEqual({ col, row });
        count++;
      }
    }
    expect(count).toBe(100);
  });

  it('gives exactly 6 valid neighbors for every interior hex and symmetric hexDistance', () => {
    for (let row = 1; row <= 8; row++) {
      for (let col = 1; col <= 8; col++) {
        const nbs = getHexNeighbors(col, row);
        expect(nbs.length).toBe(6);
        for (const nb of nbs) {
          expect(hexDistance({ col, row }, nb)).toBe(1);
          expect(hexDistance(nb, { col, row })).toBe(1);
        }
      }
    }
    const pairs: Array<[{ col: number; row: number }, { col: number; row: number }]> = [
      [{ col: 0, row: 0 }, { col: 9, row: 9 }],
      [{ col: 2, row: 6 }, { col: 8, row: 1 }],
      [{ col: 1, row: 5 }, { col: 7, row: 8 }],
    ];
    for (const [a, b] of pairs) {
      expect(hexDistance(a, b)).toBe(hexDistance(b, a));
      expect(hexDistance(a, b)).toBeGreaterThan(0);
    }
  });

  it('enforces horizontal 10x10 layout: upper Enemy (row 0..4, 50 hexes), lower Ally (row 5..9) split P1 (col 0..4) / P2 (col 5..9)', () => {
    let enemyCount = 0;
    let p1Count = 0;
    let p2Count = 0;
    let soloAllyCount = 0;
    for (let row = 0; row < 10; row++) {
      for (let col = 0; col < 10; col++) {
        if (isEnemyPrepHex(col, row)) enemyCount++;
        if (isAllyPrepHex(col, row, 0, 'coop')) p1Count++;
        if (isAllyPrepHex(col, row, 1, 'coop')) p2Count++;
        if (isAllyPrepHex(col, row, 0, 'solo')) soloAllyCount++;
      }
    }
    expect(enemyCount).toBe(50);
    expect(p1Count).toBe(25);
    expect(p2Count).toBe(25);
    expect(soloAllyCount).toBe(50);

    expect(isEnemyPrepHex(4, 4)).toBe(true);
    expect(isEnemyPrepHex(4, 5)).toBe(false);
    expect(isAllyPrepHex(4, 5, 0, 'coop')).toBe(true);
    expect(isAllyPrepHex(5, 5, 0, 'coop')).toBe(false);
    expect(isAllyPrepHex(5, 5, 1, 'coop')).toBe(true);
    expect(isAllyPrepHex(9, 9, 1, 'coop')).toBe(true);
    expect(isAllyPrepHex(4, 9, 1, 'coop')).toBe(false);
  });
});

describe('Strict 1-Unit-Per-Hex & Anti-Back-to-Back Facing on 10x10', () => {
  it('guarantees zero overlapping hexes across 100% of combat ticks (including summons & assassins)', () => {
    const rng = new SeededRng(4242);
    const wave = generateEnemyWave(18, 2, rng);

    const p1Units: OwnedUnit[] = [
      { uid: 'a1', defId: 'apex_giganoto', star: 2, location: 'board', col: 1, row: 5, benchIndex: -1, items: [] },
      { uid: 'a2', defId: 'jungle_wolf', star: 2, location: 'board', col: 2, row: 5, benchIndex: -1, items: [] },
      { uid: 'a3', defId: 'plains_goat', star: 2, location: 'board', col: 3, row: 5, benchIndex: -1, items: [] },
      { uid: 'a4', defId: 'ocean_stonefish', star: 2, location: 'board', col: 1, row: 8, benchIndex: -1, items: [] },
    ];
    const p2Units: OwnedUnit[] = [
      { uid: 'b1', defId: 'apex_livyatan', star: 2, location: 'board', col: 5, row: 7, benchIndex: -1, items: [] },
      { uid: 'b2', defId: 'jungle_tiger', star: 2, location: 'board', col: 6, row: 5, benchIndex: -1, items: [] },
      { uid: 'b3', defId: 'sky_phoenix', star: 2, location: 'board', col: 7, row: 8, benchIndex: -1, items: [] },
      { uid: 'b4', defId: 'apex_woolly_rhino', star: 2, location: 'board', col: 8, row: 5, benchIndex: -1, items: [] },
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

    while (!sim.finished && guard++ < 700) {
      sim.step(0.1);
      expect(sim.verifySingleUnitPerHex(), `Overlap detected at tick ${guard}`).toBe(true);

      const snap = sim.getSnapshot();
      const occupied = new Set<string>();
      for (const u of snap.units) {
        if (u[10] <= 0) continue;
        const key = `${u[5]},${u[6]}`;
        expect(occupied.has(key), `Duplicate tuple hex ${key} at tick ${guard}`).toBe(false);
        occupied.add(key);
        if (u[1] === 0 && u[6] <= 4) crossedMidline = true;
      }
    }
    expect(sim.finished).toBe(true);
    expect(crossedMidline).toBe(true);
    sim.dispose();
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
      [{ side: 0, units: [{ uid: 'f1', defId: 'dino_raptor', star: 2, location: 'board', col: 4, row: 5, benchIndex: -1, items: [] }], augments: [], emblemTrait: null, pactBonusRounds: 0 }],
      { level: 1, playerCount: 1, isBoss: false, isFinalBoss: false, title: 'Test', themeTraits: ['dino'], hpMult: 1, adMult: 1, units: [{ uid: 'e1', defId: 'plains_goat', star: 1, col: 4, row: 4, isBoss: false, hpMult: 1, adMult: 1, items: [] }] },
      { seed: rng.int(1, 999) }
    );
    let checkedAttack = false;
    for (let i = 0; i < 80 && !sim.finished; i++) {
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
    sim.dispose();
  });
});

describe('Max Level 14 (14 Slots), Unified 5-Tier SHOP_ODDS, 7G & 9G Mythic Monsters, Sole 2-Slot Rule', () => {
  it('enforces MAX_LEVEL = 14, exact 5-column SHOP_ODDS (rollTier 1..5) summing to 100 for Lv 1..14, 14 slots at Lv 14, and 14-slot bench round-trip', () => {
    expect(MAX_LEVEL).toBe(14);
    expect(BENCH_SIZE).toBe(14);
    expect(ENEMY_MAX_SLOTS_COOP).toBe(28);
    expect(ENEMY_MAX_SLOTS_SOLO).toBe(16);
    for (let bi = 0; bi < BENCH_SIZE; bi++) {
      const wp = benchToWorld(bi);
      expect(worldToBench(wp.x, wp.z), `Bench slot ${bi} round-trip failed`).toBe(bi);
    }

    expect(SHOP_TIERS).toEqual([1, 2, 3, 4, 5]);
    const expectedOdds: Record<number, [number, number, number, number, number]> = {
      1:  [100,  0,  0,  0,  0],
      2:  [100,  0,  0,  0,  0],
      3:  [ 75, 25,  0,  0,  0],
      4:  [ 55, 30, 15,  0,  0],
      5:  [ 42, 33, 20,  5,  0],
      6:  [ 28, 32, 27, 11,  2],
      7:  [ 19, 26, 29, 19,  7],
      8:  [ 14, 20, 26, 24, 16],
      9:  [ 10, 15, 22, 25, 28],
      10: [  6, 11, 16, 22, 45],
      11: [  4,  7, 12, 19, 58],
      12: [  2,  5,  9, 15, 69],
      13: [  1,  4,  7, 13, 75],
      14: [  1,  2,  5, 10, 82],
    };
    for (let lv = 1; lv <= 14; lv++) {
      expect(SHOP_ODDS[lv], `Missing SHOP_ODDS for Lv ${lv}`).toEqual(expectedOdds[lv]);
      expect(SHOP_ODDS[lv].length).toBe(5);
      expect(SHOP_ODDS[lv].reduce((s, v) => s + v, 0)).toBe(100);
    }

    const s = new GameSession('LV14TEST', 'coop', 1414);
    s.startMatch('mod_balanced');
    s.enterPrepPhase();
    s.players[0].gold = 9999;
    while (s.players[0].level < MAX_LEVEL) {
      expect(s.buyXp(0)).toBe(true);
    }
    expect(s.players[0].level).toBe(14);
    expect(s.getMaxBoardSlots(0)).toBe(14);
    // Cannot buy XP past Max Level 14!
    const goldAtMax = s.players[0].gold;
    expect(s.buyXp(0)).toBe(false);
    expect(s.players[0].gold).toBe(goldAtMax);
  });

  it('maps 5G/7G/9G to rollTier === 5, preserves exact 3x 9G (1-slot), exact 1x 2-slot (7G), exact buy/sell costs, and powerPerSlot 9G > 7G > 5G', () => {
    expect(BEAST_LIST.length).toBe(48);

    // Every 1G..4G has rollTier === cost; every 5G, 7G, 9G has rollTier === 5
    for (const b of BEAST_LIST) {
      if (b.cost <= 4) expect(b.rollTier).toBe(b.cost);
      else expect(b.rollTier).toBe(5);
    }
    expect(BEASTS_BY_ROLL_TIER[5].length).toBe(
      BEASTS_BY_COST[5].length + BEASTS_BY_COST[7].length + BEASTS_BY_COST[9].length
    );

    const sevenGold = BEAST_LIST.filter((b) => b.cost === 7);
    expect(sevenGold.length).toBe(3);

    const nineGold = BEAST_LIST.filter((b) => b.cost === 9);
    expect(nineGold.length).toBe(3);
    expect(nineGold.map((b) => b.id).sort()).toEqual([...MYTHIC_MONSTER_IDS].sort());
    expect(nineGold.every((b) => b.slotCost === 1)).toBe(true);
    expect(nineGold.every((b) => b.models[0].startsWith('/assets/models/animals/monster/'))).toBe(true);
    expect(nineGold.map((b) => b.models[0].split('/').pop()).sort()).toEqual([
      'insectoid-alien.glb',
      'stone-golem.glb',
      'werewolf-creature.glb',
    ]);

    // Exactly 1 beast in the ENTIRE game has slotCost === 2 (apex_giganoto in 7G), 47 have slotCost === 1
    const giants = BEAST_LIST.filter((b) => b.slotCost === 2);
    expect(giants.length).toBe(1);
    expect(giants[0].id).toBe('apex_giganoto');
    expect(giants[0].cost).toBe(7);
    expect(sevenGold.filter((b) => b.slotCost === 1).length).toBe(2);
    expect(BEAST_LIST.filter((b) => b.slotCost === 1).length).toBe(47);
    expect(BEAST_DEFS['dino_trex'].slotCost).toBe(1);

    // Power-per-slot ladder: avgPowerPerSlot(9G) > avgPowerPerSlot(7G, 1-slot) > avgPowerPerSlot(5G)
    const avg = (list: typeof BEAST_LIST) =>
      list.reduce((sum, b) => sum + calcBeastPowerPerSlot(b), 0) / list.length;
    const p5 = avg(BEASTS_BY_COST[5]);
    const p7OneSlot = avg(BEASTS_BY_COST[7].filter((b) => b.slotCost === 1));
    const p9 = avg(BEASTS_BY_COST[9]);
    console.log(`[POWER/SLOT] 5G=${p5.toFixed(1)} < 7G(1S)=${p7OneSlot.toFixed(1)} < 9G=${p9.toFixed(1)}`);
    expect(p7OneSlot).toBeGreaterThan(p5 * 1.35);
    expect(p9).toBeGreaterThan(p7OneSlot * 1.25);

    // Verify exact gold deduction on buy & exact refund on sell for 5G / 7G / 9G
    const s = new GameSession('COST579', 'solo', 202);
    s.startMatch('mod_balanced');
    s.enterPrepPhase();
    s.players[0].units = [];
    s.players[0].level = 3;

    for (const [id, expectedCost] of [
      ['dino_trex', 5],
      ['apex_livyatan', 7],
      ['monster_stone_golem', 9],
    ] as const) {
      s.players[0].gold = expectedCost - 1;
      s.players[0].shop[0] = { defId: id, bought: false };
      expect(s.buyShopSlot(0, 0).ok).toBe(false);

      s.players[0].gold = expectedCost + 10;
      expect(s.buyShopSlot(0, 0).ok).toBe(true);
      expect(s.players[0].gold).toBe(10);

      const bought = s.players[0].units.find((u) => u.defId === id)!;
      const sellRes = s.sellUnit(0, bought.uid);
      expect(sellRes.ok).toBe(true);
      expect(sellRes.goldGained).toBe(SELL_VALUES[expectedCost][1]);
      expect(s.players[0].gold).toBe(10 + expectedCost);
    }

    // Verify 2-slot enforcement still holds
    const g1 = s.grantUnitToBench(0, 'apex_giganoto')!;
    const g2 = s.grantUnitToBench(0, 'apex_giganoto')!;
    expect(s.moveUnit(0, g1.uid, 'board', 2, 6).ok).toBe(true);
    expect(s.getUsedBoardSlots(0)).toBe(2);
    expect(s.moveUnit(0, g2.uid, 'board', 3, 6).ok).toBe(false);

    const u1 = s.grantUnitToBench(0, 'monster_stone_golem')!;
    expect(s.moveUnit(0, u1.uid, 'board', 3, 6).ok).toBe(true);
    expect(s.getUsedBoardSlots(0)).toBe(3);

    // Explicit STVL (physical) vs STPT (magic) classification for ALL 48 beasts & CombatSimulator alignment
    expect(DAMAGE_TYPE_META.physical.short).toBe('STVL');
    expect(DAMAGE_TYPE_META.magic.short).toBe('STPT');
    for (const b of BEAST_LIST) {
      expect(['physical', 'magic']).toContain(b.damageType);
    }
    expect(BEASTS_BY_DAMAGE_TYPE.physical.length).toBe(17);
    expect(BEASTS_BY_DAMAGE_TYPE.magic.length).toBe(31);
    expect(BEASTS_BY_DAMAGE_TYPE.physical.length + BEASTS_BY_DAMAGE_TYPE.magic.length).toBe(48);

    // Verify STVL marksman (dino_ptera) deals physical skill damage & STPT fighter (dino_spino) deals magic skill damage
    const simDmg = new CombatSimulator(
      [{
        side: 0,
        units: [
          { uid: 'stvl_ptera', defId: 'dino_ptera', star: 2, location: 'board', col: 2, row: 7, benchIndex: -1, items: [] },
          { uid: 'stpt_spino', defId: 'dino_spino', star: 2, location: 'board', col: 4, row: 5, benchIndex: -1, items: [] },
        ],
        augments: [],
        emblemTrait: null,
        pactBonusRounds: 0,
      }],
      {
        level: 5,
        playerCount: 1,
        isBoss: false,
        isFinalBoss: false,
        title: 'DamageType Check',
        themeTraits: ['plains'],
        hpMult: 3,
        adMult: 0.1,
        units: [{ uid: 'dummy_hp', defId: 'plains_hippo', star: 3, col: 4, row: 4, isBoss: false, hpMult: 5, adMult: 0.1, items: [] }],
      },
      { seed: 707 }
    );
    let pteraCast = false;
    let spinoCast = false;
    for (let i = 0; i < 150 && !simDmg.finished && (!pteraCast || !spinoCast); i++) {
      simDmg.step(0.1);
      for (const ev of simDmg.getSnapshot().events) {
        if (ev.type === 'cast_skill' && ev.defId === 'dino_ptera') pteraCast = true;
        if (ev.type === 'cast_skill' && ev.defId === 'dino_spino') spinoCast = true;
      }
    }
    const meter = simDmg.getSnapshot().damageMeter ?? [];
    // Run until tick % 5 === 0 if damageMeter wasn't included on exact last tick
    let finalMeter = meter;
    if (finalMeter.length === 0) {
      for (let k = 0; k < 5 && !simDmg.finished; k++) {
        simDmg.step(0.1);
        const m = simDmg.getSnapshot().damageMeter;
        if (m && m.length > 0) { finalMeter = m; break; }
      }
    }
    const pteraEntry = finalMeter.find((m) => m.defId === 'dino_ptera')!;
    const spinoEntry = finalMeter.find((m) => m.defId === 'dino_spino')!;
    expect(pteraCast).toBe(true);
    expect(spinoCast).toBe(true);
    expect(pteraEntry.physical).toBeGreaterThan(0);
    expect(pteraEntry.magic).toBe(0);
    expect(spinoEntry.magic).toBeGreaterThan(0);
    simDmg.dispose();
  });
});

describe('Shared Pool (12/10/9/9), 9G Unlock Conditions, Joint 3★ Roll Exclusion & Joint Co-op Traits', () => {
  it('enforces exact shared pool sizes (1G-4G: 12, 5G: 10, 7G: 9, 9G: 9) and joint 3★ roll exclusion for BOTH P1 & P2', () => {
    expect(SHARED_POOL_SIZES[1]).toBe(12);
    expect(SHARED_POOL_SIZES[2]).toBe(12);
    expect(SHARED_POOL_SIZES[3]).toBe(12);
    expect(SHARED_POOL_SIZES[4]).toBe(12);
    expect(SHARED_POOL_SIZES[5]).toBe(10);
    expect(SHARED_POOL_SIZES[7]).toBe(9);
    expect(SHARED_POOL_SIZES[9]).toBe(9);
    expect(POOL_COUNTS).toEqual(SHARED_POOL_SIZES);

    const s = new GameSession('JOINT3', 'coop', 909);
    s.startMatch('mod_balanced');
    s.enterPrepPhase();
    s.players[0].gold = 99999;
    s.players[1].gold = 99999;
    s.players[0].level = 12;
    s.players[1].level = 12;

    // P0 owns 3★ beasts on board & bench (including a 7G!)
    s.players[0].units = [
      { uid: 'mx_board', defId: 'dino_raptor', star: 3, location: 'board', col: 2, row: 6, benchIndex: -1, items: [] },
      { uid: 'mx_bench', defId: 'ocean_turtle', star: 3, location: 'bench', col: 0, row: 6, benchIndex: 0, items: [] },
      { uid: 'mx_apex', defId: 'apex_giganoto', star: 3, location: 'bench', col: 0, row: 6, benchIndex: 1, items: [] },
    ];
    const banned = new Set(['dino_raptor', 'ocean_turtle', 'apex_giganoto']);

    // 500 rolls for BOTH P1 and P2: ZERO appearances for EITHER player, and ZERO locked 9G appearances!
    for (let i = 0; i < 500; i++) {
      expect(s.rollShop(0)).toBe(true);
      for (const slot of s.players[0].shop) {
        expect(slot.defId).not.toBeNull();
        expect(banned.has(slot.defId!), `P1 saw banned 3★ ${slot.defId} on roll ${i}`).toBe(false);
        expect(BEAST_DEFS[slot.defId!].cost, `P1 saw locked 9G ${slot.defId} on roll ${i}`).not.toBe(9);
      }
      expect(s.rollShop(1)).toBe(true);
      for (const slot of s.players[1].shop) {
        expect(slot.defId).not.toBeNull();
        expect(banned.has(slot.defId!), `P2 saw banned 3★ ${slot.defId} on roll ${i}`).toBe(false);
        expect(BEAST_DEFS[slot.defId!].cost, `P2 saw locked 9G ${slot.defId} on roll ${i}`).not.toBe(9);
      }
    }

    // If ALL rollTier === 5 beasts (all 5G + all 7G, with 9G locked) are 3★, shop cleanly falls back to 4->3->2->1 without empty slots!
    s.players[1].units = BEASTS_BY_ROLL_TIER[5]
      .filter((b) => b.cost !== 9)
      .map((b, idx) => ({
        uid: `mx_t5_${idx}`,
        defId: b.id,
        star: 3 as const,
        location: 'bench' as const,
        col: 5,
        row: 6,
        benchIndex: idx % 12,
        items: [],
      }));
    for (let i = 0; i < 60; i++) {
      expect(s.rollShop(0)).toBe(true);
      for (const sl of s.players[0].shop) {
        expect(sl.defId).not.toBeNull();
        expect(BEAST_DEFS[sl.defId!].rollTier).not.toBe(5);
      }
    }

    // Zero-alloc roll performance: 1,000 rolls < 100ms (< 0.1ms/roll even under parallel Vitest worker contention)
    const t0 = performance.now();
    for (let i = 0; i < 1000; i++) s.rollShop(0);
    const elapsedMs = performance.now() - t0;
    console.log(`[PERF ROLL] 1,000 rollShop() calls in ${elapsedMs.toFixed(2)} ms`);
    expect(elapsedMs).toBeLessThan(100);
  });

  it('locks 9G monsters until Co-op/Solo conditions are met, unlocks individually once with 9:10 tier-5 odds, and blocks 3★ jointly', () => {
    // 1. Locked baseline at Lv.12: 500 rolls -> 0 appearances of all 3 9G monsters
    const sCoop = new GameSession('M9COOP', 'coop', 9901);
    sCoop.startMatch('mod_balanced');
    sCoop.enterPrepPhase();
    sCoop.players[0].level = 12;
    sCoop.players[1].level = 12;
    sCoop.players[0].gold = 999999;
    sCoop.players[1].gold = 999999;
    for (const mid of MYTHIC_MONSTER_IDS) {
      expect(sCoop.unlockedMonsterIds.has(mid)).toBe(false);
      expect(sCoop.getPoolRemaining(mid)).toBe(0);
    }
    for (let i = 0; i < 500; i++) {
      expect(sCoop.rollShop(0)).toBe(true);
      for (const sl of sCoop.players[0].shop) {
        expect(sl.defId).not.toBeNull();
        expect(BEAST_DEFS[sl.defId!].cost).not.toBe(9);
      }
    }

    // 2. Co-op Golem unlock: maxWaveCleared >= 10 AND >= 6 combined items equipped (board or bench)
    sCoop.maxWaveCleared = 10;
    sCoop.players[0].units = [
      { uid: 'u1', defId: 'dino_raptor', star: 1, location: 'board', col: 1, row: 6, benchIndex: -1, items: ['item_frostfire_blades', 'item_storm_rageblade', 'item_sunfire_aegis'] },
    ];
    sCoop.players[1].units = [
      { uid: 'u2', defId: 'ocean_turtle', star: 1, location: 'bench', col: 5, row: 6, benchIndex: 0, items: ['item_elderwood_heart', 'item_soulbane_orb'] },
    ];
    sCoop.drainEvents();
    // 5 items < 6 -> still locked!
    expect(sCoop.checkMonsterUnlocks()).toEqual([]);
    expect(sCoop.unlockedMonsterIds.size).toBe(0);

    // Equip 6th combined item -> Golem unlocks ONCE!
    sCoop.players[1].items = ['item_yinyang_crown'];
    expect(sCoop.equipItem(1, 0, 'u2').ok).toBe(true);
    const unlockEvs = sCoop.drainEvents().filter((e) => e.type === 'monster_unlocked');
    expect(unlockEvs.length).toBe(1);
    expect(unlockEvs[0].type === 'monster_unlocked' && unlockEvs[0].defId).toBe('monster_stone_golem');
    expect(sCoop.unlockedMonsterIds.has('monster_stone_golem')).toBe(true);
    expect(sCoop.unlockedMonsterIds.has('monster_werewolf')).toBe(false);
    expect(sCoop.unlockedMonsterIds.has('monster_insectoid')).toBe(false);
    expect(sCoop.getPoolRemaining('monster_stone_golem')).toBe(9);

    // Re-checking never emits duplicate unlock event
    expect(sCoop.checkMonsterUnlocks()).toEqual([]);
    expect(sCoop.drainEvents().filter((e) => e.type === 'monster_unlocked').length).toBe(0);

    // Empirical roll distribution at Lv.12 (3,000 rolls = 15,000 slots):
    // Golem appears at ~9:10 ratio vs a 5G beast, while Werewolf & Insectoid stay at 0!
    let golemHits = 0;
    let fiveGoldHits = 0;
    let wolfHits = 0;
    let insectHits = 0;
    for (let i = 0; i < 3000; i++) {
      sCoop.rollShop(0);
      for (const sl of sCoop.players[0].shop) {
        if (sl.defId === 'monster_stone_golem') golemHits++;
        else if (sl.defId === 'monster_werewolf') wolfHits++;
        else if (sl.defId === 'monster_insectoid') insectHits++;
        else if (sl.defId && BEAST_DEFS[sl.defId].cost === 5) fiveGoldHits++;
      }
    }
    const avgPer5G = fiveGoldHits / BEASTS_BY_COST[5].length;
    const ratio = golemHits / Math.max(1, avgPer5G);
    console.log(`[9G ODDS] golemHits=${golemHits}, avg5GHits=${avgPer5G.toFixed(1)}, ratio=${ratio.toFixed(2)} (expected ~0.90)`);
    expect(golemHits).toBeGreaterThan(400);
    expect(ratio).toBeGreaterThan(0.72);
    expect(ratio).toBeLessThan(1.12);
    expect(wolfHits).toBe(0);
    expect(insectHits).toBe(0);

    // Joint 3★ ban for 9G: P1 gets 3★ Golem -> 500 rolls for BOTH P1 & P2 -> 0 appearances!
    sCoop.players[0].units.push({
      uid: 'golem_3s',
      defId: 'monster_stone_golem',
      star: 3,
      location: 'board',
      col: 2,
      row: 6,
      benchIndex: -1,
      items: [],
    });
    for (let i = 0; i < 500; i++) {
      sCoop.rollShop(0);
      sCoop.rollShop(1);
      for (const sl of [...sCoop.players[0].shop, ...sCoop.players[1].shop]) {
        expect(sl.defId).not.toBe('monster_stone_golem');
      }
    }

    // 3. Co-op Werewolf unlock: >= 3 three-stars AND >= 80 kills
    sCoop.teamThreeStarsCreated = 3;
    sCoop.teamTotalKills = 79;
    expect(sCoop.checkMonsterUnlocks()).toEqual([]);
    sCoop.teamTotalKills = 80;
    expect(sCoop.checkMonsterUnlocks()).toEqual(['monster_werewolf']);
    expect(sCoop.drainEvents().filter((e) => e.type === 'monster_unlocked' && e.defId === 'monster_werewolf').length).toBe(1);
    expect(sCoop.getPoolRemaining('monster_werewolf')).toBe(9);
    expect(sCoop.unlockedMonsterIds.has('monster_insectoid')).toBe(false);

    // 4. Co-op Insectoid unlock: maxWaveCleared >= 15 AND maxPlayerLevel >= 10 AND (>= 5 active traits OR >= 1 max-tier trait)
    sCoop.maxWaveCleared = 15;
    sCoop.players[0].units = [
      { uid: 'd1', defId: 'dino_raptor', star: 1, location: 'board', col: 0, row: 6, benchIndex: -1, items: [] },
      { uid: 'd2', defId: 'dino_dilo', star: 1, location: 'board', col: 1, row: 6, benchIndex: -1, items: [] },
      { uid: 'd3', defId: 'dino_trike', star: 1, location: 'board', col: 2, row: 6, benchIndex: -1, items: [] },
    ];
    sCoop.players[1].units = [
      { uid: 'd4', defId: 'dino_ptera', star: 1, location: 'board', col: 5, row: 6, benchIndex: -1, items: [] },
      { uid: 'd5', defId: 'dino_spino', star: 1, location: 'board', col: 6, row: 6, benchIndex: -1, items: [] },
      { uid: 'd6', defId: 'dino_trex', star: 1, location: 'board', col: 7, row: 6, benchIndex: -1, items: [] },
    ];
    expect(sCoop.checkMonsterUnlocks()).toEqual(['monster_insectoid']);
    expect(sCoop.drainEvents().filter((e) => e.type === 'monster_unlocked' && e.defId === 'monster_insectoid').length).toBe(1);
    expect(sCoop.getPoolRemaining('monster_insectoid')).toBe(9);

    // 5. Solo thresholds: Golem (4 items), Werewolf (2x 3★ + 45 kills), Insectoid (Lv15 + Lv10 + 4 traits)
    const sSolo = new GameSession('M9SOLO', 'solo', 9902);
    sSolo.startMatch('mod_balanced');
    sSolo.enterPrepPhase();
    sSolo.maxWaveCleared = 10;
    sSolo.players[0].units = [
      { uid: 'su1', defId: 'dino_raptor', star: 1, location: 'board', col: 1, row: 6, benchIndex: -1, items: ['item_frostfire_blades', 'item_storm_rageblade', 'item_sunfire_aegis'] },
    ];
    expect(sSolo.checkMonsterUnlocks()).toEqual([]); // 3 items < 4
    sSolo.players[0].units.push({
      uid: 'su2', defId: 'ocean_turtle', star: 1, location: 'bench', col: 0, row: 6, benchIndex: 0, items: ['item_yinyang_crown'],
    });
    expect(sSolo.checkMonsterUnlocks()).toEqual(['monster_stone_golem']);

    sSolo.teamThreeStarsCreated = 2;
    sSolo.teamTotalKills = 45;
    expect(sSolo.checkMonsterUnlocks()).toEqual(['monster_werewolf']);

    sSolo.maxWaveCleared = 15;
    sSolo.players[0].level = 10;
    // 4 active traits on board: dino(2), ocean(2), poison(2), holy(2)
    sSolo.players[0].units = [
      { uid: 'st1', defId: 'dino_dilo', star: 1, location: 'board', col: 0, row: 6, benchIndex: -1, items: [] }, // dino + poison
      { uid: 'st2', defId: 'dino_ptera', star: 1, location: 'board', col: 1, row: 6, benchIndex: -1, items: [] }, // dino + holy
      { uid: 'st3', defId: 'ocean_stonefish', star: 1, location: 'board', col: 2, row: 6, benchIndex: -1, items: [] }, // ocean + poison
      { uid: 'st4', defId: 'ocean_turtle', star: 1, location: 'board', col: 3, row: 6, benchIndex: -1, items: [] }, // ocean + holy
    ];
    expect(sSolo.checkMonsterUnlocks()).toEqual(['monster_insectoid']);

    // 6. Combat skill smoke test for all 3 9G monsters preserving 1-unit-per-hex
    const sim9 = new CombatSimulator(
      [{
        side: 0,
        units: [
          { uid: 'm9_golem', defId: 'monster_stone_golem', star: 3, location: 'board', col: 3, row: 5, benchIndex: -1, items: ['item_seraph_wings'] },
          { uid: 'm9_wolf', defId: 'monster_werewolf', star: 3, location: 'board', col: 4, row: 5, benchIndex: -1, items: ['item_seraph_wings'] },
          { uid: 'm9_insect', defId: 'monster_insectoid', star: 3, location: 'board', col: 5, row: 7, benchIndex: -1, items: ['item_seraph_wings'] },
        ],
        augments: [],
        emblemTrait: null,
        pactBonusRounds: 0,
      }],
      generateEnemyWave(20, 2, new SeededRng(9191)),
      { seed: 9192 }
    );
    const castIds = new Set<string>();
    let guard = 0;
    while (!sim9.finished && guard++ < 500) {
      sim9.step(0.1);
      expect(sim9.verifySingleUnitPerHex()).toBe(true);
      for (const ev of sim9.getSnapshot().events) {
        if (ev.type === 'cast_skill' && ev.defId.startsWith('monster_')) castIds.add(ev.defId);
      }
    }
    expect(castIds.size).toBe(3);
    expect(sim9.result?.winnerSide).toBe(0);
    sim9.dispose();
  });

  it('computes Joint Co-op Traits (2 P1 Dinos + 2 P2 Dinos => Tier 2 / 4 Dinos) and buffs BOTH P1 and P2 units', () => {
    const p1Units: OwnedUnit[] = [
      { uid: 'p1_d1', defId: 'dino_raptor', star: 1, location: 'board', col: 1, row: 6, benchIndex: -1, items: [] },
      { uid: 'p1_d2', defId: 'dino_dilo', star: 1, location: 'board', col: 2, row: 6, benchIndex: -1, items: [] },
    ];
    const p2Units: OwnedUnit[] = [
      { uid: 'p2_d3', defId: 'dino_trike', star: 1, location: 'board', col: 6, row: 6, benchIndex: -1, items: [] },
      { uid: 'p2_d4', defId: 'dino_spino', star: 1, location: 'board', col: 7, row: 6, benchIndex: -1, items: [] },
    ];

    const joint = countBoardTraits([...p1Units, ...p2Units], null);
    const dinoJoint = joint.find((t) => t.id === 'dino');
    expect(dinoJoint?.count).toBe(4);
    expect(dinoJoint?.tier).toBe(2);

    // Run CombatSimulator past t = 4.0s (Dino Roar!) and verify BOTH P1 and P2 units receive Tier-2 (+21% MaxHP) buff!
    const sim = new CombatSimulator(
      [
        { side: 0, units: p1Units, augments: [], emblemTrait: null, pactBonusRounds: 0 },
        { side: 1, units: p2Units, augments: [], emblemTrait: null, pactBonusRounds: 0 },
      ],
      {
        level: 5,
        playerCount: 2,
        isBoss: false,
        isFinalBoss: false,
        title: 'Target Dummy',
        themeTraits: ['plains'],
        hpMult: 4,
        adMult: 0.1,
        units: [{ uid: 'dummy', defId: 'plains_hippo', star: 3, col: 4, row: 0, isBoss: false, hpMult: 5, adMult: 0.1, items: [] }],
      },
      { seed: 404 }
    );

    const before = sim.getSnapshot().units;
    const p1BeforeMaxHp = before.find((u) => u[0].includes('p1_d2'))![11];
    const p2BeforeMaxHp = before.find((u) => u[0].includes('p2_d4'))![11];

    for (let i = 0; i < 42 && !sim.finished; i++) sim.step(0.1);

    const after = sim.getSnapshot().units;
    const p1AfterMaxHp = after.find((u) => u[0].includes('p1_d2'))![11];
    const p2AfterMaxHp = after.find((u) => u[0].includes('p2_d4'))![11];

    // Tier 2 (4 Dinos) adds +21% MaxHP (whereas Tier 1 / 2 Dinos would only add +12.5%)
    expect(p1AfterMaxHp / p1BeforeMaxHp).toBeGreaterThan(1.19);
    expect(p2AfterMaxHp / p2BeforeMaxHp).toBeGreaterThan(1.19);
    sim.dispose();
  });
});

describe('No Premature Combat End, Resolution Beat, Timings & Combat Shop', () => {
  it('enforces PREP=25s, ROUND_RESULT=2.2s, OVERTIME=42s, COMBAT_MAX=65s and transitions through round_result beat', () => {
    expect(PREP_DURATION_SEC).toBe(25);
    expect(ROUND_RESULT_SEC).toBe(2.2);
    expect(OVERTIME_START_SEC).toBe(42);
    expect(COMBAT_MAX_SEC).toBe(65);

    const s = new GameSession('BEAT01', 'solo', 55);
    s.startMatch('mod_balanced');
    s.enterPrepPhase();
    expect(s.phaseDurationSec).toBe(25);

    s.players[0].units = [
      { uid: 'hero', defId: 'apex_giganoto', star: 3, location: 'board', col: 4, row: 5, benchIndex: -1, items: [] },
    ];
    s.startCombat();
    expect(s.phase).toBe('combat');
    let guard = 0;
    while (s.phase === 'combat' && guard++ < 700) {
      s.stepCombat();
    }
    expect(s.phase).toBe('round_result');
    expect(s.phaseDurationSec).toBe(2.2);
    expect(s.lastRoundSummary?.endReason).toBe('enemies_eliminated');

    s.advanceAfterRoundResult();
    expect(s.phase).toBe('prep');
  });

  it('NEVER ends combat early in Co-op when P1 dies while P2 still has an alive unit fighting', () => {
    // P1 fields a fragile 1★ 1G unit right in front of a strong enemy; P2 fields a tanky 3★ unit in back!
    const sim = new CombatSimulator(
      [
        {
          side: 0,
          units: [{ uid: 'p1_fragile', defId: 'bfly_swallow', star: 1, location: 'board', col: 4, row: 5, benchIndex: -1, items: [] }],
          augments: [],
          emblemTrait: null,
          pactBonusRounds: 0,
        },
        {
          side: 1,
          units: [{ uid: 'p2_tank', defId: 'apex_woolly_rhino', star: 3, location: 'board', col: 8, row: 9, benchIndex: -1, items: [] }],
          augments: [],
          emblemTrait: null,
          pactBonusRounds: 0,
        },
      ],
      {
        level: 10,
        playerCount: 2,
        isBoss: false,
        isFinalBoss: false,
        title: 'Test Co-op Survival',
        themeTraits: ['dino'],
        hpMult: 1,
        adMult: 1,
        units: [
          { uid: 'e_killer', defId: 'dino_trex', star: 2, col: 4, row: 4, isBoss: false, hpMult: 1.4, adMult: 2.2, items: [] },
        ],
      },
      { seed: 808 }
    );

    let sawP1DeadWhileP2AliveAndNotFinished = false;
    let guard = 0;
    while (!sim.finished && guard++ < 700) {
      sim.step(0.1);
      const snap = sim.getSnapshot();
      const p1Alive = snap.units.some((u) => u[2] === 0 && u[10] > 0);
      const p2Alive = snap.units.some((u) => u[2] === 1 && u[10] > 0);
      const eAlive = snap.units.some((u) => u[1] === 1 && u[10] > 0);
      if (!p1Alive && p2Alive && eAlive) {
        expect(sim.finished).toBe(false);
        sawP1DeadWhileP2AliveAndNotFinished = true;
      }
    }
    expect(sawP1DeadWhileP2AliveAndNotFinished).toBe(true);
    expect(sim.finished).toBe(true);
    expect(sim.result?.winnerSide).toBe(0); // P2's 3★ Woolly Rhino wins the fight for the whole team!
    sim.dispose();
  });

  it('NEVER ends combat early while an ally Phoenix is reviving or a pendingSpawn is queued', () => {
    const sim = new CombatSimulator(
      [
        {
          side: 0,
          units: [{ uid: 'phx', defId: 'sky_phoenix', star: 1, location: 'board', col: 4, row: 5, benchIndex: -1, items: [] }],
          augments: [],
          emblemTrait: null,
          pactBonusRounds: 0,
        },
      ],
      {
        level: 10,
        playerCount: 1,
        isBoss: false,
        isFinalBoss: false,
        title: 'Revive Guard',
        themeTraits: ['dino'],
        hpMult: 1,
        adMult: 1,
        units: [
          { uid: 'e1', defId: 'apex_giganoto', star: 3, col: 4, row: 4, isBoss: false, hpMult: 2, adMult: 4, items: [] },
        ],
      },
      { seed: 99 }
    );
    sim.queuePendingSpawn({ team: 0, ownerSide: 0, summonId: 'summon_wolf', col: 2, row: 8, delay: 3.0 });

    let sawZeroHpAllyWithNotFinished = false;
    for (let i = 0; i < 45 && !sim.finished; i++) {
      sim.step(0.1);
      const snap = sim.getSnapshot();
      const visibleAllyAlive = snap.units.some((u) => u[1] === 0 && u[10] > 0);
      if (!visibleAllyAlive) {
        expect(sim.finished).toBe(false);
        sawZeroHpAllyWithNotFinished = true;
      }
    }
    expect(sawZeroHpAllyWithNotFinished).toBe(true);
    sim.dispose();
  });

  it('allows buy, roll, buy_xp, bench sell, bench swap & bench merge during combat, while locking board units', () => {
    const s = new GameSession('COMB01', 'coop', 101);
    s.startMatch('mod_balanced');
    s.enterPrepPhase();
    s.players[0].gold = 60;
    s.players[1].gold = 60;

    s.players[0].units = [
      { uid: 'b_fill_1', defId: 'ocean_stonefish', star: 1, location: 'board', col: 1, row: 6, benchIndex: -1, items: [] },
      { uid: 'b_fill_2', defId: 'ocean_turtle', star: 1, location: 'board', col: 2, row: 6, benchIndex: -1, items: [] },
      { uid: 'b_fill_3', defId: 'plains_skunk', star: 1, location: 'board', col: 3, row: 6, benchIndex: -1, items: [] },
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
    expect(s.moveUnit(0, mergedUid, 'bench', undefined, undefined, 13).ok).toBe(true);
    expect(s.getBenchUnits(0)[0].benchIndex).toBe(13);
    expect(BENCH_SIZE).toBe(14);

    expect(s.moveUnit(0, boardUid, 'bench', undefined, undefined, 0).ok).toBe(false);
    expect(s.moveUnit(0, mergedUid, 'board', 1, 6).ok).toBe(false);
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

describe('Enemy & Boss Wave Invariants (<= 28 Slots Co-op / <= 16 Solo, Unique 3★) & Final Boss Level 25 + Endless 26+', () => {
  it('guarantees totalEnemySlots <= 28 (Co-op) / <= 16 (Solo) and ZERO duplicate 3★ species across Lv 1..40 (5 seeds)', () => {
    for (const seedBase of [100, 200, 300, 400, 500]) {
      for (const playerCount of [1, 2] as const) {
        const cap = playerCount === 2 ? ENEMY_MAX_SLOTS_COOP : ENEMY_MAX_SLOTS_SOLO;
        for (let lv = 1; lv <= 40; lv++) {
          const rng = new SeededRng(seedBase + lv * 31 + playerCount * 7);
          const wave = generateEnemyWave(lv, playerCount, rng);
          const totalSlots = calcWaveTotalSlots(wave.units);
          expect(totalSlots, `Lv ${lv} (${playerCount}P) exceeded slot cap ${cap}: ${totalSlots}`).toBeLessThanOrEqual(cap);
          expect(totalSlots).toBeGreaterThanOrEqual(2);

          // Every enemy unit sits in upper half row 0..4, col 0..9
          for (const u of wave.units) {
            expect(isEnemyPrepHex(u.col, u.row), `Enemy hex (${u.col},${u.row}) invalid at Lv ${lv}`).toBe(true);
          }

          // Strict unique 3★ species invariant
          const star3Counts = new Map<string, number>();
          for (const u of wave.units) {
            if (u.star === 3) {
              star3Counts.set(u.defId, (star3Counts.get(u.defId) ?? 0) + 1);
            }
          }
          for (const [defId, cnt] of star3Counts.entries()) {
            expect(cnt, `Duplicate 3★ enemy ${defId} (${cnt}x) at Lv ${lv} (${playerCount}P)`).toBe(1);
          }
        }
      }
    }
  });

  it('builds Level 25 Final Boss properly, enters victory_final on clear, and unlocks Endless Level 26+', () => {
    const rng = new SeededRng(2525);
    const w25 = generateEnemyWave(FINAL_BOSS_LEVEL, 2, rng);
    expect(w25.isBoss).toBe(true);
    expect(w25.isFinalBoss).toBe(true);
    expect(calcWaveTotalSlots(w25.units)).toBe(28);
    const boss = w25.units.find((u) => u.isBoss)!;
    expect(boss).toBeDefined();
    expect(boss.defId).toBe('apex_giganoto');
    expect(BEAST_DEFS[boss.defId].cost).toBe(7);
    expect(boss.star).toBe(3);
    expect(boss.items.length).toBe(3);

    // Verify victory_final -> continueEndless() -> Level 26
    const s = new GameSession('LV25FIN', 'coop', 2500);
    s.startMatch('mod_balanced');
    s.level = FINAL_BOSS_LEVEL;
    s.phase = 'combat';
    s.combatSim = {
      result: {
        winnerSide: 0,
        endReason: 'enemies_eliminated',
        durationSec: 28,
        survivingAllies: 8,
        survivingEnemies: 0,
        bossAlive: false,
        bossSlain: true,
        damageMeter: [],
      },
      dispose: () => {},
    } as unknown as CombatSimulator;
    s.resolveCombatEnd();
    expect(s.phase).toBe('round_result');
    s.advanceAfterRoundResult();
    expect(s.phase).toBe('victory_final');
    expect(s.matchSummary?.victoryFinal).toBe(true);

    expect(s.continueEndless()).toBe(true);
    expect(s.level).toBe(26);
    expect(s.endlessUnlocked).toBe(true);
    expect(s.phase).toBe('prep');
  });
});

describe('Item Fusion Matrix, 3★ Spike, Gentle HP Loss, Section 8 Features & Server/UI Checks', () => {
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
    expect(s.players[0].items.length).toBe(2);

    for (let lv = 1; lv <= 15; lv++) {
      s.level = lv;
      s.phase = 'combat';
      s.combatSim = {
        result: {
          winnerSide: 0,
          endReason: 'enemies_eliminated',
          durationSec: 22,
          survivingAllies: 3,
          survivingEnemies: 0,
          bossAlive: false,
          bossSlain: lv % 5 === 0,
          damageMeter: [],
        },
        dispose: () => {},
      } as unknown as CombatSimulator;
      s.resolveCombatEnd();
      s.advanceAfterRoundResult();
    }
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
        units: [{ uid: 'hero3', defId: 'jungle_tiger', star: 3, location: 'board', col: 4, row: 5, benchIndex: -1, items: [] }],
        augments: [],
        emblemTrait: null,
        pactBonusRounds: 0,
      }],
      {
        level: 5,
        playerCount: 1,
        isBoss: false,
        isFinalBoss: false,
        title: '3x1★ test',
        themeTraits: ['jungle'],
        hpMult: 1,
        adMult: 1,
        units: [
          { uid: 'e1', defId: 'jungle_tiger', star: 1, col: 3, row: 4, isBoss: false, hpMult: 1, adMult: 1, items: [] },
          { uid: 'e2', defId: 'jungle_tiger', star: 1, col: 4, row: 4, isBoss: false, hpMult: 1, adMult: 1, items: [] },
          { uid: 'e3', defId: 'jungle_tiger', star: 1, col: 5, row: 4, isBoss: false, hpMult: 1, adMult: 1, items: [] },
        ],
      },
      { seed: 303 }
    );
    let guard = 0;
    while (!sim.finished && guard++ < 600) sim.step(0.1);
    expect(sim.result?.winnerSide).toBe(0);
    sim.dispose();
  });

  it('supports Section 8 upgrades: Co-op Hex Ping, 7G Apex Arrival, Joint Max-Trait Resonance & Fury Spire Hex', () => {
    const s = new GameSession('SEC8', 'coop', 888);
    s.startMatch('mod_balanced');
    s.enterPrepPhase();
    s.players[0].gold = 50;
    s.players[0].level = 12;
    s.players[1].level = 12;

    // 1. Tactical Hex Ping
    expect(s.pingHex(0, 4, 2)).toBe(true);
    let evs = s.drainEvents();
    expect(evs.some((e) => e.type === 'hex_ping' && e.col === 4 && e.row === 2)).toBe(true);

    // 2. 7G Apex Arrival event on buy
    s.players[0].shop[0] = { defId: 'apex_giganoto', bought: false };
    expect(s.buyShopSlot(0, 0).ok).toBe(true);
    evs = s.drainEvents();
    expect(evs.some((e) => e.type === 'apex_arrival' && e.defId === 'apex_giganoto' && e.isTwoSlot)).toBe(true);

    // 3. Joint Max-Trait (6/6) Resonance event across P1 + P2
    s.players[0].units = [
      { uid: 'd1', defId: 'dino_raptor', star: 1, location: 'board', col: 0, row: 6, benchIndex: -1, items: [] },
      { uid: 'd2', defId: 'dino_dilo', star: 1, location: 'board', col: 1, row: 6, benchIndex: -1, items: [] },
      { uid: 'd3', defId: 'dino_trike', star: 1, location: 'board', col: 2, row: 6, benchIndex: -1, items: [] },
    ];
    s.players[1].units = [
      { uid: 'd4', defId: 'dino_ptera', star: 1, location: 'board', col: 5, row: 6, benchIndex: -1, items: [] },
      { uid: 'd5', defId: 'dino_spino', star: 1, location: 'board', col: 6, row: 6, benchIndex: -1, items: [] },
      { uid: 'd6', defId: 'dino_trex', star: 1, location: 'bench', col: 5, row: 6, benchIndex: 0, items: [] },
    ];
    expect(s.moveUnit(1, 'd6', 'board', 7, 6).ok).toBe(true);
    evs = s.drainEvents();
    expect(evs.some((e) => e.type === 'team_synergy_max' && e.traitId === 'dino')).toBe(true);

    // 4. Bastion & Fury Spire Elemental Hexes in CombatSimulator
    const sim = new CombatSimulator(
      [{
        side: 0,
        units: [
          { uid: 'eh1', defId: 'dino_raptor', star: 1, location: 'board', col: 6, row: 5, benchIndex: -1, items: [] },
          { uid: 'eh2', defId: 'dino_dilo', star: 1, location: 'board', col: 3, row: 7, benchIndex: -1, items: [] },
        ],
        augments: [],
        emblemTrait: null,
        pactBonusRounds: 0,
      }],
      {
        level: 1, playerCount: 1, isBoss: false, isFinalBoss: false, title: 'T', themeTraits: ['dino'], hpMult: 1, adMult: 1,
        units: [{ uid: 'e1', defId: 'dino_raptor', star: 1, col: 6, row: 1, isBoss: false, hpMult: 1, adMult: 1, items: [] }],
      },
      {
        seed: 88,
        elementalHexes: [
          { col: 6, row: 5, kind: 'bastion' },
          { col: 3, row: 7, kind: 'fury_spire' },
        ],
      }
    );
    const allyBastion = sim.getSnapshot().units.find((u) => u[0].includes('eh1'))!;
    expect(allyBastion[12]).toBeGreaterThan(0);
    sim.dispose();
  });

  it('caps gentle HP loss at 5/7/9 HP, heals +3 HP on Boss kill, and keeps core math intact', () => {
    expect(START_HP).toBe(100);
    expect(BOSS_WIN_HEAL_HP).toBe(3);
    expect(calcCoopLossDamage(1, 10, false)).toBe(5);
    expect(calcCoopLossDamage(10, 8, true)).toBe(5);
    expect(calcCoopLossDamage(11, 10, true)).toBe(7);
    expect(calcCoopLossDamage(20, 10, true)).toBe(7);
    expect(calcCoopLossDamage(21, 12, true)).toBe(9);
    expect(calcCoopLossDamage(3, 1, false)).toBe(2);

    expect(Object.keys(AUGMENT_DEFS).length).toBe(15);
    expect(ALL_ARENA_MODIFIER_IDS.length).toBe(6);
    expect(combineSigils('sigil_fire', 'sigil_ice')).toBe('item_frostfire_blades');
    expect(combineSigils('sigil_fire', 'sigil_fire')).toBe('item_inferno_greatsword');
    expect(getElementCounterMultiplier('fire', 'poison')).toBeCloseTo(1.12);
    expect(computeDamage({ raw: 200, kind: 'physical', targetArmor: 100, targetMr: 0 }).finalDamage).toBe(100);
    expect(ALL_ORIGINS.length).toBe(7);
    expect(ALL_ELEMENTS.length).toBe(6);
    expect(ITEM_DEFS['item_frostfire_blades'].isCombined).toBe(true);

    for (const tid of [...ALL_ORIGINS, ...ALL_ELEMENTS]) {
      const td = ALL_TRAITS[tid];
      expect(td.name.trim().length).toBeGreaterThan(0);
      expect(td.shortName.trim().length).toBeGreaterThan(0);
      expect(td.icon in ICON_DEFS).toBe(true);
    }
    for (const iid of [...SIGIL_IDS, ...COMBINED_ITEM_IDS]) {
      const id = ITEM_DEFS[iid];
      expect(id.name.trim().length).toBeGreaterThan(0);
      expect(id.shortName.trim().length).toBeGreaterThan(0);
      expect(id.icon in ICON_DEFS).toBe(true);
    }
  });

  it('RoomManager enforces 20-room cap, GC cleanup, and healthy /healthz payload with activeTimers', () => {
    const rm = new RoomManager(20);
    for (let i = 0; i < 20; i++) expect(rm.createRoom('coop')).not.toBeNull();
    expect(rm.createRoom('coop')).toBeNull();

    const first = Array.from(rm.rooms.values())[0];
    first.emptySince = Date.now() - 70_000;
    expect(rm.sweep()).toBe(1);
    expect(rm.rooms.size).toBe(19);

    const health = createHealthPayload(rm.rooms.size, rm.getActiveTimerCount());
    expect(health.ok).toBe(true);
    expect(health.rooms).toBe(19);
    expect(health.activeTimers).toBeGreaterThanOrEqual(1);
    expect(health.memMB).toBeGreaterThan(0);

    rm.disposeAll();
    expect(rm.rooms.size).toBe(0);
    expect(rm.getActiveTimerCount()).toBe(0);
  });

  it('constructs & disposes ArenaScene (100 hexes) and Vfx3DEngine cleanly', () => {
    const arena = new ArenaScene();
    arena.refreshHexColors('coop', 'prep', [
      { col: 2, row: 6, kind: 'ember' },
      { col: 5, row: 5, kind: 'bastion' },
      { col: 8, row: 8, kind: 'mana_well' },
      { col: 3, row: 7, kind: 'fury_spire' },
    ]);
    arena.setRangeHexes({ col: 4, row: 6 }, 2);
    arena.setValidDropHexes(true, 0, 'coop');
    arena.spawnPing(4, 2, 0);
    arena.setSynergyLines({ x: 0, z: 0 }, [{ x: 1.5, z: 2, color: '#22d3ee' }]);
    arena.update(0.016, 1000);

    const vfx = new Vfx3DEngine();
    vfx.update(0.016);
    expect(arena.group.children.length).toBeGreaterThan(0);
    expect(vfx.group.children.length).toBeGreaterThan(0);

    arena.dispose();
    vfx.dispose();
    expect(arena.group.children.length).toBe(0);
    expect(vfx.group.children.length).toBe(0);
  });

  it('upgrades a lobby room via create_coop, lets P2 join, and starts Co-op when both ready', () => {
    const rm = new RoomManager(10);
    const room = rm.createRoom('solo', 'COOP99')!;
    const makeMockWs = () => ({ readyState: 1, send: () => {}, close: () => {}, removeAllListeners: () => {} }) as never;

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

    useGameStore.getState().setRoomState(null);
    const n1 = selectShopBarSlice(useGameStore.getState());
    const n2 = selectShopBarSlice(useGameStore.getState());
    for (const k of Object.keys(n1) as Array<keyof typeof n1>) {
      expect(Object.is(n1[k], n2[k]), `Unstable null selector key: ${String(k)}`).toBe(true);
    }
  });
});
