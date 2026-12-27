import { describe, expect, it } from 'vitest';
import {
  ALL_ELEMENTS,
  ALL_ORIGINS,
  ALL_SPELL_IDS,
  BEAST_LIST,
  BotAI,
  CombatSimulator,
  GameSession,
  SPELLS_BY_SLOT,
  type ElementId,
  type OriginId,
  type OwnedUnit,
  type SpellId,
  type SpellSlot,
} from '@ebt/shared';

function buildTraitSquad(origin: OriginId, element: ElementId, side: 0 | 1): OwnedUnit[] {
  const originUnits = BEAST_LIST.filter((b) => b.origin === origin).sort((a, b) => a.cost - b.cost);
  const elUnits = BEAST_LIST.filter((b) => b.element === element && b.origin !== origin).sort((a, b) => a.cost - b.cost);
  const picks = [...originUnits.slice(0, 4), ...elUnits.slice(0, 2)];

  return picks.map((b, i) => ({
    uid: `bal_${side}_${i}`,
    defId: b.id,
    star: (b.cost <= 2 ? 2 : 1) as 1 | 2,
    location: 'board',
    col: side === 0 ? (b.range <= 1 ? 3 : 1) : b.range <= 1 ? 4 : 6,
    row: i % 6,
    benchIndex: -1,
    items: i === 0 ? ['item_sunfire_aegis'] : i === 1 ? ['item_storm_rageblade'] : [],
  }));
}

