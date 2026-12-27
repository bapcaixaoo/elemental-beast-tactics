import { describe, expect, it } from 'vitest';
import {
  ALL_ELEMENTS,
  ALL_ORIGINS,
  BotAI,
  CombatSimulator,
  FINAL_BOSS_LEVEL,
  GameSession,
  SeededRng,
  generateEnemyWave,
  type BotStrategy,
  type GameMode,
  type OwnedUnit,
} from '@ebt/shared';

function simulateEndlessRuns(
  mode: GameMode,
  strategy: BotStrategy,
  runs: number,
  seedBase: number
): { avgCleared: number; avgReached: number; avgCombatDuration: number } {
  let totalCleared = 0;
  let totalReached = 0;
  let combatCount = 0;
  let combatDurationSum = 0;

  for (let i = 0; i < runs; i++) {
    const sess = new GameSession(`BAL_${mode}_${strategy}_${i}`, mode, seedBase + i * 17);
    const bot0 = new BotAI(strategy, [ALL_ORIGINS[i % 7], ALL_ELEMENTS[i % 6]]);
    const bot1 = new BotAI(strategy, [ALL_ORIGINS[(i + 3) % 7], ALL_ELEMENTS[(i + 2) % 6]]);
    sess.startMatch('mod_balanced');

    let highestCleared = 0;
    let guard = 0;
    while (sess.phase !== 'game_over' && sess.level <= 36 && guard++ < 40000) {
      if (sess.phase === 'augment') {
        bot0.pickAugment(sess, 0);
        if (mode === 'coop') bot1.pickAugment(sess, 1);
      } else if (sess.phase === 'prep') {
        bot0.runPrepPhase(sess, 0);
        if (mode === 'coop') bot1.runPrepPhase(sess, 1);
      } else if (sess.phase === 'combat') {
        const sim = sess.combatSim;
        sess.stepCombat();
        if (sim && sim.finished && sim.result) {
          if (sess.level >= 4 && sess.level <= 24) {
            combatDurationSum += sim.result.durationSec;
            combatCount++;
          }
        }
      } else if (sess.phase === 'round_result') {
        if (sess.lastRoundSummary?.winnerSide === 0) {
          highestCleared = Math.max(highestCleared, sess.lastRoundSummary.level);
        }
        sess.advanceAfterRoundResult();
      } else if (sess.phase === 'victory_final') {
        highestCleared = Math.max(highestCleared, FINAL_BOSS_LEVEL);
        sess.continueEndless();
      }
    }
    totalCleared += highestCleared;
    totalReached += sess.level;
    sess.destroy();
  }
  return {
    avgCleared: +(totalCleared / runs).toFixed(2),
    avgReached: +(totalReached / runs).toFixed(2),
    avgCombatDuration: combatCount > 0 ? +(combatDurationSum / combatCount).toFixed(2) : 0,
  };
}

/** Builds a realistic casual Lv 9 Co-op team (mostly 1★-2★, few items, no 7G 3★) */
function buildCasualLv25Team(): [OwnedUnit[], OwnedUnit[]] {
  const p1: OwnedUnit[] = [
    { uid: 'c1', defId: 'dino_trike', star: 2, location: 'board', col: 1, row: 5, benchIndex: -1, items: ['sigil_fire'] },
    { uid: 'c2', defId: 'dino_spino', star: 2, location: 'board', col: 2, row: 5, benchIndex: -1, items: [] },
    { uid: 'c3', defId: 'jungle_bear', star: 2, location: 'board', col: 3, row: 5, benchIndex: -1, items: [] },
    { uid: 'c4', defId: 'ocean_turtle', star: 2, location: 'board', col: 4, row: 5, benchIndex: -1, items: [] },
    { uid: 'c5', defId: 'dino_ptera', star: 2, location: 'board', col: 1, row: 8, benchIndex: -1, items: ['item_frostfire_blades'] },
    { uid: 'c6', defId: 'ocean_plesio', star: 1, location: 'board', col: 2, row: 8, benchIndex: -1, items: [] },
    { uid: 'c7', defId: 'sky_condor', star: 1, location: 'board', col: 3, row: 8, benchIndex: -1, items: [] },
    { uid: 'c8', defId: 'plains_deer', star: 2, location: 'board', col: 4, row: 8, benchIndex: -1, items: [] },
  ];
  const p2: OwnedUnit[] = [
    { uid: 'c9', defId: 'plains_hippo', star: 2, location: 'board', col: 5, row: 5, benchIndex: -1, items: [] },
    { uid: 'c10', defId: 'jungle_ape', star: 2, location: 'board', col: 6, row: 5, benchIndex: -1, items: ['item_sunfire_aegis'] },
    { uid: 'c11', defId: 'ocean_orca', star: 1, location: 'board', col: 7, row: 5, benchIndex: -1, items: [] },
    { uid: 'c12', defId: 'plains_rhino', star: 2, location: 'board', col: 8, row: 5, benchIndex: -1, items: [] },
    { uid: 'c13', defId: 'bfly_atlas', star: 1, location: 'board', col: 5, row: 8, benchIndex: -1, items: [] },
    { uid: 'c14', defId: 'bfly_luna', star: 2, location: 'board', col: 6, row: 8, benchIndex: -1, items: [] },
    { uid: 'c15', defId: 'sky_raven', star: 2, location: 'board', col: 7, row: 8, benchIndex: -1, items: [] },
    { uid: 'c16', defId: 'toon_zebra', star: 1, location: 'board', col: 8, row: 8, benchIndex: -1, items: [] },
  ];
  return [p1, p2];
}

