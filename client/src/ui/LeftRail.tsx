import {
  ALL_TRAITS,
  ITEM_DEFS,
  combineSigils,
  countBoardTraits,
  isSigil,
} from '@ebt/shared';
import { useGameStore } from '../store/gameStore';
import { AudioManager } from '../audio/AudioManager';
import { TraitIcon } from './TraitIcon';
import { EmoteIcon } from './EmoteIcon';

/**
 * Ultra-minimal icon-only Left Rail:
 * - Traits show ONLY <TraitIcon /> + count/next (ZERO trait name text on HUD!)
 * - Full trait info appears cleanly in hover tooltip.
 */
export function LeftRail() {
  const st = useGameStore((s) => s.roomState);
  const draggingItemIndex = useGameStore((s) => s.draggingItemIndex);
  const draggingRemover = useGameStore((s) => s.draggingRemover);
  const setDraggingItemIndex = useGameStore((s) => s.setDraggingItemIndex);
  const setDraggingRemover = useGameStore((s) => s.setDraggingRemover);
  const setHoveredTooltip = useGameStore((s) => s.setHoveredTooltip);

  if (!st || st.phase === 'lobby') return null;

  const me = st.players[st.mySide];
  const combinedBoard =
    st.mode === 'coop' ? [...st.players[0].board, ...st.players[1].board] : me.board;
  const traits = countBoardTraits(combinedBoard, me.emblemTrait);

  return (
    <div className="ebt-left-rail">
      {/* Icon-only Traits column */}
      <div className="panel ebt-icon-rail ebt-interactive">
        {traits.length === 0 && (
          <div style={{ textAlign: 'center', opacity: 0.5, padding: '6px 0' }}>
            <EmoteIcon name="emote_dots3" size={16} />
          </div>
        )}
        {traits.map((t) => {
          const def = ALL_TRAITS[t.id];
          const nextIdx = t.tier === 0 ? 0 : t.tier === 1 ? 1 : 2;
          const tip = `${def.name} (${t.count}/6)\n• (2) ${def.bonuses[0]}\n• (4) ${def.bonuses[1]}\n• (6) ${def.bonuses[2]}`;
          return (
            <div
              key={t.id}
              className={`ebt-trait-chip tier-${t.tier}`}
              onMouseEnter={(e) =>
                setHoveredTooltip({ text: tip, color: def.color, x: e.clientX + 14, y: e.clientY - 12 })
              }
              onMouseMove={(e) =>
                setHoveredTooltip({ text: tip, color: def.color, x: e.clientX + 14, y: e.clientY - 12 })
              }
              onMouseLeave={() => setHoveredTooltip(null)}
            >
              <TraitIcon id={t.id} size={18} />
              <span className="cnt" style={{ color: t.tier > 0 ? '#0f172a' : '#475569' }}>
                {t.count}/{def.thresholds[nextIdx]}
              </span>
            </div>
          );
        })}
      </div>

      {/* Compact Item / Sigil Bag + Remover */}
      {(me.items.length > 0 || me.removers > 0) && (
        <div className="panel ebt-item-rail ebt-interactive">
          {me.items.map((itemId, idx) => {
            const def = ITEM_DEFS[itemId];
            const selected = draggingItemIndex === idx;
            const combos = isSigil(itemId)
              ? Array.from(new Set(me.items.filter((o, oi) => oi !== idx && isSigil(o))))
                  .map((o) => {
                    const c = combineSigils(itemId, o);
                    return c ? `+ ${ITEM_DEFS[o].name.replace('Ấn ', '')} → ${ITEM_DEFS[c].name}` : '';
                  })
                  .filter(Boolean)
                  .slice(0, 4)
                  .join('\n')
              : def.passive ?? '';
            const tip = `${def.name}\n${def.statsLabel}${combos ? `\n${combos}` : ''}`;

            return (
              <button
                key={`${itemId}_${idx}`}
                className="btn ebt-item-btn"
                style={{
                  borderColor: selected ? '#eab308' : def.color,
                  background: selected ? 'rgba(250,204,21,0.38)' : 'rgba(255,255,255,0.9)',
                }}
                onClick={() => {
                  setDraggingItemIndex(selected ? null : idx);
                  AudioManager.playSfx('ui_select');
                }}
                onMouseEnter={(e) =>
                  setHoveredTooltip({ text: tip, color: def.color, x: e.clientX + 14, y: e.clientY - 24 })
                }
                onMouseLeave={() => setHoveredTooltip(null)}
              >
                <span style={{ fontSize: 15 }}>{def.icon}</span>
              </button>
            );
          })}

          {me.removers > 0 && (
            <button
              className="btn ebt-item-btn"
              style={{
                borderColor: draggingRemover ? '#eab308' : '#64748b',
                background: draggingRemover ? 'rgba(250,204,21,0.38)' : 'rgba(255,255,255,0.9)',
                color: '#0f172a',
              }}
              onClick={() => {
                setDraggingRemover(!draggingRemover);
                AudioManager.playSfx('ui_select');
              }}
              onMouseEnter={(e) =>
                setHoveredTooltip({
                  text: `Búa Tách Trang Bị (${me.removers})\nChọn rồi click lên linh thú để tháo toàn bộ đồ.`,
                  color: '#cbd5e1',
                  x: e.clientX + 14,
                  y: e.clientY - 24,
                })
              }
              onMouseLeave={() => setHoveredTooltip(null)}
            >
              <span style={{ fontSize: 11, fontWeight: 800 }}>x{me.removers}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
