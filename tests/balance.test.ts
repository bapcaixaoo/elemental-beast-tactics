import { describe, expect, it } from 'vitest';
import { ALL_ELEMENTS, ALL_ORIGINS, BotAI, GameSession, type GameMode, type BotStrategy } from '@ebt/shared';

function simulateEndlessRuns(
  mode: GameMode,
  strategy: BotStrategy,
  runs: number,
  seedBase: number
): { avgCleared: number; avgReached: number } {
  let totalCleared = 0;
  let totalReached = 0;
  for (let i = 0; i < runs; i++) {
    const sess = new GameSession(`BAL_${mode}_${strategy}_${i}`, mode, seedBase + i * 17);
    const bot0 = new BotAI(strategy, [ALL_ORIGINS[i % 7], ALL_ELEMENTS[i % 6]]);
    const bot1 = new BotAI(strategy, [ALL_ORIGINS[(i + 3) % 7], ALL_ELEMENTS[(i + 2) % 6]]);
    sess.startMatch('mod_balanced');

    let highestCleared = 0;
    let guard = 0;
    while (sess.phase !== 'game_over' && sess.level <= 50 && guard++ < 25000) {
      if (sess.phase === 'augment') {
        bot0.pickAugment(sess, 0);
        if (mode === 'coop') bot1.pickAugment(sess, 1);
      } else if (sess.phase === 'prep') {
        bot0.runPrepPhase(sess, 0);
        if (mode === 'coop') bot1.runPrepPhase(sess, 1);
      } else if (sess.phase === 'combat') {
        sess.stepCombat();
      } else if (sess.phase === 'round_result') {
        if (sess.lastRoundSummary?.winnerSide === 0) {
          highestCleared = Math.max(highestCleared, sess.lastRoundSummary.level);
        }
        sess.advanceAfterRoundResult();
      }
    }
    totalCleared += highestCleared;
    totalReached += sess.level;
  }
  return {
    avgCleared: +(totalCleared / runs).toFixed(2),
    avgReached: +(totalReached / runs).toFixed(2),
  };
}

describe('Endless Co-op & Solo Level Progression Balance Simulation', () => {
  it('casual teams clear mid-endless while optimized 3★ + 2-Slot teams push significantly deeper (Lv 25+)', () => {
    const soloCasual = simulateEndlessRuns('solo', 'casual', 14, 1100);
    const coopCasual = simulateEndlessRuns('coop', 'casual', 14, 2200);
    const soloMaster = simulateEndlessRuns('solo', 'master', 14, 3300);
    const coopMaster = simulateEndlessRuns('coop', 'master', 14, 4400);

    console.log('[BALANCE ENDLESS]', { soloCasual, coopCasual, soloMaster, coopMaster });

    // Casual clears mid-endless (~Lv 12-16); w/ 100 HP + 5/7/9 cap + Boss heals, reaches ~Lv 25-30 before hitting 0 HP
    expect(soloCasual.avgCleared).toBeGreaterThanOrEqual(10);
    expect(soloCasual.avgCleared).toBeLessThanOrEqual(18);
    expect(coopCasual.avgCleared).toBeGreaterThanOrEqual(10);
    expect(coopCasual.avgCleared).toBeLessThanOrEqual(18);
    expect(soloCasual.avgReached).toBeGreaterThanOrEqual(18);
    expect(soloCasual.avgReached).toBeLessThanOrEqual(30);
    expect(coopCasual.avgReached).toBeGreaterThanOrEqual(18);
    expect(coopCasual.avgReached).toBeLessThanOrEqual(30);

    // Master pushes clearly deeper on both cleared and reached levels!
    expect(soloMaster.avgReached).toBeGreaterThanOrEqual(28);
    expect(coopMaster.avgReached).toBeGreaterThanOrEqual(28);
    expect(soloMaster.avgCleared).toBeGreaterThanOrEqual(soloCasual.avgCleared + 3);
    expect(coopMaster.avgCleared).toBeGreaterThanOrEqual(coopCasual.avgCleared + 3);
    expect(soloMaster.avgReached).toBeGreaterThanOrEqual(soloCasual.avgReached + 2);
    expect(coopMaster.avgReached).toBeGreaterThanOrEqual(coopCasual.avgReached + 2);
  });
});
