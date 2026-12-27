import { BENCH_SIZE, BUY_XP_COST, MAX_LEVEL, ROLL_COST, type TraitId } from '../constants.js';
import { BEAST_DEFS } from '../defs/beasts.js';
import { combineSigils, isSigil } from '../defs/items.js';
import type { OwnedUnit, Side } from '../protocol.js';
import type { GameSession } from './GameSession.js';

export type BotStrategy = 'casual' | 'master';

/** Automated player strategy used for headless Endless balance simulations */
export class BotAI {
  private preferredTraits: Set<TraitId>;

  constructor(
    public readonly strategy: BotStrategy = 'casual',
    preferredTraits: TraitId[] = []
  ) {
    this.preferredTraits = new Set(preferredTraits);
  }

  public pickAugment(session: GameSession, side: Side): void {
    const p = session.players[side];
    if (!p.augmentChoices || p.augmentChoices.length === 0) return;
    const priority = [
      'aug_d_sovereign', 'aug_d_star_forge', 'aug_d_legend', 'aug_d_golden', 'aug_d_pact',
      'aug_g_colossus', 'aug_g_evolution', 'aug_g_emblem', 'aug_g_merchant', 'aug_g_summoner',
      'aug_s_hex_blessing', 'aug_s_sprout', 'aug_s_treasury', 'aug_s_vanguard', 'aug_s_anvil',
    ];
    let best = p.augmentChoices[0];
    let bestIdx = 999;
    for (const c of p.augmentChoices) {
      const idx = priority.indexOf(c);
      if (idx !== -1 && idx < bestIdx) {
        bestIdx = idx;
        best = c;
      }
    }
    session.pickAugment(side, best);
  }

  public runPrepPhase(session: GameSession, side: Side): void {
    const p = session.players[side];
    if (session.phase !== 'prep' || !p.active) return;

    const isMaster = this.strategy === 'master';
    const interestTarget = isMaster ? (session.teamHp <= 55 ? 10 : 40) : 10;

    const trimBench = () => {
      if (!isMaster) return;
      let guard = 0;
      while (session.getBenchUnits(side).length >= 7 && guard++ < 6) {
        const bench = session.getBenchUnits(side);
        const candidates = bench
          .filter((u) => {
            if (u.star >= 2) return false;
            const def = BEAST_DEFS[u.defId];
            if (!def) return true;
            const totalCopies = p.units.filter((x) => x.defId === u.defId).length;
            if (totalCopies >= 2) return false; // keep pairs for 2★/3★!
            if (def.cost >= 4 && def.slotCost === 2) return false; // keep 4G/5G 2-Slot giants!
            return true;
          })
          .sort((a, b) => (BEAST_DEFS[a.defId]?.cost ?? 1) - (BEAST_DEFS[b.defId]?.cost ?? 1));
        if (candidates.length === 0) break;
        session.sellUnit(side, candidates[0].uid);
      }
    };

    const scoreBeast = (defId: string): number => {
      const def = BEAST_DEFS[defId];
      if (!def) return 0;
      let score =
        def.cost * 13 +
        (def.cost === 9 && isMaster ? 68 : 0) +
        (def.cost === 7 && isMaster ? 42 : 0) +
        (def.slotCost === 2 && isMaster ? 28 : 0);
      const ownedCopies = p.units.filter((u) => u.defId === defId).length;
      if (ownedCopies >= 2) score += isMaster ? 185 : 85;
      else if (ownedCopies === 1) score += isMaster ? 65 : 22;

      if (this.preferredTraits.has(def.origin)) score += isMaster ? 45 : 18;
      if (this.preferredTraits.has(def.element)) score += isMaster ? 42 : 16;

      const boardTraits = session.getCombinedTeamTraits();
      for (const bt of boardTraits) {
        if (bt.id === def.origin || bt.id === def.element) score += isMaster ? 24 : 12;
      }
      return score;
    };

    const doBuyLoop = () => {
      trimBench();
      for (let i = 0; i < p.shop.length; i++) {
        const slot = p.shop[i];
        if (!slot || slot.bought || !slot.defId) continue;
        const def = BEAST_DEFS[slot.defId];
        if (!def || p.gold < def.cost) continue;
        const sc = scoreBeast(slot.defId);
        const needUnits = session.getUsedBoardSlots(side) < session.getMaxBoardSlots(side);
        if (needUnits || sc >= (isMaster ? 44 : 62) || session.canMergeImmediately(side, slot.defId)) {
          session.buyShopSlot(side, i);
        }
      }
    };

    trimBench();
    doBuyLoop();

    // Level up (Master climbs to Max Level 14; Casual caps around Lv 7-8)
    const maxBuyLv = isMaster ? MAX_LEVEL : 7;
    let xpGuard = 0;
    while (p.level < maxBuyLv && p.gold >= BUY_XP_COST && xpGuard++ < (isMaster ? 7 : 2)) {
      if (!isMaster && p.gold < 14) break;
      if (isMaster && p.gold - BUY_XP_COST < interestTarget && session.teamHp > 55 && session.level > 2) break;
      session.buyXp(side);
    }

    // Roll shop (master rolls aggressively to chase 3★ carries & 2-Slot giants)
    const maxRolls = isMaster ? 8 : 1;
    let rollGuard = 0;
    while (rollGuard++ < maxRolls) {
      const canAfford =
        p.freeRolls > 0 ||
        p.gold >= (isMaster && session.teamHp <= 55 ? 10 : interestTarget + ROLL_COST + 4);
      if (!canAfford) break;
      trimBench();
      if (!session.rollShop(side)) break;
      doBuyLoop();
    }

    this.optimizePlacement(session, side);
    this.equipOptimalItems(session, side);
    session.toggleReady(side);
  }

