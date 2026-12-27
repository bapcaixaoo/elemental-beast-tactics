import { memo, useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  ALL_TRAITS,
  BEAST_DEFS,
  BUY_XP_COST,
  DAMAGE_TYPE_META,
  MAX_LEVEL,
  ROLL_COST,
  SELL_VALUES,
  SHOP_ODDS,
  SHOP_TIERS,
  TIER_COLORS,
  countBoardTraits,
  type OwnedUnit,
} from '@ebt/shared';
import { useGameStore } from '../store/gameStore';
import { NetClient } from '../net/NetClient';
import { AudioManager } from '../audio/AudioManager';
import { PortraitCache } from '../engine/PortraitCache';
import { GameIcon } from './components/GameIcon';

const EMPTY_UNITS: OwnedUnit[] = [];

/** Pure, zero-allocation Zustand selector for ShopCardsBar (referentially stable for useShallow!) */
export function selectShopBarSlice(s: ReturnType<typeof useGameStore.getState>) {
  const st = s.roomState;
  const me = st ? st.players[st.mySide] : null;
  const partner = st && st.mode === 'coop' ? st.players[st.mySide === 0 ? 1 : 0] : null;
  return {
    myShop: s.myShop,
    myGold: s.myGold,
    phase: st?.phase ?? 'lobby',
    mode: st?.mode ?? 'solo',
    myBoard: me?.board ?? EMPTY_UNITS,
    myBench: me?.bench ?? EMPTY_UNITS,
    partnerBoard: partner?.board ?? EMPTY_UNITS,
    emblemTrait: me?.emblemTrait ?? null,
    partnerEmblemTrait: partner?.emblemTrait ?? null,
  };
}

/**
 * Isolated Economy Panel subscribing via useShallow ONLY to gold/roll/lock/level/phase.
 * Zero array allocations inside selector so React Error #185 can never happen!
 */
const EconPanel = memo(function EconPanel() {
  const { phase, myGold, myInterest, myFreeRolls, myShopLocked, level, xp, xpReq, selectedUnit, canSellSelected } =
    useGameStore(
      useShallow((s) => {
        const st = s.roomState;
        const me = st ? st.players[st.mySide] : null;
        const sel =
          me && s.selectedUnitUid
            ? me.board.find((u) => u.uid === s.selectedUnitUid) ??
              me.bench.find((u) => u.uid === s.selectedUnitUid) ??
              null
            : null;
        const canSell =
          Boolean(sel) &&
          (st?.phase === 'prep' || (st?.phase === 'combat' && sel?.location === 'bench'));
        return {
          phase: st?.phase ?? 'lobby',
          myGold: s.myGold,
          myInterest: s.myInterest,
          myFreeRolls: s.myFreeRolls,
          myShopLocked: s.myShopLocked,
          level: me?.level ?? 3,
          xp: me?.xp ?? 0,
          xpReq: me?.xpReq ?? 0,
          selectedUnit: sel,
          canSellSelected: canSell,
        };
      })
    );
  const setSelectedUnitUid = useGameStore((s) => s.setSelectedUnitUid);

  const canUseShop = phase === 'prep' || phase === 'combat';
  const isMaxLevel = level >= MAX_LEVEL;
  const odds = SHOP_ODDS[level] ?? SHOP_ODDS[MAX_LEVEL];

  return (
    <div className="panel ebt-econ-panel ebt-interactive">
      <div className="ebt-econ-top">
        <span className="gold">
          <GameIcon name="ui_gold" size={15} />
          {myGold}G <span className="interest">(+{myInterest})</span>
        </span>
        {isMaxLevel ? (
          <span className="ebt-maxlv-badge">MAX LV.{MAX_LEVEL}</span>
        ) : (
          <span className="lv">
            Lv.{level} <span className="xp">{xp}/{xpReq}</span>
          </span>
        )}
      </div>

      <div className="ebt-odds-row">
        {odds.map((pct, i) => {
          const tier = SHOP_TIERS[i];
          const label =
            tier === 5
              ? 'Tỷ lệ Bậc 5 (dùng chung 5G / 7G / 9G đã mở khóa)'
              : `Tỷ lệ ra tướng Bậc ${tier} (${tier}G)`;
          return (
            <span key={tier} title={label} style={{ color: TIER_COLORS[tier] }}>
              {pct}%
            </span>
          );
        })}
      </div>

      <div className="ebt-econ-btns">
        <button
          className="btn btn-primary"
          style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 3 }}
          disabled={!canUseShop || isMaxLevel || myGold < BUY_XP_COST}
          onClick={() => {
            NetClient.send({ type: 'buy_xp' });
            AudioManager.playSfx('sfx_tech');
          }}
        >
          <GameIcon name="ui_xp" size={12} invert />
          <span>{isMaxLevel ? `MAX LV.${MAX_LEVEL}` : `EXP [G] ${BUY_XP_COST}G`}</span>
        </button>
        <button
          className="btn btn-gold"
          style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 3 }}
          disabled={!canUseShop || (myFreeRolls <= 0 && myGold < ROLL_COST)}
          onClick={() => {
            NetClient.send({ type: 'roll_shop' });
            AudioManager.playSfx('sfx_dice');
          }}
        >
          <GameIcon name="ui_roll" size={12} />
          <span>Roll [D] {myFreeRolls > 0 ? `(${myFreeRolls})` : `${ROLL_COST}G`}</span>
        </button>
      </div>

      <div className="ebt-econ-btns">
        <button
          className="btn"
          style={{ fontSize: 10.5, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 3 }}
          onClick={() => NetClient.send({ type: 'toggle_shop_lock' })}
        >
          <GameIcon name={myShopLocked ? 'ui_lock' : 'ui_unlock'} size={12} />
          <span>{myShopLocked ? 'Đã Khóa' : 'Khóa Shop'}</span>
        </button>
        <button
          className="btn"
          style={{ fontSize: 10.5, borderColor: canSellSelected ? '#dc2626' : undefined, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 3 }}
          disabled={!canSellSelected}
          onClick={() => {
            if (!selectedUnit) return;
            NetClient.send({ type: 'sell_unit', uid: selectedUnit.uid });
            setSelectedUnitUid(null);
          }}
        >
          <GameIcon name="ui_sell" size={12} />
          <span>
            {selectedUnit
              ? `Bán +${SELL_VALUES[BEAST_DEFS[selectedUnit.defId].cost][selectedUnit.star]}G`
              : 'Bán [E/X]'}
          </span>
        </button>
      </div>
    </div>
  );
});

