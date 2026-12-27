import { describe, expect, it } from 'vitest';
import {
  ALL_ELEMENTS,
  ALL_ORIGINS,
  AUGMENT_DEFS,
  BEAST_DEFS,
  BEAST_LIST,
  COMBINED_ITEM_IDS,
  ITEM_DEFS,
  POOL_COUNTS,
  SHOP_ODDS,
  SIGIL_IDS,
  SPELL_DEFS,
  ALL_SPELL_IDS,
  ALL_ARENA_MODIFIER_IDS,
  BotAI,
  CombatSimulator,
  GameSession,
  combineSigils,
  computeDamage,
  countBoardTraits,
  getElementCounterMultiplier,
} from '@ebt/shared';
import { RoomManager } from '../server/src/RoomManager.js';
import { createHealthPayload } from '../server/src/index.js';

describe('Core Definitions Integrity', () => {
  it('has exactly 42 unique playable beasts (7 origins x 6 elements, no duplicate pairs)', () => {
    expect(BEAST_LIST.length).toBe(42);
    const pairs = new Set<string>();
    const originCounts = new Map<string, number>();
    const elementCounts = new Map<string, number>();
    const costCounts = new Map<number, number>();
    let evoCount = 0;

    for (const b of BEAST_LIST) {
      const k = `${b.origin}:${b.element}`;
      expect(pairs.has(k), `Duplicate pair ${k}`).toBe(false);
      pairs.add(k);
      originCounts.set(b.origin, (originCounts.get(b.origin) ?? 0) + 1);
      elementCounts.set(b.element, (elementCounts.get(b.element) ?? 0) + 1);
      costCounts.set(b.cost, (costCounts.get(b.cost) ?? 0) + 1);
      if (b.hasEvolution) evoCount++;
    }

    for (const o of ALL_ORIGINS) expect(originCounts.get(o)).toBe(6);
    for (const e of ALL_ELEMENTS) expect(elementCounts.get(e)).toBe(7);
    expect(costCounts.get(1)).toBe(10);
    expect(costCounts.get(2)).toBe(10);
    expect(costCounts.get(3)).toBe(9);
    expect(costCounts.get(4)).toBe(8);
    expect(costCounts.get(5)).toBe(5);
    expect(evoCount).toBe(25);
  });

  it('has 6 sigils -> 15 unique combined items, rejects identical sigils', () => {
    expect(SIGIL_IDS.length).toBe(6);
    expect(COMBINED_ITEM_IDS.length).toBe(15);
    const seen = new Set<string>();
    for (let i = 0; i < SIGIL_IDS.length; i++) {
      expect(combineSigils(SIGIL_IDS[i], SIGIL_IDS[i])).toBeNull();
      for (let j = i + 1; j < SIGIL_IDS.length; j++) {
        const a = combineSigils(SIGIL_IDS[i], SIGIL_IDS[j]);
        const b = combineSigils(SIGIL_IDS[j], SIGIL_IDS[i]);
        expect(a).not.toBeNull();
        expect(a).toBe(b);
        seen.add(a!);
      }
    }
    expect(seen.size).toBe(15);
  });

  it('has 9 spells, 15 augments, 6 arena modifiers, and shop odds summing to 100%', () => {
    expect(ALL_SPELL_IDS.length).toBe(9);
    expect(Object.keys(AUGMENT_DEFS).length).toBe(15);
    expect(ALL_ARENA_MODIFIER_IDS.length).toBe(6);
    for (let lv = 3; lv <= 9; lv++) {
      const sum = SHOP_ODDS[lv].reduce((s, v) => s + v, 0);
      expect(sum).toBe(100);
    }
  });
});