  private optimizePlacement(session: GameSession, side: Side): void {
    const p = session.players[side];
    const maxSlots = session.getMaxBoardSlots(side);
    const isMaster = this.strategy === 'master';

    const powerOf = (u: OwnedUnit): number => {
      const def = BEAST_DEFS[u.defId];
      if (!def) return 0;
      let s = def.cost * 14 + u.star * (isMaster ? 52 : 22) + u.items.length * 10;
      if (def.cost === 9) s += isMaster ? 45 : 18;
      if (def.slotCost === 2) s += isMaster ? 40 : 10;
      if (this.preferredTraits.has(def.origin)) s += isMaster ? 24 : 14;
      if (this.preferredTraits.has(def.element)) s += isMaster ? 24 : 14;
      return s;
    };

    const sorted = [...p.units].sort((a, b) => powerOf(b) - powerOf(a));
    const chosen: OwnedUnit[] = [];
    const rest: OwnedUnit[] = [];
    let usedSlots = 0;

    for (const u of sorted) {
      const sc = BEAST_DEFS[u.defId]?.slotCost ?? 1;
      if (usedSlots + sc <= maxSlots) {
        chosen.push(u);
        usedSlots += sc;
      } else {
        rest.push(u);
      }
    }

    const cols =
      session.mode === 'solo'
        ? [4, 5, 3, 6, 2, 7, 1, 8, 0, 9]
        : side === 0
          ? [2, 3, 4, 1, 0]
          : [7, 6, 5, 8, 9];
    const frontRows = [5, 6];
    const backRows = [7, 8, 9];
    const usedHex = new Set<string>();

    const placeAt = (u: OwnedUnit, c: number, r: number) => {
      usedHex.add(`${c},${r}`);
      u.location = 'board';
      u.col = c;
      u.row = r;
      u.benchIndex = -1;
    };

    // Master prioritizes Elemental Hexes inside its prep zone!
    const remaining = [...chosen];
    if (isMaster && session.elementalHexes.length > 0) {
      const colSet = new Set(cols);
      const myHexes = session.elementalHexes.filter((h) => colSet.has(h.col) && h.row >= 5);
      for (const eh of myHexes) {
        if (remaining.length === 0) break;
        const pickIdx = remaining.findIndex((u) => {
          const d = BEAST_DEFS[u.defId];
          if (!d) return false;
          if (eh.kind === 'bastion') return d.role === 'tank' || d.role === 'fighter';
          if (eh.kind === 'mana_well') return d.role === 'mage' || d.role === 'support';
          return d.role === 'marksman' || d.role === 'fighter' || d.role === 'assassin';
        });
        const picked = remaining.splice(pickIdx >= 0 ? pickIdx : 0, 1)[0];
        placeAt(picked, eh.col, eh.row);
      }
    }

    for (const u of remaining) {
      const def = BEAST_DEFS[u.defId];
      const isFront = def && (def.role === 'tank' || def.role === 'fighter' || def.role === 'assassin');
      const rows = isFront ? frontRows : backRows;
      let placed = false;
      for (const r of rows) {
        for (const c of cols) {
          if (!usedHex.has(`${c},${r}`)) {
            placeAt(u, c, r);
            placed = true;
            break;
          }
        }
        if (placed) break;
      }
      if (!placed) {
        for (const r of [5, 6, 7, 8, 9]) {
          for (const c of cols) {
            if (!usedHex.has(`${c},${r}`)) {
              placeAt(u, c, r);
              placed = true;
              break;
            }
          }
          if (placed) break;
        }
      }
    }

    rest.forEach((u, idx) => {
      u.location = 'bench';
      u.benchIndex = Math.min(BENCH_SIZE - 1, idx);
    });
  }

  private equipOptimalItems(session: GameSession, side: Side): void {
    const p = session.players[side];
    const board = session.getBoardUnits(side);
    if (board.length === 0 || p.items.length === 0) return;

    let guard = 0;
    while (p.items.length > 0 && guard++ < 8) {
      const carries = [...board].sort((a, b) => {
        const da = BEAST_DEFS[a.defId];
        const db = BEAST_DEFS[b.defId];
        return db.cost * 10 + b.star * 26 - (da.cost * 10 + a.star * 26);
      });
      const item = p.items[0];
      let target: OwnedUnit | undefined;
      if (isSigil(item)) {
        target = carries.find((u) => u.items.some((ei) => isSigil(ei) && combineSigils(ei, item) !== null));
      }
      if (!target) target = carries.find((u) => u.items.length < 3);
      if (!target) break;
      if (!session.equipItem(side, 0, target.uid).ok) break;
    }
  }
}