/**
 * Isolated 5-Card Shop Bar using useShallow on stable store references + static pre-baked WebP portraits.
 * Derived arrays are memoized outside the selector so pressing Roll [D] causes zero stalls or update loops!
 */
const ShopCardsBar = memo(function ShopCardsBar() {
  const { myShop, myGold, phase, mode, myBoard, myBench, partnerBoard, emblemTrait, partnerEmblemTrait } =
    useGameStore(useShallow(selectShopBarSlice));
  const setHoveredTooltip = useGameStore((s) => s.setHoveredTooltip);

  const allOwned = useMemo(() => [...myBoard, ...myBench], [myBoard, myBench]);
  const traitSet = useMemo(() => {
    const combined = mode === 'coop' ? [...myBoard, ...partnerBoard] : myBoard;
    const emblems = mode === 'coop' ? [emblemTrait, partnerEmblemTrait] : [emblemTrait];
    return new Set(countBoardTraits(combined, emblems).map((t) => t.id));
  }, [myBoard, partnerBoard, mode, emblemTrait, partnerEmblemTrait]);

  const canUseShop = phase === 'prep' || phase === 'combat';

  return (
    <div className="panel ebt-shop-panel ebt-interactive">
      {myShop.map((slot, idx) => {
        if (!slot.defId) return <div key={idx} className="ebt-shop-card bought" />;

        const def = BEAST_DEFS[slot.defId];
        const portrait = PortraitCache.getPortraitUrl(def.id);
        const c1 = allOwned.filter((u) => u.defId === def.id && u.star === 1).length;
        const c2 = allOwned.filter((u) => u.defId === def.id && u.star === 2).length;
        const will3Star = c1 >= 2 && c2 >= 2;
        const will2Star = c1 >= 2;
        const hasOne = c1 === 1;
        const addsTrait = traitSet.has(def.origin) || traitSet.has(def.element);
        const cantAfford = myGold < def.cost;
        const tierCol = TIER_COLORS[def.cost];

        const isSeven = def.cost === 7;
        const isNine = def.cost === 9;
        const dmgMeta = DAMAGE_TYPE_META[def.damageType];
        const tierHeader = isNine
          ? `9G · Thần Quái · Bậc 5 (Roll chung 5G/7G/9G)`
          : isSeven
            ? `7G · Thần Thú · Bậc 5 (Roll chung 5G/7G/9G)`
            : `${def.cost}G · Bậc ${def.rollTier}`;
        const tip =
          `${def.name} (${tierHeader} · ${def.slotCost} Slot)\n` +
          `Loại ST: ${dmgMeta.short} (${dmgMeta.full})\n` +
          `${ALL_TRAITS[def.origin].name} · ${ALL_TRAITS[def.element].name} · Tầm ${def.range}\n` +
          `HP: ${def.hp[0]} / ${def.hp[1]} / ${def.hp[2]}\n` +
          `STVL (ATK): ${def.ad[0]} / ${def.ad[1]} / ${def.ad[2]}\n` +
          `${def.skillName}: ${def.skillDesc}`;

        return (
          <button
            key={`${def.id}_${idx}`}
            disabled={slot.bought || !canUseShop}
            className={`ebt-shop-card ${isNine ? 'tier-9' : isSeven ? 'tier-7' : ''} ${slot.bought ? 'bought' : ''} ${will2Star && !slot.bought ? 'merge-pulse' : ''}`}
            style={{ borderColor: will3Star ? '#eab308' : will2Star ? '#0284c7' : isSeven || isNine ? undefined : tierCol }}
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
            {!slot.bought && (will3Star || will2Star || hasOne || addsTrait || isSeven || isNine) && (
              <div className="ebt-badge-row">
                {isNine && <span className="ebt-badge tier9">Thần Quái</span>}
                {isSeven && <span className="ebt-badge tier7">7G</span>}
                {(isNine || isSeven) && <span className="ebt-badge roll5">Bậc 5</span>}
                {will3Star && <span className="ebt-badge gold">3★!</span>}
                {!will3Star && will2Star && <span className="ebt-badge cyan">2★!</span>}
                {!will2Star && hasOne && <span className="ebt-badge slate">+1</span>}
                {!will2Star && addsTrait && <span className="ebt-badge green">+HỆ</span>}
              </div>
            )}

            <div className="ebt-shop-portrait" style={{ borderColor: `${tierCol}88` }}>
              {portrait ? (
                <img src={portrait} alt={def.name} decoding="async" draggable={false} />
              ) : (
                <div className="ebt-shop-portrait-fallback" style={{ color: tierCol }}>
                  <GameIcon name={ALL_TRAITS[def.origin].icon} size={28} tint={ALL_TRAITS[def.origin].color} badge />
                </div>
              )}
              <span className="ebt-shop-key">[{idx + 1}]</span>
              <span className={`ebt-dmg-tag ebt-shop-dmg ${def.damageType}`}>{dmgMeta.short}</span>
              {def.slotCost === 2 && <span className="ebt-slot2-tag">2 SLOT</span>}
            </div>

            <div className="ebt-shop-meta">
              <div className="ebt-shop-name">
                {def.name}
              </div>
              <div className="ebt-shop-footer">
                <div className="ebt-shop-traits">
                  <GameIcon name={ALL_TRAITS[def.origin].icon} size={15} tint={ALL_TRAITS[def.origin].color} badge />
                  <GameIcon name={ALL_TRAITS[def.element].icon} size={15} tint={ALL_TRAITS[def.element].color} badge />
                  <span className="trait-lbl">{ALL_TRAITS[def.origin].name}</span>
                </div>
                <div className={`ebt-shop-price ${cantAfford ? 'poor' : ''}`}>
                  <GameIcon name="ui_gold" size={13} />
                  <span>{def.cost}G</span>
                </div>
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
});

export function BottomDock() {
  const show = useGameStore((s) => Boolean(s.roomState && s.roomState.phase !== 'lobby'));
  if (!show) return null;

  return (
    <div className="ebt-bottom">
      <EconPanel />
      <ShopCardsBar />
    </div>
  );
}
