import { ALL_ELEMENTS, ALL_ORIGINS, BotAI, GameSession, type BotStrategy, type GameMode } from '@ebt/shared';

function runBatch(mode: GameMode, strategy: BotStrategy, runs: number, seedBase: number) {
  const cleared: number[] = [];
  const reached: number[] = [];
  for (let i = 0; i < runs; i++) {
    const sess = new GameSession(`CLI_${mode}_${strategy}_${i}`, mode, seedBase + i * 19);
    const b0 = new BotAI(strategy, [ALL_ORIGINS[i % 7], ALL_ELEMENTS[i % 6]]);
    const b1 = new BotAI(strategy, [ALL_ORIGINS[(i + 3) % 7], ALL_ELEMENTS[(i + 2) % 6]]);
    sess.startMatch('mod_balanced');

    let highest = 0;
    let guard = 0;
    while (sess.phase !== 'game_over' && sess.level <= 55 && guard++ < 28000) {
      if (sess.phase === 'augment') {
        b0.pickAugment(sess, 0);
        if (mode === 'coop') b1.pickAugment(sess, 1);
      } else if (sess.phase === 'prep') {
        b0.runPrepPhase(sess, 0);
        if (mode === 'coop') b1.runPrepPhase(sess, 1);
      } else if (sess.phase === 'combat') {
        sess.stepCombat();
      } else if (sess.phase === 'round_result') {
        if (sess.lastRoundSummary?.winnerSide === 0) highest = Math.max(highest, sess.lastRoundSummary.level);
        sess.advanceAfterRoundResult();
      }
    }
    cleared.push(highest);
    reached.push(sess.level);
  }
  const avg = (arr: number[]) => +(arr.reduce((s, v) => s + v, 0) / arr.length).toFixed(2);
  return {
    mode,
    strategy,
    avgCleared: avg(cleared),
    avgReached: avg(reached),
    minReached: Math.min(...reached),
    maxReached: Math.max(...reached),
  };
}

console.log(
  JSON.stringify(
    [
      runBatch('solo', 'casual', 15, 100),
      runBatch('coop', 'casual', 15, 200),
      runBatch('solo', 'master', 15, 300),
      runBatch('coop', 'master', 15, 400),
    ],
    null,
    2
  )
);