describe('Auto-Battle Balance Simulation (200+ matches)', () => {
  it('keeps all 7 origins, 6 elements, 9 spells in 40%-60% win-rate and avg match 10.5-15.5 rounds', () => {
    const originWins = Object.fromEntries(ALL_ORIGINS.map((o) => [o, 0])) as Record<OriginId, number>;
    const originGames = Object.fromEntries(ALL_ORIGINS.map((o) => [o, 0])) as Record<OriginId, number>;
    const elWins = Object.fromEntries(ALL_ELEMENTS.map((e) => [e, 0])) as Record<ElementId, number>;
    const elGames = Object.fromEntries(ALL_ELEMENTS.map((e) => [e, 0])) as Record<ElementId, number>;
    const spellWins = Object.fromEntries(ALL_SPELL_IDS.map((s) => [s, 0])) as Record<SpellId, number>;
    const spellGames = Object.fromEntries(ALL_SPELL_IDS.map((s) => [s, 0])) as Record<SpellId, number>;

    let seed = 4200;
    for (let rep = 0; rep < 3; rep++) {
      for (let i = 0; i < ALL_ORIGINS.length; i++) {
        for (let j = i + 1; j < ALL_ORIGINS.length; j++) {
          for (let k = 0; k < ALL_ELEMENTS.length; k++) {
            const o1 = ALL_ORIGINS[i];
            const o2 = ALL_ORIGINS[j];
            const e1 = ALL_ELEMENTS[k];
            const e2 = ALL_ELEMENTS[(k + 2 + rep) % ALL_ELEMENTS.length];

            const sp1: Record<SpellSlot, SpellId> = {
              Q: SPELLS_BY_SLOT.Q[(i + k + rep) % 3],
              W: SPELLS_BY_SLOT.W[(j + k + rep) % 3],
              E: SPELLS_BY_SLOT.E[(i + j + rep) % 3],
            };
            const sp2: Record<SpellSlot, SpellId> = {
              Q: SPELLS_BY_SLOT.Q[(j + k + 1 + rep) % 3],
              W: SPELLS_BY_SLOT.W[(i + k + 1 + rep) % 3],
              E: SPELLS_BY_SLOT.E[(i + j + 1 + rep) % 3],
            };

            const sim = new CombatSimulator(
              { side: 0, units: buildTraitSquad(o1, e1, 0), augments: [], emblemTrait: null, spells: sp1, pactBonusRounds: 0 },
              { side: 1, units: buildTraitSquad(o2, e2, 1), augments: [], emblemTrait: null, spells: sp2, pactBonusRounds: 0 },
              { seed: seed++ }
            );

            let guard = 0;
            while (!sim.finished && guard++ < 400) {
              if (sim.t >= 3 && sim.canCastSpell(0, 'Q')) sim.castSpell(0, 'Q', 2.5, 0);
              if (sim.t >= 3 && sim.canCastSpell(1, 'Q')) sim.castSpell(1, 'Q', -2.5, 0);
              if (sim.t >= 3.5 && sim.canCastSpell(0, 'W')) sim.castSpell(0, 'W', -2.5, 0);
              if (sim.t >= 3.5 && sim.canCastSpell(1, 'W')) sim.castSpell(1, 'W', 2.5, 0);
              sim.step(0.1);
            }

            const w = sim.result?.winnerSide;
            originGames[o1]++; originGames[o2]++;
            elGames[e1]++; elGames[e2]++;
            for (const s of Object.values(sp1)) spellGames[s]++;
            for (const s of Object.values(sp2)) spellGames[s]++;

            if (w === 0) {
              originWins[o1]++; elWins[e1]++;
              for (const s of Object.values(sp1)) spellWins[s]++;
            } else if (w === 1) {
              originWins[o2]++; elWins[e2]++;
              for (const s of Object.values(sp2)) spellWins[s]++;
            } else {
              originWins[o1] += 0.5; originWins[o2] += 0.5;
              elWins[e1] += 0.5; elWins[e2] += 0.5;
              for (const s of Object.values(sp1)) spellWins[s] += 0.5;
              for (const s of Object.values(sp2)) spellWins[s] += 0.5;
            }
          }
        }
      }
    }

    const fullMatches = 210;
    let totalRounds = 0;
    for (let m = 0; m < fullMatches; m++) {
      const sess = new GameSession(`BAL_${m}`, 'solo', 7000 + m);
      sess.players[0].isBot = true;
      const bot0 = new BotAI('tactical', [ALL_ORIGINS[m % 7], ALL_ELEMENTS[m % 6]]);
      const bot1 = new BotAI('tactical', [ALL_ORIGINS[(m + 3) % 7], ALL_ELEMENTS[(m + 2) % 6]]);
      sess.startMatch();

      let loopGuard = 0;
      while (sess.phase !== 'game_over' && loopGuard++ < 15000) {
        if (sess.phase === 'augment') {
          bot0.pickAugment(sess, 0);
          bot1.pickAugment(sess, 1);
        } else if (sess.phase === 'prep') {
          bot0.runPrepPhase(sess, 0);
          bot1.runPrepPhase(sess, 1);
        } else if (sess.phase === 'combat') {
          bot0.updateCombat(sess, 0, 0.1);
          bot1.updateCombat(sess, 1, 0.1);
          sess.stepCombat();
        } else if (sess.phase === 'round_result') {
          sess.advanceAfterRoundResult();
        }
      }
      totalRounds += sess.round;
    }

    const avgRounds = +(totalRounds / fullMatches).toFixed(2);
    console.log('[BALANCE] avgRounds:', avgRounds);
    for (const o of ALL_ORIGINS) {
      const r = +(originWins[o] / originGames[o] * 100).toFixed(1);
      console.log(`  origin ${o}: ${r}%`);
      expect(r, `Origin ${o} out of balance: ${r}%`).toBeGreaterThanOrEqual(40);
      expect(r, `Origin ${o} out of balance: ${r}%`).toBeLessThanOrEqual(60);
    }
    for (const e of ALL_ELEMENTS) {
      const r = +(elWins[e] / elGames[e] * 100).toFixed(1);
      console.log(`  element ${e}: ${r}%`);
      expect(r, `Element ${e} out of balance: ${r}%`).toBeGreaterThanOrEqual(40);
      expect(r, `Element ${e} out of balance: ${r}%`).toBeLessThanOrEqual(60);
    }
    for (const sp of ALL_SPELL_IDS) {
      const r = +(spellWins[sp] / spellGames[sp] * 100).toFixed(1);
      console.log(`  spell ${sp}: ${r}%`);
      expect(r, `Spell ${sp} out of balance: ${r}%`).toBeGreaterThanOrEqual(40);
      expect(r, `Spell ${sp} out of balance: ${r}%`).toBeLessThanOrEqual(60);
    }
    expect(avgRounds).toBeGreaterThanOrEqual(10.5);
    expect(avgRounds).toBeLessThanOrEqual(15.5);
  });
});
