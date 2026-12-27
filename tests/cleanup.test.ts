import { describe, expect, it } from 'vitest';
import { BotAI, GameSession } from '@ebt/shared';
import { RoomManager } from '../server/src/RoomManager.js';
import { createHealthPayload } from '../server/src/index.js';
import { ArenaScene } from '../client/src/engine/ArenaScene.js';
import { Vfx3DEngine } from '../client/src/engine/Vfx3DEngine.js';
import { resetGameStore, useGameStore } from '../client/src/store/gameStore.js';

describe('End-Game / Reset / Close-Room Memory Leak & Resource Cleanup Suite', () => {
  it('creates, plays, ends, rematches & destroys 15 consecutive Co-op rooms with ZERO leaked rooms, timers, or collections', () => {
    const rm = new RoomManager(20);
    const makeMockWs = () => ({
      readyState: 1,
      send: () => {},
      close: () => {},
      removeAllListeners: () => {},
    }) as never;

    let heapAfter5 = 0;
    let heapAfter15 = 0;

    for (let i = 1; i <= 15; i++) {
      const room = rm.createRoom('coop', `LEAK${String(i).padStart(2, '0')}`)!;
      expect(room).not.toBeNull();
      room.attachClient(makeMockWs(), 0, 'P1');
      room.attachClient(makeMockWs(), 1, 'P2');

      const s = room.session;
      const b0 = new BotAI('casual', ['dino', 'fire']);
      const b1 = new BotAI('casual', ['ocean', 'ice']);
      s.startMatch('mod_balanced');

      // Play 4 full rounds
      for (let r = 0; r < 4 && s.phase !== 'game_over'; r++) {
        if (s.phase === 'augment') {
          b0.pickAugment(s, 0);
          b1.pickAugment(s, 1);
        }
        if (s.phase === 'prep') {
          s.pingHex(0, 2, 6);
          b0.runPrepPhase(s, 0);
          b1.runPrepPhase(s, 1);
        }
        let guard = 0;
        while (s.phase === 'combat' && guard++ < 700) s.stepCombat();
        if (s.phase === 'round_result') s.advanceAfterRoundResult();
      }

      // Unlock 9G monsters during the match so cleanup of unlockedMonsterIds & counters is verified every cycle!
      s.maxWaveCleared = 15;
      s.teamThreeStarsCreated = 3;
      s.teamTotalKills = 85;
      s.players[0].level = 11;
      s.players[0].units.push({
        uid: `cln_items_${i}`,
        defId: 'dino_raptor',
        star: 3,
        location: 'bench',
        col: 0,
        row: 6,
        benchIndex: 10,
        items: ['item_frostfire_blades', 'item_storm_rageblade', 'item_sunfire_aegis'],
      });
      s.players[1].units.push({
        uid: `cln_items2_${i}`,
        defId: 'ocean_turtle',
        star: 2,
        location: 'bench',
        col: 5,
        row: 6,
        benchIndex: 10,
        items: ['item_elderwood_heart', 'item_soulbane_orb', 'item_yinyang_crown'],
      });
      s.checkMonsterUnlocks();
      expect(s.unlockedMonsterIds.size).toBeGreaterThanOrEqual(2);

      // Trigger rematch (which must clean up match 1 completely and increment matchEpoch)
      const prevEpoch = s.matchEpoch;
      s.phase = 'game_over';
      room.handleMessage(0, { type: 'rematch' });
      expect(s.matchEpoch).toBeGreaterThan(prevEpoch);
      expect(s.roundHistory.length).toBe(0);
      expect(s.hexPings.length).toBe(0);
      expect(s.unlockedMonsterIds.size).toBe(0);
      expect(s.maxWaveCleared).toBe(0);
      expect(s.teamTotalKills).toBe(0);
      expect(s.teamThreeStarsCreated).toBe(0);
      expect(s.teamCombinedItemsEquipped).toBe(0);
      expect(s.level).toBe(1);

      // Destroy room cleanly
      rm.deleteRoom(room.roomId);

      // Verify post-destroy session state is completely empty
      expect(s.combatSim).toBeNull();
      expect(s.pool.size).toBe(0);
      expect(s.teamMaxedBeastIds.size).toBe(0);
      expect(s.unlockedMonsterIds.size).toBe(0);
      expect(s.maxWaveCleared).toBe(0);
      expect(s.teamTotalKills).toBe(0);
      expect(s.teamThreeStarsCreated).toBe(0);
      expect(s.teamCombinedItemsEquipped).toBe(0);
      expect(s.maxPlayerLevel).toBe(0);
      expect(s.activeTraitCount).toBe(0);
      expect(s.hasMaxTierTrait).toBe(false);
      expect(s.roundHistory.length).toBe(0);
      expect(s.elementalHexes.length).toBe(0);
      expect(s.players[0].units.length).toBe(0);
      expect(s.players[1].units.length).toBe(0);
      expect(s.players[0].shop.length).toBe(0);
      expect(s.players[1].shop.length).toBe(0);

      if (i === 5) {
        (globalThis as { gc?: () => void }).gc?.();
        heapAfter5 = process.memoryUsage().heapUsed / 1048576;
      }
      if (i === 15) {
        (globalThis as { gc?: () => void }).gc?.();
        heapAfter15 = process.memoryUsage().heapUsed / 1048576;
      }
    }

    expect(rm.rooms.size).toBe(0);
    expect(rm.getActiveTimerCount()).toBe(0);

    const health = createHealthPayload(rm.rooms.size, rm.getActiveTimerCount());
    expect(health).toMatchObject({ ok: true, rooms: 0, activeTimers: 0 });
    expect(health.memMB).toBeLessThan(350);

    const heapDriftMB = heapAfter15 - heapAfter5;
    console.log(
      `[CLEANUP 15 ROOMS] rooms=0 activeTimers=0 | heap@5=${heapAfter5.toFixed(1)}MB -> heap@15=${heapAfter15.toFixed(1)}MB (drift ${heapDriftMB.toFixed(1)}MB)`
    );
    expect(heapDriftMB).toBeLessThan(35);
  });

  it('resets client Zustand store, ArenaScene & Vfx3DEngine cleanly across repeated match resets', () => {
    const sess = new GameSession('CLNCLI', 'coop', 444);
    sess.startMatch('mod_balanced');
    sess.enterPrepPhase();

    const store = useGameStore.getState();
    store.setRoomState(sess.getPublicState(0));
    store.setCombatHud(24.5, true, [
      { uid: 'u1', defId: 'dino_raptor', star: 2, team: 0, ownerSide: 0, physical: 900, magic: 200, trueDmg: 0, healing: 0, shielded: 0, kills: 2, isSummon: false },
    ]);
    store.setSelectedUnitUid('u1');
    store.setDraggingItemIndex(0);
    store.setPingMode(true);
    store.setCodexOpen(true, 'beasts', 9);
    store.pushBanner({ title: 'Test', subtitle: 'Sub', color: '#fff', emote: 'emote_star' });
    store.showError('Test err');

    resetGameStore(true);
    const after = useGameStore.getState();
    expect(after.roomState).toBeNull();
    expect(after.combatClock).toBe(0);
    expect(after.combatOvertime).toBe(false);
    expect(after.damageMeter.length).toBe(0);
    expect(after.selectedUnitUid).toBeNull();
    expect(after.draggingItemIndex).toBeNull();
    expect(after.pingMode).toBe(false);
    expect(after.codexCostFilter).toBe(0);
    expect(after.banner).toBeNull();
    expect(after.toastError).toBeNull();
    expect(after.myShop.length).toBe(0);

    // ArenaScene & Vfx3DEngine repeated reset + dispose leaves zero residual children
    const arena = new ArenaScene();
    const vfx = new Vfx3DEngine();
    const initialArenaChildren = arena.group.children.length;
    const initialVfxChildren = vfx.group.children.length;

    for (let m = 0; m < 5; m++) {
      arena.refreshHexColors('coop', 'prep', [{ col: 2, row: 6, kind: 'ember' }]);
      arena.spawnPing(4, 2, 0);
      arena.resetMatchVisuals();
      vfx.resetAll();
      expect(arena.group.children.length).toBe(initialArenaChildren);
      expect(vfx.group.children.length).toBe(initialVfxChildren);
    }

    arena.dispose();
    vfx.dispose();
    expect(arena.group.children.length).toBe(0);
    expect(vfx.group.children.length).toBe(0);
    sess.destroy();
  });
});
