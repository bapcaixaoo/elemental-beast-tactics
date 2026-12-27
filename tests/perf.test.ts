import { describe, expect, it } from 'vitest';
import { BEAST_LIST, CombatSimulator, SeededRng, generateEnemyWave, type OwnedUnit } from '@ebt/shared';

function makeCoopSideTeam(side: 0 | 1, offset: number): OwnedUnit[] {
  const picks = BEAST_LIST.slice(offset, offset + 6);
  return picks.map((b, i) => ({
    uid: `perf_${side}_${i}`,
    defId: b.id,
    star: (i < 2 ? 3 : 2) as 2 | 3,
    location: 'board',
    col: side === 0 ? i % 4 : 4 + (i % 4),
    row: 4 + Math.floor(i / 2),
    benchIndex: -1,
    items: i === 0 ? ['item_storm_rageblade', 'item_tyrant_bloodblade'] : i === 1 ? ['item_sunfire_aegis'] : [],
  }));
}

describe('Render Free 0.1 CPU Performance Stress Test (Co-op Endless Lv 25-30 on 8x8 Hex Grid)', () => {
  it('simulates Level 25-30 Boss & Elite Co-op combat under 10 ms/tick average with zero hex overlaps', () => {
    const t0 = performance.now();
    let totalTicks = 0;

    for (let run = 0; run < 20; run++) {
      const level = 25 + (run % 6);
      const rng = new SeededRng(9000 + run);
      const wave = generateEnemyWave(level, 2, rng);

      const sim = new CombatSimulator(
        [
          {
            side: 0,
            units: makeCoopSideTeam(0, (run * 3) % 24),
            augments: ['aug_d_star_forge', 'aug_g_summoner', 'aug_s_vanguard'],
            emblemTrait: 'ocean',
            pactBonusRounds: 0,
          },
          {
            side: 1,
            units: makeCoopSideTeam(1, (run * 5 + 10) % 24),
            augments: ['aug_d_legend', 'aug_g_colossus', 'aug_s_hex_blessing'],
            emblemTrait: 'cartoon',
            pactBonusRounds: 0,
          },
        ],
        wave,
        {
          seed: 2000 + run,
          elementalHexes: [
            { col: 1, row: 5, kind: 'ember' },
            { col: 6, row: 5, kind: 'bastion' },
            { col: 3, row: 6, kind: 'mana_well' },
          ],
        }
      );

      while (!sim.finished && totalTicks < 20 * 450) {
        sim.step(0.1);
        totalTicks++;
        expect(sim.verifySingleUnitPerHex()).toBe(true);
      }

      expect(sim.finished).toBe(true);
      for (const u of sim.getSnapshot().units) {
        expect(Number.isFinite(u[7])).toBe(true);
        expect(Number.isFinite(u[8])).toBe(true);
        expect(Number.isFinite(u[10])).toBe(true);
      }
    }

    const elapsedMs = performance.now() - t0;
    const avgMsPerTick = elapsedMs / totalTicks;
    const rssMB = process.memoryUsage().rss / 1048576;
    console.log(`[PERF HEX] ${totalTicks} ticks in ${elapsedMs.toFixed(1)}ms | avg ${avgMsPerTick.toFixed(3)} ms/tick | RSS ${rssMB.toFixed(1)} MB`);
    expect(avgMsPerTick).toBeLessThan(10);
    expect(rssMB).toBeLessThan(350);
  });
});
