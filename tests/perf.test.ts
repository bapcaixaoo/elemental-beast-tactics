import { describe, expect, it } from 'vitest';
import { BEAST_LIST, CombatSimulator, type OwnedUnit } from '@ebt/shared';

function makeFullLv9Team(side: 0 | 1, offset: number): OwnedUnit[] {
  const picks = BEAST_LIST.slice(offset, offset + 9);
  return picks.map((b, i) => ({
    uid: `perf_${side}_${i}`,
    defId: b.id,
    star: (i < 3 ? 3 : 2) as 2 | 3,
    location: 'board',
    col: side === 0 ? (i % 4) : 4 + (i % 4),
    row: Math.min(5, Math.floor(i / 2)),
    benchIndex: -1,
    items: i === 0 ? ['item_storm_rageblade', 'item_tyrant_bloodblade'] : i === 1 ? ['item_sunfire_aegis'] : [],
  }));
}

describe('Render Free 0.1 CPU Performance Stress Test', () => {
  it('simulates Lv 9 18-unit + summons + 6 spells combat under 10 ms/tick average', () => {
    const t0 = performance.now();
    let totalTicks = 0;

    for (let run = 0; run < 20; run++) {
      const sim = new CombatSimulator(
        {
          side: 0,
          units: makeFullLv9Team(0, (run * 3) % 24),
          augments: ['aug_d_cataclysm', 'aug_g_summoner', 'aug_s_vanguard'],
          emblemTrait: 'ocean',
          spells: { Q: 'spell_q_meteor', W: 'spell_w_aegis', E: 'spell_e_gravity' },
          pactBonusRounds: 0,
        },
        {
          side: 1,
          units: makeFullLv9Team(1, (run * 5 + 9) % 24),
          augments: ['aug_d_legend', 'aug_g_spellmaster', 'aug_s_mana_flow'],
          emblemTrait: 'cartoon',
          spells: { Q: 'spell_q_cross_thunder', W: 'spell_w_cleanse', E: 'spell_e_curse_rift' },
          pactBonusRounds: 0,
        },
        { seed: 1000 + run }
      );

      while (!sim.finished && totalTicks < 20 * 400) {
        if (sim.t >= 2 && sim.t < 2.2) {
          sim.castSpell(0, 'E', 3.0, 0);
          sim.castSpell(1, 'E', -3.0, 0);
        }
        if (sim.t >= 3 && sim.t < 3.2) {
          sim.castSpell(0, 'Q', 2.5, 0);
          sim.castSpell(1, 'Q', -2.5, 0);
        }
        if (sim.t >= 3.6 && sim.t < 3.8) {
          sim.castSpell(0, 'W', -2.5, 0);
          sim.castSpell(1, 'W', 2.5, 0);
        }
        sim.step(0.1);
        totalTicks++;
      }

      expect(sim.finished).toBe(true);
      expect(sim.t).toBeLessThanOrEqual(35.1);
      // Verify zero NaN values
      for (const u of sim.getSnapshot().units) {
        expect(Number.isFinite(u[4])).toBe(true);
        expect(Number.isFinite(u[5])).toBe(true);
        expect(Number.isFinite(u[7])).toBe(true);
      }
    }

    const elapsedMs = performance.now() - t0;
    const avgMsPerTick = elapsedMs / totalTicks;
    const rssMB = process.memoryUsage().rss / 1048576;
    console.log(`[PERF] ${totalTicks} ticks in ${elapsedMs.toFixed(1)}ms | avg ${avgMsPerTick.toFixed(3)} ms/tick | RSS ${rssMB.toFixed(1)} MB`);
    expect(avgMsPerTick).toBeLessThan(10);
    expect(rssMB).toBeLessThan(350);
  });
});
