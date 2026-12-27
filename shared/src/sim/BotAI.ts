import { BUY_XP_COST, ROLL_COST, type TraitId } from '../constants.js';
import { BEAST_DEFS } from '../defs/beasts.js';
import { combineSigils, isSigil } from '../defs/items.js';
import { SPELL_DEFS } from '../defs/spells.js';
import type { BotDifficulty, OwnedUnit, Side } from '../protocol.js';
import type { GameSession } from './GameSession.js';
import { countBoardTraits } from './combatMath.js';

/** Smart AI Bot for Solo practice & headless balance simulation */
export class BotAI {
  private preferredTraits: Set<TraitId>;
  private reactionTimer = 0;

  constructor(
    public readonly difficulty: BotDifficulty = 'tactical',
    preferredTraits: TraitId[] = []
  ) {
    this.preferredTraits = new Set(preferredTraits);
  }

  public setPreferredTraits(traits: TraitId[]): void {
    this.preferredTraits = new Set(traits);
  }

  public pickAugment(session: GameSession, side: Side): void {
    const p = session.players[side];
    if (!p.augmentChoices || p.augmentChoices.length === 0) return;
    // Slight preference for economy/power augments on higher difficulty
    const priority = [
      'aug_d_sovereign', 'aug_d_legend', 'aug_d_golden', 'aug_d_cataclysm', 'aug_d_pact',
      'aug_g_evolution', 'aug_g_emblem', 'aug_g_merchant', 'aug_g_spellmaster',
      'aug_s_sprout', 'aug_s_treasury', 'aug_s_vanguard', 'aug_s_anvil', 'aug_s_mana_flow',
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
    if (session.phase !== 'prep') return;

    const interestTarget =
      this.difficulty === 'novice' ? 0 : this.difficulty === 'tactical' ? 20 : 40;

    // 1. Buy upgrades / matching trait beasts from shop
    const scoreBeast = (defId: string): number => {
      const def = BEAST_DEFS[defId];
      if (!def) return 0;
      let score = def.cost * 12;
      const ownedCopies = p.units.filter((u) => u.defId === defId).length;
      if (ownedCopies >= 2) score += 120; // Star-up priority!
      else if (ownedCopies === 1) score += 42;

      if (this.preferredTraits.has(def.origin)) score += 36;
      if (this.preferredTraits.has(def.element)) score += 34;

      // Synergy with current board
      const boardTraits = countBoardTraits(session.getBoardUnits(side), p.emblemTrait);
      for (const bt of boardTraits) {
        if (bt.id === def.origin || bt.id === def.element) {
          score += bt.count >= 1 ? 18 : 8;
        }
      }

      // Master Bot lightly contests opponent's 4G/5G carries
      if (this.difficulty === 'master' && def.cost >= 4) {
        const oppSide: Side = side === 0 ? 1 : 0;
        const oppCount = session.players[oppSide].units.filter((u) => u.defId === defId).length;
        if (oppCount >= 2) score += 28;
      }
      return score;
    };

    const doBuyLoop = () => {
      for (let i = 0; i < p.shop.length; i++) {
        const slot = p.shop[i];
        if (!slot || slot.bought || !slot.defId) continue;
        const def = BEAST_DEFS[slot.defId];
        if (!def || p.gold < def.cost) continue;
        const sc = scoreBeast(slot.defId);
        const needUnits = p.units.length < session.getMaxBoardUnits(side) + 2;
        if (needUnits || sc >= 48 || session.canMergeImmediately(side, slot.defId)) {
          session.buyShopSlot(side, i);
        }
      }
    };

    doBuyLoop();

    // 2. Level up with excess gold
    const shouldLevel = () => {
      if (p.level >= 9 || p.gold < BUY_XP_COST) return false;
      if (this.difficulty === 'novice') return session.round >= 5 && p.gold >= 12;
      if (session.round === 2 && p.gold >= 8) return true;
      if (p.hp <= 30) return true;
      return p.gold - BUY_XP_COST >= interestTarget;
    };
    let xpGuard = 0;
    while (shouldLevel() && xpGuard++ < 4) {
      session.buyXp(side);
    }

    // 3. Roll shop with excess gold or free rolls
    let rollGuard = 0;
    while (rollGuard++ < (this.difficulty === 'master' ? 4 : 2)) {
      if (p.freeRolls > 0 || (p.gold >= interestTarget + ROLL_COST + 6 && p.units.length >= session.getMaxBoardUnits(side))) {
        if (!session.rollShop(side)) break;
        doBuyLoop();
      } else {
        break;
      }
    }

    // 4. Optimize board composition & placement (tanks frontline, ranged backline)
    this.optimizePlacement(session, side);

    // 5. Craft & equip items onto highest-value carries/tanks
    this.equipOptimalItems(session, side);

    // 6. Pick spells (Master may swap Q/E based on matchup)
    if (this.difficulty === 'master' && session.round === 6) {
      session.setSpell(side, 'E', 'spell_e_gravity');
      session.setSpell(side, 'Q', 'spell_q_meteor');
      session.setSpell(side, 'W', 'spell_w_aegis');
    }

    session.toggleReady(side);
  }

  private optimizePlacement(session: GameSession, side: Side): void {
    const p = session.players[side];
    const cap = session.getMaxBoardUnits(side);

    const powerOf = (u: OwnedUnit): number => {
      const def = BEAST_DEFS[u.defId];
      if (!def) return 0;
      let s = def.cost * 14 + u.star * 24 + u.items.length * 10;
      if (this.preferredTraits.has(def.origin)) s += 20;
      if (this.preferredTraits.has(def.element)) s += 20;
      return s;
    };

    const sorted = [...p.units].sort((a, b) => powerOf(b) - powerOf(a));
    const chosen = sorted.slice(0, cap);
    const benchRest = sorted.slice(cap);

    // Reset locations cleanly
    const frontCols = side === 0 ? [3, 2] : [4, 5];
    const backCols = side === 0 ? [0, 1] : [7, 6];
    const rows = [2, 3, 1, 4, 0, 5];
    const used = new Set<string>();

    const place = (u: OwnedUnit, cols: number[]) => {
      for (const c of cols) {
        for (const r of rows) {
          const k = `${c},${r}`;
          if (!used.has(k)) {
            used.add(k);
            u.location = 'board';
            u.col = c;
            u.row = r;
            u.benchIndex = -1;
            return;
          }
        }
      }
    };

    for (const u of chosen) {
      const def = BEAST_DEFS[u.defId];
      const isFront = def && (def.role === 'tank' || def.role === 'fighter' || def.role === 'assassin');
      place(u, isFront ? frontCols : backCols);
    }

    benchRest.forEach((u, idx) => {
      u.location = 'bench';
      u.benchIndex = Math.min(7, idx);
    });
  }

  private equipOptimalItems(session: GameSession, side: Side): void {
    const p = session.players[side];
    const board = session.getBoardUnits(side);
    if (board.length === 0 || p.items.length === 0) return;

    let guard = 0;
    while (p.items.length > 0 && guard++ < 8) {
      const carry = [...board].sort((a, b) => {
        const da = BEAST_DEFS[a.defId];
        const db = BEAST_DEFS[b.defId];
        return db.cost * 10 + b.star * 15 - (da.cost * 10 + a.star * 15);
      });
      const item = p.items[0];
      let target: OwnedUnit | undefined;

      // Prefer combining different sigils onto the main carry
      if (isSigil(item)) {
        target = carry.find((u) => u.items.some((ei) => isSigil(ei) && combineSigils(ei, item) !== null));
      }
      if (!target) {
        target = carry.find((u) => u.items.length < 3);
      }
      if (!target) break;
      const res = session.equipItem(side, 0, target.uid);
      if (!res.ok) break;
    }
  }

  /** Called during 10 Hz combat tick for active Tamer Spell usage + reactive W counterplay */
  public updateCombat(session: GameSession, side: Side, dt: number): void {
    const sim = session.combatSim;
    if (!sim || sim.finished) return;
    if (session.isPveRound() && side === 1) return;

    this.reactionTimer -= dt;
    const minDelay = this.difficulty === 'novice' ? 0.75 : this.difficulty === 'tactical' ? 0.45 : 0.25;

    // 1. Reactive W defense when enemy Q/E telegraph threatens our units
    const enemySide: Side = side === 0 ? 1 : 0;
    const threat = sim.getTelegraphs().find(
      (tg) =>
        tg.side === enemySide &&
        tg.spellId !== 'spell_e_warhorn' &&
        tg.remaining <= Math.max(0.25, tg.duration - minDelay)
    );

    if (threat && sim.canCastSpell(side, 'W')) {
      const wId = session.players[side].spells.W;
      if (wId === 'spell_w_aegis' || wId === 'spell_w_cleanse' || wId === 'spell_w_rescue') {
        sim.castSpell(side, 'W', threat.x, threat.z);
        this.reactionTimer = 0.8;
        return;
      }
    }

    if (this.reactionTimer > 0) return;
    this.reactionTimer = 0.6;

    // 2. Offensive Q / E casting into clustered enemy units
    const snap = sim.getSnapshot();
    const enemies = snap.units.filter((u) => u[1] === enemySide && u[7] > 0);
    const allies = snap.units.filter((u) => u[1] === side && u[7] > 0);
    if (enemies.length === 0) return;

    // Average enemy cluster centroid
    const avgX = enemies.reduce((s, u) => s + u[4], 0) / enemies.length;
    const avgZ = enemies.reduce((s, u) => s + u[5], 0) / enemies.length;

    if (sim.canCastSpell(side, 'E') && (enemies.length >= 2 || session.players[side].spirit >= 55)) {
      const eId = session.players[side].spells.E;
      if (eId === 'spell_e_warhorn' && allies.length > 0) {
        const ax = allies.reduce((s, u) => s + u[4], 0) / allies.length;
        const az = allies.reduce((s, u) => s + u[5], 0) / allies.length;
        sim.castSpell(side, 'E', ax, az);
      } else {
        sim.castSpell(side, 'E', avgX, avgZ);
      }
      return;
    }

    if (sim.canCastSpell(side, 'Q')) {
      const qDef = SPELL_DEFS[session.players[side].spells.Q];
      if (qDef && enemies.length >= 1) {
        sim.castSpell(side, 'Q', avgX, avgZ);
      }
    }
  }
}