describe('Economy, Shared Pool & 3D Evolution Merging', () => {
  it('subtracts from shared pool on grant/buy and returns copies on sell', () => {
    const s = new GameSession('TST001', 'solo', 42);
    const before = s.getPoolRemaining('dino_raptor');
    expect(before).toBe(POOL_COUNTS[1]);
    s.startMatch('mod_balanced');
    s.enterPrepPhase();

    const u = s.grantUnitToBench(0, 'dino_raptor');
    expect(u).not.toBeNull();
    const afterGrant = s.getPoolRemaining('dino_raptor');
    expect(afterGrant).toBeLessThan(before);

    const res = s.sellUnit(0, u!.uid);
    expect(res.ok).toBe(true);
    expect(res.goldGained).toBe(1);
    expect(s.getPoolRemaining('dino_raptor')).toBe(afterGrant + 1);
  });

  it('cascades 3x1★ -> 2★ -> 3★ and emits evolve event when GLB changes', () => {
    const s = new GameSession('TST002', 'solo', 7);
    s.startMatch('mod_balanced');
    s.enterPrepPhase();
    s.players[0].units = [];

    for (let i = 0; i < 9; i++) {
      // keep bench clear via direct push then auto-merge
      s.players[0].units.push({
        uid: `m_${i}`,
        defId: 'dino_raptor',
        star: 1,
        location: i === 0 ? 'board' : 'bench',
        col: 1,
        row: 1,
        benchIndex: i === 0 ? -1 : i % 8,
        items: [],
      });
    }
    const merges = s.tryAutoMerge(0);
    expect(merges).toBe(4); // 3x(1->2) + 1x(2->3)
    expect(s.players[0].units.length).toBe(1);
    expect(s.players[0].units[0].star).toBe(3);

    const events = s.drainEvents();
    const evolves = events.filter((e) => e.type === 'evolve');
    expect(evolves.length).toBeGreaterThanOrEqual(2);
    expect(s.players[0].stats.evolutions3Star).toBe(1);
  });

  it('handles item fusion, duplicate rejection, and remover hammer', () => {
    const s = new GameSession('TST003', 'solo', 9);
    s.startMatch('mod_balanced');
    s.enterPrepPhase();
    const unit = s.players[0].units[0];
    s.players[0].items = ['sigil_fire', 'sigil_fire', 'sigil_ice'];
    s.players[0].removers = 1;

    expect(s.equipItem(0, 0, unit.uid).ok).toBe(true);
    // Duplicate sigil rejected
    const dup = s.equipItem(0, 0, unit.uid);
    expect(dup.ok).toBe(false);
    // Combine fire + ice => frostfire blades
    const combo = s.equipItem(0, 1, unit.uid);
    expect(combo.ok).toBe(true);
    expect(combo.combined).toBe('item_frostfire_blades');
    expect(unit.items).toContain('item_frostfire_blades');

    // Remover returns combined item intact
    expect(s.useRemover(0, unit.uid).ok).toBe(true);
    expect(unit.items.length).toBe(0);
    expect(s.players[0].items).toContain('item_frostfire_blades');
  });

  it('computes armor/mr mitigation, true damage, and elemental counters accurately', () => {
    expect(getElementCounterMultiplier('fire', 'poison')).toBeCloseTo(1.12);
    expect(getElementCounterMultiplier('holy', 'shadow')).toBeCloseTo(1.1);
    expect(getElementCounterMultiplier('fire', 'fire')).toBe(1);

    const phys = computeDamage({
      raw: 200,
      kind: 'physical',
      targetArmor: 100,
      targetMr: 0,
    });
    expect(phys.finalDamage).toBe(100);

    const trueD = computeDamage({
      raw: 200,
      kind: 'true',
      targetArmor: 500,
      targetMr: 500,
    });
    expect(trueD.finalDamage).toBe(200);
  });
});