/** Builds an authentic strong Lv 14 Co-op Team (28 slots: 14 P1 + 14 P2, joint Dino 6 + Ocean 6 + Plains 4, 7G/9G + 3★ carries) */
function buildOptimizedLv14CoopTeam(): [OwnedUnit[], OwnedUnit[]] {
  const p1: OwnedUnit[] = [
    // 2-slot 7G Apex Titan (2 slots) + 12 single-slot beasts = 14 slots
    { uid: 'm1', defId: 'apex_giganoto', star: 2, location: 'board', col: 3, row: 5, benchIndex: -1, items: ['item_inferno_greatsword', 'item_tyrant_bloodblade', 'item_eternal_glacier_armor'] },
    { uid: 'm2', defId: 'dino_trex', star: 3, location: 'board', col: 2, row: 5, benchIndex: -1, items: ['item_storm_rageblade', 'item_frostfire_blades'] },
    { uid: 'm3', defId: 'dino_spino', star: 3, location: 'board', col: 4, row: 5, benchIndex: -1, items: ['item_sunfire_aegis', 'item_elderwood_heart'] },
    { uid: 'm4', defId: 'dino_trike', star: 3, location: 'board', col: 1, row: 5, benchIndex: -1, items: ['item_celestial_sanctuary_shield'] },
    { uid: 'm5', defId: 'dino_ptera', star: 2, location: 'board', col: 1, row: 8, benchIndex: -1, items: [] },
    { uid: 'm6', defId: 'dino_dilo', star: 2, location: 'board', col: 2, row: 8, benchIndex: -1, items: [] },
    { uid: 'm7', defId: 'dino_raptor', star: 3, location: 'board', col: 0, row: 6, benchIndex: -1, items: ['item_shadowvolt_daggers'] },
    { uid: 'm8', defId: 'sky_phoenix', star: 2, location: 'board', col: 3, row: 8, benchIndex: -1, items: ['item_soulbane_orb'] },
    { uid: 'm9', defId: 'jungle_saber', star: 2, location: 'board', col: 0, row: 5, benchIndex: -1, items: [] },
    { uid: 'm10', defId: 'bfly_luna', star: 2, location: 'board', col: 4, row: 8, benchIndex: -1, items: [] },
    { uid: 'm11', defId: 'ocean_turtle', star: 2, location: 'board', col: 2, row: 6, benchIndex: -1, items: [] },
    { uid: 'm11b', defId: 'sky_condor', star: 2, location: 'board', col: 0, row: 8, benchIndex: -1, items: [] },
    { uid: 'm11c', defId: 'jungle_ape', star: 2, location: 'board', col: 3, row: 6, benchIndex: -1, items: [] },
  ];
  const p2: OwnedUnit[] = [
    // 14 single-slot beasts = 14 slots (total 28 slots Co-op!)
    { uid: 'm12', defId: 'apex_woolly_rhino', star: 2, location: 'board', col: 5, row: 5, benchIndex: -1, items: ['item_celestial_sanctuary_shield', 'item_holy_glacier_plate'] },
    { uid: 'm13', defId: 'apex_livyatan', star: 2, location: 'board', col: 7, row: 8, benchIndex: -1, items: ['item_soulbane_orb', 'item_tempest_scepter'] },
    { uid: 'm14', defId: 'ocean_megalodon', star: 2, location: 'board', col: 6, row: 5, benchIndex: -1, items: ['item_abyssal_reaper_scythe'] },
    { uid: 'm15', defId: 'plains_mammoth', star: 2, location: 'board', col: 7, row: 5, benchIndex: -1, items: ['item_eternal_glacier_armor'] },
    { uid: 'm16', defId: 'ocean_orca', star: 2, location: 'board', col: 8, row: 5, benchIndex: -1, items: [] },
    { uid: 'm17', defId: 'ocean_plesio', star: 3, location: 'board', col: 6, row: 8, benchIndex: -1, items: ['item_magma_venom_staff'] },
    { uid: 'm18', defId: 'ocean_piranha', star: 2, location: 'board', col: 9, row: 5, benchIndex: -1, items: [] },
    { uid: 'm19', defId: 'ocean_stonefish', star: 2, location: 'board', col: 8, row: 8, benchIndex: -1, items: [] },
    { uid: 'm20', defId: 'monster_stone_golem', star: 2, location: 'board', col: 5, row: 6, benchIndex: -1, items: ['item_sunfire_aegis'] },
    { uid: 'm21', defId: 'plains_deer', star: 2, location: 'board', col: 5, row: 8, benchIndex: -1, items: [] },
    { uid: 'm22', defId: 'monster_werewolf', star: 2, location: 'board', col: 6, row: 6, benchIndex: -1, items: ['item_tyrant_bloodblade'] },
    { uid: 'm23', defId: 'monster_insectoid', star: 2, location: 'board', col: 9, row: 8, benchIndex: -1, items: ['item_emerald_overlord_staff'] },
    { uid: 'm24', defId: 'plains_hippo', star: 2, location: 'board', col: 7, row: 6, benchIndex: -1, items: [] },
    { uid: 'm25', defId: 'bfly_atlas', star: 2, location: 'board', col: 8, row: 9, benchIndex: -1, items: [] },
  ];
  return [p1, p2];
}

