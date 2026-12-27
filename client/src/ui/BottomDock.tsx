import { useEffect, useState } from 'react';
import {
  ALL_TRAITS,
  BEAST_DEFS,
  BUY_XP_COST,
  MAX_LEVEL,
  ROLL_COST,
  SELL_VALUES,
  SHOP_ODDS,
  TIER_COLORS,
  countBoardTraits,
} from '@ebt/shared';
import { useGameStore } from '../store/gameStore';
import { NetClient } from '../net/NetClient';
import { AudioManager } from '../audio/AudioManager';
import { PortraitCache } from '../engine/PortraitCache';
import { EmoteIcon } from './EmoteIcon';
import { TraitIcon } from './TraitIcon';

/**
 * Bottom Dock (NO Spirit, NO Q/W/E Spells!):
 * - Fully UNLOCKED during BOTH Prep AND Combat!
 * - Each of 5 Shop Cards displays: 1) Real 3D Beast Portrait, 2) Full Vietnamese Name,
 *   3) Gold Cost (+ 2 SLOT badge if giant), 4) Origin & Element icons + smart merge badges.
 */
export function BottomDock() {
  const st = useGameStore((s) => s.roomState);
  const selectedUnitUid = useGameStore((s) => s.selectedUnitUid);
  const setSelectedUnitUid = useGameStore((s) => s.setSelectedUnitUid);
  const setHoveredTooltip = useGameStore((s) => s.setHoveredTooltip);

  // Re-render gently as PortraitCache finishes 1 budgeted portrait/frame
  const [, setPortraitTick] = useState(0);
  useEffect(() => PortraitCache.subscribe(() => setPortraitTick((n) => n + 1)), []);

  if (!st || st.phase === 'lobby') return null;

  const me = st.players[st.mySide];
  const canUseShop = st.phase === 'prep' || st.phase === 'combat';
  const odds = SHOP_ODDS[me.level] ?? SHOP_ODDS[MAX_LEVEL];
  const combinedBoard =
    st.mode === 'coop' ? [...st.players[0].board, ...st.players[1].board] : me.board;
  const activeTraitIds = new Set(countBoardTraits(combinedBoard, me.emblemTrait).map((t) => t.id));
  const selectedUnit = selectedUnitUid
    ? [...me.board, ...me.bench].find((u) => u.uid === selectedUnitUid)
    : undefined;
  const canSellSelected =
    Boolean(selectedUnit) && (st.phase === 'prep' || (st.phase === 'combat' && selectedUnit?.location === 'bench'));

  return (
    <div className="ebt-bottom">
      {/* Left: Compact Economy / XP / Roll / Lock / Sell */}
      <div className="panel ebt-econ-panel ebt-interactive">
        <div className="ebt-econ-top">
          <span className="gold">
            <EmoteIcon name="emote_cash" size={15} />
            {me.gold}G <span className="interest">(+{me.interest})</span>
          </span>
          <span className="lv">
            Lv.{me.level} <span className="xp">{me.xp}/{me.xpReq || 'MAX'}</span>
          </span>
        </div>

        <div className="ebt-odds-row">
          {odds.map((pct, i) => (
            <span key={i} style={{ color: TIER_COLORS[i + 1] }}>{pct}%</span>
          ))}
        </div>

        <div className="ebt-econ-btns">
          <button
            className="btn btn-primary"
            disabled={!canUseShop || me.level >= MAX_LEVEL || me.gold < BUY_XP_COST}
            onClick={() => {
              NetClient.send({ type: 'buy_xp' });
              AudioManager.playSfx('sfx_tech');
            }}
          >
            EXP [G] {BUY_XP_COST}G
          </button>
          <button
            className="btn btn-gold"
            disabled={!canUseShop || (me.freeRolls <= 0 && me.gold < ROLL_COST)}
            onClick={() => {
              NetClient.send({ type: 'roll_shop' });
              AudioManager.playSfx('sfx_dice');
            }}
          >
            Roll [D] {me.freeRolls > 0 ? `(${me.freeRolls})` : `${ROLL_COST}G`}
          </button>
        </div>

        <div className="ebt-econ-btns">
          <button
            className="btn"
            style={{ fontSize: 10.5 }}
            onClick={() => NetClient.send({ type: 'toggle_shop_lock' })}
          >
            {me.shopLocked ? 'Đã Khóa' : 'Khóa Shop'}
          </button>
          <button
            className="btn"
            style={{ fontSize: 10.5, borderColor: canSellSelected ? '#ef4444' : undefined }}
            disabled={!canSellSelected}
            onClick={() => {
              if (!selectedUnit) return;
              NetClient.send({ type: 'sell_unit', uid: selectedUnit.uid });
              setSelectedUnitUid(null);
            }}
          >
            {selectedUnit
              ? `Bán +${SELL_VALUES[BEAST_DEFS[selectedUnit.defId].cost][selectedUnit.star]}G`
              : 'Bán [E/X]'}
          </button>
        </div>
      </div>

      {/* Center: 5 Shop Cards with Real 3D Portraits */}
      <div className="panel ebt-shop-panel ebt-interactive">
        {me.shop.map((slot, idx) => {
          if (!slot.defId) return <div key={idx} className="ebt-shop-card bought" />;

          const def = BEAST_DEFS[slot.defId];
          const portrait = PortraitCache.requestPortrait(def.id);
          const allOwned = [...me.board, ...me.bench];
          const c1 = allOwned.filter((u) => u.defId === def.id && u.star === 1).length;
          const c2 = allOwned.filter((u) => u.defId === def.id && u.star === 2).length;
          const will3Star = c1 >= 2 && c2 >= 2;
          const will2Star = c1 >= 2;
          const hasOne = c1 === 1;
          const addsTrait = activeTraitIds.has(def.origin) || activeTraitIds.has(def.element);
          const cantAfford = me.gold < def.cost;
          const tierCol = TIER_COLORS[def.cost];

          const tip =
            `${def.name} (${def.cost}G · ${def.slotCost} Slot)\n` +
            `${ALL_TRAITS[def.origin].name} · ${ALL_TRAITS[def.element].name} · Tầm ${def.range}\n` +
            `HP: ${def.hp[0]} / ${def.hp[1]} / ${def.hp[2]}\n` +
            `ATK: ${def.ad[0]} / ${def.ad[1]} / ${def.ad[2]}\n` +
            `${def.skillName}: ${def.skillDesc}`;

          return (
            <button
              key={`${def.id}_${idx}`}
              disabled={slot.bought || !canUseShop}
              className={`ebt-shop-card ${slot.bought ? 'bought' : ''} ${will2Star && !slot.bought ? 'merge-pulse' : ''}`}
              style={{ borderColor: will3Star ? '#facc15' : will2Star ? '#38bdf8' : tierCol }}
              onClick={() => {
                if (cantAfford) {
                  AudioManager.playSfx('sfx_error');
                  return;
                }
                NetClient.send({ type: 'buy_shop', index: idx });
                AudioManager.playSfx('sfx_buy');
              }}
              onMouseEnter={(e) =>
                setHoveredTooltip({ text: tip, color: tierCol, x: e.clientX - 40, y: Math.max(60, e.clientY - 190) })
              }
              onMouseLeave={() => setHoveredTooltip(null)}
            >
              {/* Smart merge / synergy badges */}
              {!slot.bought && (will3Star || will2Star || hasOne || addsTrait) && (
                <div className="ebt-badge-row">
                  {will3Star && <span className="ebt-badge gold">3★!</span>}
                  {!will3Star && will2Star && <span className="ebt-badge cyan">2★!</span>}
                  {!will2Star && hasOne && <span className="ebt-badge slate">+1</span>}
                  {!will2Star && addsTrait && <span className="ebt-badge green">+HỆ</span>}
                </div>
              )}

              {/* Portrait thumbnail */}
              <div className="ebt-shop-portrait" style={{ borderColor: `${tierCol}66` }}>
                {portrait ? (
                  <img src={portrait} alt={def.name} draggable={false} />
                ) : (
                  <div className="ebt-shop-portrait-fallback" style={{ color: tierCol }}>
                    <TraitIcon id={def.origin} size={28} />
                  </div>
                )}
                <span className="ebt-shop-key">[{idx + 1}]</span>
                {def.slotCost === 2 && <span className="ebt-slot2-tag">2 SLOT</span>}
              </div>

              {/* Card info: Name + Traits + Gold */}
              <div className="ebt-shop-meta">
                <div className="ebt-shop-name" style={{ color: tierCol }}>
                  {def.name}
                </div>
                <div className="ebt-shop-footer">
                  <div className="ebt-shop-traits">
                    <TraitIcon id={def.origin} size={14} />
                    <TraitIcon id={def.element} size={14} />
                    <span className="trait-lbl">{ALL_TRAITS[def.origin].name}</span>
                  </div>
                  <div className={`ebt-shop-price ${cantAfford ? 'poor' : ''}`}>
                    <EmoteIcon name="emote_cash" size={12} />
                    <span>{def.cost}G</span>
                  </div>
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
