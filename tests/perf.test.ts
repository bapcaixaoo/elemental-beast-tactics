import { describe, expect, it } from 'vitest';
import {
  BEAST_LIST,
  CombatSimulator,
  SeededRng,
  calcWaveTotalSlots,
  generateEnemyWave,
  type OwnedUnit,
} from '@ebt/shared';

/** Builds a full 14-slot team for P1 (col 0..4, row 5..9) or P2 (col 5..9, row 5..9) -> 28 total ally slots! */
function makeFull14SlotCoopTeam(side: 0 | 1, offset: number): OwnedUnit[] {
  const oneSlotBeasts = BEAST_LIST.filter((b) => b.slotCost === 1);
  const units: OwnedUnit[] = [];
  let slots = 0;

  if (side === 0) {
    // Include the sole 2-slot 7G apex_giganoto (2 slots) + 9G Stone Golem + 11 single-slot beasts = 14 slots
    units.push({
      uid: `perf_${side}_apex`,
      defId: 'apex_giganoto',
      star: 3,
      location: 'board',
      col: 2,
      row: 5,
      benchIndex: -1,
      items: ['item_inferno_greatsword', 'item_tyrant_bloodblade'],
    });
    units.push({
      uid: `perf_${side}_golem9`,
      defId: 'monster_stone_golem',
      star: 3,
      location: 'board',
      col: 3,
      row: 5,
      benchIndex: -1,
      items: ['item_celestial_sanctuary_shield'],
    });
    slots += 3;
  } else {
    // Include 9G Werewolf & 9G Insectoid on P2 side + 12 single-slot beasts = 14 slots
    units.push({
      uid: `perf_${side}_wolf9`,
      defId: 'monster_werewolf',
      star: 3,
      location: 'board',
      col: 6,
      row: 5,
      benchIndex: -1,
      items: ['item_abyssal_reaper_scythe'],
    });
    units.push({
      uid: `perf_${side}_insect9`,
      defId: 'monster_insectoid',
      star: 3,
      location: 'board',
      col: 7,
      row: 8,
      benchIndex: -1,
      items: ['item_emerald_overlord_staff'],
    });
    slots += 2;
  }

  const usedHex = new Set(units.map((u) => `${u.col},${u.row}`));
  let i = 0;
  let cellIdx = 0;
  while (slots < 14 && cellIdx < 25) {
    const col = side === 0 ? cellIdx % 5 : 5 + (cellIdx % 5);
    const row = 5 + Math.floor(cellIdx / 5);
    cellIdx++;
    if (usedHex.has(`${col},${row}`)) continue;
    usedHex.add(`${col},${row}`);
    const b = oneSlotBeasts[(offset + i) % oneSlotBeasts.length];
    units.push({
      uid: `perf_${side}_${i}`,
      defId: b.id,
      star: (i < 2 ? 3 : 2) as 2 | 3,
      location: 'board',
      col,
      row,
      benchIndex: -1,
      items: i === 0 ? ['item_storm_rageblade', 'item_sunfire_aegis'] : [],
    });
    slots += 1;
    i++;
  }
  return units;
}

describe('Render Free 0.1 CPU Performance Stress Test (28 vs 28 Slots on 10x10 Hex Grid)', () => {
  it('simulates full 28 vs 28 Level 25-30 Boss & Elite Co-op combat under 10 ms/tick average with zero hex overlaps', () => {
    const t0 = performance.now();
    let totalTicks = 0;

    for (let run = 0; run < 16; run++) {
      const level = 25 + (run % 6);
      const rng = new SeededRng(9000 + run);
      const wave = generateEnemyWave(level, 2, rng);
      expect(calcWaveTotalSlots(wave.units)).toBeLessThanOrEqual(28);

      const sim = new CombatSimulator(
        [
          {
            side: 0,
            units: makeFull14SlotCoopTeam(0, (run * 3) % 30),
            augments: ['aug_d_star_forge', 'aug_g_summoner', 'aug_s_vanguard'],
            emblemTrait: 'ocean',
            pactBonusRounds: 0,
          },
          {
            side: 1,
            units: makeFull14SlotCoopTeam(1, (run * 5 + 11) % 30),
            augments: ['aug_g_colossus', 'aug_s_hex_blessing', 'aug_d_legend'],
            emblemTrait: 'dino',
            pactBonusRounds: 0,
          },
        ],
        wave,
        {
          seed: 5000 + run,
          arenaModifier: 'mod_elemental_nexus',
          elementalHexes: [
            { col: 2, row: 6, kind: 'ember' },
            { col: 5, row: 5, kind: 'bastion' },
            { col: 8, row: 8, kind: 'mana_well' },
            { col: 3, row: 7, kind: 'fury_spire' },
          ],
        }
      );

      let ticksThisRun = 0;
      while (!sim.finished && ticksThisRun < 700) {
        sim.step(0.1);
        totalTicks++;
        ticksThisRun++;
        expect(sim.verifySingleUnitPerHex()).toBe(true);
      }

      expect(sim.finished).toBe(true);
      for (const u of sim.getSnapshot().units) {
        expect(Number.isFinite(u[7])).toBe(true);
        expect(Number.isFinite(u[8])).toBe(true);
        expect(Number.isFinite(u[10])).toBe(true);
      }
      sim.dispose();
    }

    const elapsedMs = performance.now() - t0;
    const avgMsPerTick = elapsedMs / totalTicks;
    const rssMB = process.memoryUsage().rss / 1048576;
    console.log(
      `[PERF 10x10 28v28] ${totalTicks} ticks in ${elapsedMs.toFixed(1)}ms | avg ${avgMsPerTick.toFixed(3)} ms/tick | RSS ${rssMB.toFixed(1)} MB`
    );
    expect(avgMsPerTick).toBeLessThan(10);
    expect(rssMB).toBeLessThan(350);
  });
});