describe('Tactical Combat Pace (18-32s), Level 25 Super-Hard Final Boss & Endless Balance', () => {
  it('delivers readable slower combat pace (18-32s average) and clear Master vs Casual progression', () => {
    const coopCasual = simulateEndlessRuns('coop', 'casual', 8, 2200);
    const coopMaster = simulateEndlessRuns('coop', 'master', 8, 4400);
    const soloCasual = simulateEndlessRuns('solo', 'casual', 8, 1100);
    const soloMaster = simulateEndlessRuns('solo', 'master', 8, 3300);

    console.log('[BALANCE 10x10]', { soloCasual, coopCasual, soloMaster, coopMaster });

    // Readable tactical combat duration (18-32s)
    expect(coopMaster.avgCombatDuration).toBeGreaterThanOrEqual(17);
    expect(coopMaster.avgCombatDuration).toBeLessThanOrEqual(34);

    // Master pushes clearly deeper than Casual
    expect(coopMaster.avgCleared).toBeGreaterThanOrEqual(coopCasual.avgCleared + 3);
    expect(soloMaster.avgCleared).toBeGreaterThanOrEqual(soloCasual.avgCleared + 3);
    expect(coopMaster.avgReached).toBeGreaterThanOrEqual(coopCasual.avgReached + 2);
  });

  it('makes Level 25 Final Boss genuinely Super-Hard: casual teams lose while optimized Lv 14 Co-op wins dramatically', () => {
    const [casP1, casP2] = buildCasualLv25Team();
    const [optP1, optP2] = buildOptimizedLv14CoopTeam();

    let casualWins = 0;
    let optWins = 0;
    let optDurSum = 0;
    const trials = 6;

    for (let i = 0; i < trials; i++) {
      const wave = generateEnemyWave(FINAL_BOSS_LEVEL, 2, new SeededRng(2500 + i));

      const simCas = new CombatSimulator(
        [
          { side: 0, units: casP1, augments: ['aug_s_vanguard'], emblemTrait: null, pactBonusRounds: 0 },
          { side: 1, units: casP2, augments: ['aug_s_sprout'], emblemTrait: null, pactBonusRounds: 0 },
        ],
        wave,
        { seed: 700 + i }
      );
      while (!simCas.finished) simCas.step(0.1);
      if (simCas.result?.winnerSide === 0) casualWins++;
      simCas.dispose();

      const simOpt = new CombatSimulator(
        [
          { side: 0, units: optP1, augments: ['aug_g_colossus', 'aug_d_star_forge', 'aug_d_legend'], emblemTrait: 'dino', pactBonusRounds: 0 },
          { side: 1, units: optP2, augments: ['aug_s_hex_blessing', 'aug_g_summoner', 'aug_s_vanguard'], emblemTrait: 'ocean', pactBonusRounds: 0 },
        ],
        wave,
        {
          seed: 900 + i,
          elementalHexes: [
            { col: 3, row: 5, kind: 'bastion' },
            { col: 2, row: 5, kind: 'ember' },
            { col: 5, row: 5, kind: 'bastion' },
            { col: 7, row: 8, kind: 'fury_spire' },
          ],
        }
      );
      while (!simOpt.finished) simOpt.step(0.1);
      if (simOpt.result?.winnerSide === 0) optWins++;
      optDurSum += simOpt.result?.durationSec ?? 0;
      simOpt.dispose();
    }

    const avgOptDur = +(optDurSum / trials).toFixed(2);
    console.log(`[LV.25 FINAL BOSS] casualWins=${casualWins}/${trials} | optimizedLv14Wins=${optWins}/${trials} | avgDur=${avgOptDur}s`);
    expect(casualWins).toBe(0);
    expect(optWins).toBeGreaterThanOrEqual(4);
    expect(avgOptDur).toBeGreaterThanOrEqual(18);
    expect(avgOptDur).toBeLessThanOrEqual(55);
  });
});
