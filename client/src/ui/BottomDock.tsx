import { useState } from 'react';
import {
  ALL_TRAITS,
  BEAST_DEFS,
  BUY_XP_COST,
  ROLL_COST,
  SELL_VALUES,
  SHOP_ODDS,
  SPELLS_BY_SLOT,
  SPELL_DEFS,
  STARTER_COMPS,
  TIER_COLORS,
  countBoardTraits,
  type SpellSlot,
} from '@ebt/shared';
import { useGameStore } from '../store/gameStore';
import { NetClient } from '../net/NetClient';
import { AudioManager } from '../audio/AudioManager';

export function BottomDock() {
  const st = useGameStore((s) => s.roomState);
  const combatSpirit = useGameStore((s) => s.combatSpirit);
  const combatCooldowns = useGameStore((s) => s.combatCooldowns);
  const activeSpellSlot = useGameStore((s) => s.activeSpellSlot);
  const setActiveSpellSlot = useGameStore((s) => s.setActiveSpellSlot);
  const selectedUnitUid = useGameStore((s) => s.selectedUnitUid);
  const setSelectedUnitUid = useGameStore((s) => s.setSelectedUnitUid);
  const pinnedCompId = useGameStore((s) => s.pinnedCompId);
  const [swapSlot, setSwapSlot] = useState<SpellSlot | null>(null);

  if (!st || st.phase === 'lobby') return null;

  const me = st.players[st.mySide];
  const isCombat = st.phase === 'combat';
  const spirit = isCombat ? combatSpirit : me.spirit;
  const odds = SHOP_ODDS[me.level] ?? SHOP_ODDS[9];
  const pinned = STARTER_COMPS.find((c) => c.id === pinnedCompId);
  const currentTraits = new Set(countBoardTraits(me.board, me.emblemTrait).map((t) => t.id));
  const selectedUnit = selectedUnitUid ? [...me.board, ...me.bench].find((u) => u.uid === selectedUnitUid) : undefined;

  return (
    <div className="ebt-bottom">
      {/* Left: 3 Active Tamer Spells (Q/W/E) + Spirit Energy */}
      <div className="panel ebt-spells-panel ebt-interactive">
        <div className="ebt-spirit-bar">
          <div className="ebt-spirit-fill" style={{ width: `${Math.min(100, spirit)}%` }} />
          <div className="ebt-spirit-label">💠 LINH LỰC: {Math.round(spirit)} / 100</div>
        </div>

        <div className="ebt-spell-row">
          {(['Q', 'W', 'E'] as SpellSlot[]).map((slot) => {
            const spId = me.spells[slot];
            const sp = SPELL_DEFS[spId];
            const cd = isCombat ? combatCooldowns[slot] : 0;
            const cost = me.augments.includes('aug_g_spellmaster') ? Math.round(sp.cost * 0.8) : sp.cost;
            const isActive = activeSpellSlot === slot;
            const canCast = isCombat && cd <= 0 && spirit >= cost;

            return (
              <button
                key={slot}
                className={`ebt-spell-btn ${isActive ? 'active' : ''}`}
                style={{ borderColor: isActive ? '#facc15' : canCast ? sp.color : undefined }}
                title={`${sp.name} (${sp.code})\nTiêu hao: ${cost} Linh Lực | Hồi: ${sp.cooldown}s\n${sp.summary}`}
                onClick={() => {
                  if (st.phase === 'prep') {
                    setSwapSlot(swapSlot === slot ? null : slot);
                    AudioManager.playSfx('ui_switch');
                  } else if (isCombat) {
                    setActiveSpellSlot(isActive ? null : slot);
                    AudioManager.playSfx('ui_select');
                  }
                }}
              >
                <span className="ebt-spell-key">{slot}</span>
                <span style={{ fontSize: 20, lineHeight: 1 }}>{sp.icon}</span>
                <span style={{ fontSize: 9.5, fontWeight: 700, textAlign: 'center', lineHeight: 1.1 }}>
                  {sp.code}
                </span>
                <span className="ebt-spell-cost">
                  {cd > 0 ? `${cd.toFixed(1)}s` : `${cost}💠`}
                </span>
              </button>
            );
          })}
        </div>

        {swapSlot && st.phase === 'prep' && (
          <div
            className="panel"
            style={{
              position: 'absolute',
              bottom: 126,
              left: 0,
              width: 290,
              padding: 8,
              zIndex: 30,
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
            }}
          >
            <div style={{ fontSize: 10.5, fontWeight: 800, color: '#facc15' }}>
              ĐỔI PHÉP NHÓM [{swapSlot}]
            </div>
            {SPELLS_BY_SLOT[swapSlot].map((sid) => {
              const sdef = SPELL_DEFS[sid];
              return (
                <button
                  key={sid}
                  className={`btn ${me.spells[swapSlot] === sid ? 'btn-primary' : ''}`}
                  style={{ textAlign: 'left', padding: '5px 8px' }}
                  onClick={() => {
                    NetClient.send({ type: 'set_spell', slot: swapSlot, spellId: sid });
                    setSwapSlot(null);
                    AudioManager.playSfx('ui_confirm');
                  }}
                >
                  <div>{sdef.icon} <b>{sdef.name}</b> ({sdef.cost}💠)</div>
                  <div style={{ fontSize: 10, color: '#cbd5e1', fontWeight: 400 }}>{sdef.summary}</div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Center: 5-Card Shop */}
      <div className="panel ebt-shop-panel ebt-interactive">
        {me.shop.map((slot, idx) => {
          if (!slot.defId) {
            return <div key={idx} className="ebt-shop-card bought" />;
          }
          const def = BEAST_DEFS[slot.defId];
          const copies = [...me.board, ...me.bench].filter((u) => u.defId === def.id && u.star === 1).length;
          const isPair = copies >= 2;
          const isOne = copies === 1;
          const isPinned = pinned?.coreBeasts.includes(def.id);
          const addsSynergy = !me.board.some((u) => u.defId === def.id) && (currentTraits.has(def.origin) || currentTraits.has(def.element));
          const cantAfford = me.gold < def.cost;

          return (
            <button
              key={`${def.id}_${idx}`}
              disabled={slot.bought || st.phase !== 'prep'}
              className={`ebt-shop-card ${slot.bought ? 'bought' : ''} ${isPair && !slot.bought ? 'merge-pulse' : ''}`}
              style={{ borderColor: isPair ? '#facc15' : TIER_COLORS[def.cost] }}
              onClick={() => {
                if (cantAfford) {
                  AudioManager.playSfx('sfx_error');
                  return;
                }
                NetClient.send({ type: 'buy_shop', index: idx });
                AudioManager.playSfx('sfx_buy');
              }}
            >
              {!slot.bought && (isPair || isOne || isPinned || addsSynergy) && (
                <div className="ebt-badge-row">
                  {isPair && <span className="ebt-badge">★ LÊN 2★</span>}
                  {!isPair && isOne && <span className="ebt-badge" style={{ background: '#7dd3fc' }}>+1 CẶP</span>}
                  {isPinned && <span className="ebt-badge" style={{ background: '#4ade80' }}>GỢI Ý</span>}
                  {!isPair && addsSynergy && <span className="ebt-badge" style={{ background: '#e2e8f0' }}>+HỆ</span>}
                </div>
              )}

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 10, color: '#94a3b8', fontWeight: 700 }}>[{idx + 1}]</span>
                  <span style={{ fontSize: 12, fontWeight: 800, color: '#facc15' }}>{def.cost}G</span>
                </div>
                <div style={{ fontSize: 12, fontWeight: 800, color: TIER_COLORS[def.cost], marginTop: 2, lineHeight: 1.15 }}>
                  {def.name}
                </div>
              </div>

              <div style={{ fontSize: 10, color: '#cbd5e1', display: 'flex', flexDirection: 'column', gap: 1 }}>
                <span>{ALL_TRAITS[def.origin].icon} {ALL_TRAITS[def.origin].name}</span>
                <span>{ALL_TRAITS[def.element].icon} {ALL_TRAITS[def.element].name}</span>
              </div>
              <div style={{ fontSize: 9.5, color: '#94a3b8' }}>
                {def.hasEvolution ? '🧬 Tiến hóa 3D' : '👑 Đơn hình'}
              </div>
            </button>
          );
        })}
      </div>

      {/* Right: Economy / Roll / Level / Sell */}
      <div className="panel ebt-spells-panel ebt-interactive" style={{ padding: '6px 8px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: 13, fontWeight: 800, color: '#facc15' }}>
            🪙 {me.gold}G <span style={{ fontSize: 10, color: '#4ade80' }}>(+{me.interest})</span>
          </span>
          <span style={{ fontSize: 11, fontWeight: 700, color: '#38bdf8' }}>
            Lv.{me.level} ({me.xp}/{me.xpReq || 'MAX'})
          </span>
        </div>

        <div style={{ fontSize: 9.5, color: '#94a3b8', display: 'flex', justifyContent: 'space-between' }}>
          <span style={{ color: TIER_COLORS[1] }}>{odds[0]}%</span>
          <span style={{ color: TIER_COLORS[2] }}>{odds[1]}%</span>
          <span style={{ color: TIER_COLORS[3] }}>{odds[2]}%</span>
          <span style={{ color: TIER_COLORS[4] }}>{odds[3]}%</span>
          <span style={{ color: TIER_COLORS[5] }}>{odds[4]}%</span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 5 }}>
          <button
            className="btn btn-primary"
            disabled={st.phase !== 'prep' || me.level >= 9 || me.gold < BUY_XP_COST}
            onClick={() => {
              NetClient.send({ type: 'buy_xp' });
              AudioManager.playSfx('sfx_tech');
            }}
          >
            EXP [G] {BUY_XP_COST}G
          </button>
          <button
            className="btn btn-gold"
            disabled={st.phase !== 'prep' || (me.freeRolls <= 0 && me.gold < ROLL_COST)}
            onClick={() => {
              NetClient.send({ type: 'roll_shop' });
              AudioManager.playSfx('sfx_dice');
            }}
          >
            Roll [D] {me.freeRolls > 0 ? `FREE(${me.freeRolls})` : `${ROLL_COST}G`}
          </button>
        </div>

        <div style={{ display: 'flex', gap: 5 }}>
          <button
            className="btn"
            style={{ flex: 1, fontSize: 10.5 }}
            onClick={() => NetClient.send({ type: 'toggle_shop_lock' })}
          >
            {me.shopLocked ? '🔒 Đã Khóa' : '🔓 Khóa'}
          </button>
          <button
            className="btn"
            style={{ flex: 1, fontSize: 10.5, borderColor: selectedUnit ? '#ef4444' : undefined }}
            disabled={!selectedUnit || st.phase !== 'prep'}
            onClick={() => {
              if (!selectedUnit) return;
              NetClient.send({ type: 'sell_unit', uid: selectedUnit.uid });
              setSelectedUnitUid(null);
              AudioManager.playSfx('sfx_gold');
            }}
          >
            {selectedUnit
              ? `Bán +${SELL_VALUES[BEAST_DEFS[selectedUnit.defId].cost][selectedUnit.star]}G`
              : 'Bán [S]'}
          </button>
        </div>
      </div>
    </div>
  );
}