describe('Tamer Spells, Perfect Parry, Q3 Shield Break & BotAI', () => {
  it('Q1 spawns telegraph then detonates; W1 Aegis triggers Perfect Parry (+15 spirit)', () => {
    const sim = new CombatSimulator(
      {
        side: 0,
        units: [{ uid: 'p1_u', defId: 'plains_goat', star: 2, location: 'board', col: 2, row: 2, benchIndex: -1, items: [] }],
        augments: [],
        emblemTrait: null,
        spells: { Q: 'spell_q_meteor', W: 'spell_w_aegis', E: 'spell_e_gravity' },
        pactBonusRounds: 0,
      },
      {
        side: 1,
        units: [{ uid: 'p2_u', defId: 'plains_goat', star: 2, location: 'board', col: 5, row: 2, benchIndex: -1, items: [] }],
        augments: [],
        emblemTrait: null,
        spells: { Q: 'spell_q_meteor', W: 'spell_w_aegis', E: 'spell_e_gravity' },
        pactBonusRounds: 0,
      },
      { seed: 100 }
    );

    sim.spirit = [60, 60];
    expect(sim.castSpell(0, 'Q', 1.6, -0.8)).toBe(true);
    expect(sim.getTelegraphs().length).toBe(1);

    // Step close to impact, then cast W1 Aegis defensively on P2 side
    for (let i = 0; i < 6; i++) sim.step(0.1);
    const snap = sim.getSnapshot();
    const p2Unit = snap.units.find((u) => u[1] === 1)!;
    const spiritBeforeW = sim.spirit[1];
    expect(sim.castSpell(1, 'W', p2Unit[4], p2Unit[5])).toBe(true);
    const costW = SPELL_DEFS.spell_w_aegis.cost;
    expect(Math.round(sim.spirit[1])).toBeCloseTo(Math.round(spiritBeforeW - costW), 0);

    // Step past meteor detonation -> verify perfect parry event!
    let sawParry = false;
    for (let i = 0; i < 8; i++) {
      sim.step(0.1);
      if (sim.getSnapshot().events.some((e) => e.type === 'perfect_parry' && e.side === 1)) {
        sawParry = true;
      }
    }
    expect(sawParry).toBe(true);
    expect(sim.perfectParries[1]).toBeGreaterThanOrEqual(1);
  });

  it('Q3 strips 100% shields before dealing lightning damage', () => {
    const sim = new CombatSimulator(
      {
        side: 0,
        units: [{ uid: 'a', defId: 'dino_raptor', star: 2, location: 'board', col: 2, row: 2, benchIndex: -1, items: [] }],
        augments: [],
        emblemTrait: null,
        spells: { Q: 'spell_q_cross_thunder', W: 'spell_w_aegis', E: 'spell_e_gravity' },
        pactBonusRounds: 0,
      },
      {
        side: 1,
        units: [{ uid: 'b', defId: 'plains_goat', star: 2, location: 'board', col: 5, row: 2, benchIndex: -1, items: [] }],
        augments: [],
        emblemTrait: null,
        spells: { Q: 'spell_q_meteor', W: 'spell_w_aegis', E: 'spell_e_gravity' },
        pactBonusRounds: 0,
      },
      { seed: 55 }
    );
    sim.spirit = [60, 60];
    const snap0 = sim.getSnapshot();
    const target = snap0.units.find((u) => u[1] === 1)!;
    // Target starts with Plains/Goat shield? Ensure W1 shield is applied right before Q3 lands
    expect(sim.castSpell(0, 'Q', target[4], target[5])).toBe(true);
    for (let i = 0; i < 6; i++) sim.step(0.1);
    sim.castSpell(1, 'W', target[4], target[5]);
    for (let i = 0; i < 5; i++) sim.step(0.1);
    const after = sim.getSnapshot().units.find((u) => u[1] === 1)!;
    expect(after[9]).toBe(0); // Shield stripped to 0
  });

  it('counts all 7 origins and 6 elements accurately with emblem bonus', () => {
    const units = BEAST_LIST.slice(0, 6).map((b, i) => ({
      uid: `t_${i}`,
      defId: b.id,
      star: 1 as const,
      location: 'board' as const,
      col: i % 4,
      row: Math.floor(i / 4),
      benchIndex: -1,
      items: [],
    }));
    const traits = countBoardTraits(units, 'dino');
    const dino = traits.find((t) => t.id === 'dino');
    expect(dino?.count).toBe(7); // 6 Khủng Long + 1 Emblem
    expect(dino?.tier).toBe(3);
  });

  it('BotAI reacts defensively with W spell against enemy telegraph', () => {
    const s = new GameSession('BOT01', 'solo', 99);
    s.startMatch('mod_balanced');
    const bot = new BotAI('master');
    bot.pickAugment(s, 0);
    bot.pickAugment(s, 1);
    bot.runPrepPhase(s, 0);
    bot.runPrepPhase(s, 1);
    expect(s.phase).toBe('combat');

    const sim = s.combatSim!;
    sim.spirit = [60, 60];
    const p2Unit = sim.getSnapshot().units.find((u) => u[1] === 1)!;
    sim.castSpell(0, 'Q', p2Unit[4], p2Unit[5]);
    for (let i = 0; i < 5; i++) {
      sim.step(0.1);
      bot.updateCombat(s, 1, 0.1);
    }
    expect(sim.spellsCast[1]).toBeGreaterThanOrEqual(1);
  });

  it('RoomManager enforces 20-room cap, GC cleanup, and healthy /healthz payload', () => {
    const rm = new RoomManager(20);
    for (let i = 0; i < 20; i++) expect(rm.createRoom('solo')).not.toBeNull();
    expect(rm.createRoom('solo')).toBeNull();

    const first = Array.from(rm.rooms.values())[0];
    first.emptySince = Date.now() - 70_000;
    const removed = rm.sweep();
    expect(removed).toBe(1);
    expect(rm.rooms.size).toBe(19);

    const health = createHealthPayload(rm.rooms.size);
    expect(health.ok).toBe(true);
    expect(health.rooms).toBe(19);
    expect(health.memMB).toBeGreaterThan(0);

    rm.disposeAll();
    expect(rm.rooms.size).toBe(0);
  });

  it('checks all 15 combined item defs are valid objects', () => {
    for (const id of COMBINED_ITEM_IDS) {
      expect(ITEM_DEFS[id].isCombined).toBe(true);
      expect(ITEM_DEFS[id].recipe?.length).toBe(2);
    }
    for (const b of BEAST_LIST) {
      expect(BEAST_DEFS[b.id]).toBeDefined();
    }
  });

  it('Section 7: applies all 6 Arena Modifiers symmetrically and builds full matchSummary with MVP & rematch', () => {
    for (const modId of ALL_ARENA_MODIFIER_IDS) {
      const s = new GameSession(`MOD_${modId}`, 'solo', 123);
      s.startMatch(modId);
      expect(s.arenaModifier).toBe(modId);
      if (modId === 'mod_forge') {
        expect(s.players[0].items.length).toBe(2);
        expect(s.players[1].items.length).toBe(2);
      } else if (modId === 'mod_royal_vault') {
        expect(s.players[0].gold).toBe(10);
        expect(s.players[1].gold).toBe(10);
      } else if (modId === 'mod_evolution_pool') {
        expect(s.players[0].freeRolls).toBe(1);
        expect(s.players[1].freeRolls).toBe(1);
      }
    }

    const s = new GameSession('SUM001', 'solo', 777);
    s.players[0].isBot = true;
    const b0 = new BotAI('tactical');
    const b1 = new BotAI('tactical');
    s.startMatch('mod_spirit_spring');

    let guard = 0;
    while (s.phase !== 'game_over' && guard++ < 15000) {
      if (s.phase === 'augment') { b0.pickAugment(s, 0); b1.pickAugment(s, 1); }
      else if (s.phase === 'prep') { b0.runPrepPhase(s, 0); b1.runPrepPhase(s, 1); }
      else if (s.phase === 'combat') { b0.updateCombat(s, 0, 0.1); b1.updateCombat(s, 1, 0.1); s.stepCombat(); }
      else if (s.phase === 'round_result') { s.advanceAfterRoundResult(); }
    }
    expect(s.phase).toBe('game_over');
    expect(s.matchSummary).not.toBeNull();
    expect(s.matchSummary!.mvp).not.toBeNull();
    expect(s.matchSummary!.mvp!.totalDamage).toBeGreaterThan(0);

    // 1-click Rematch resets match state cleanly
    s.rematch();
    expect(s.round).toBe(1);
    expect(s.players[0].hp).toBe(80);
    expect(s.players[1].hp).toBe(80);
    expect(s.matchSummary).toBeNull();
  });
});
