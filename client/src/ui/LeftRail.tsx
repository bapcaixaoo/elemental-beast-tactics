import {
  ALL_TRAITS,
  ITEM_DEFS,
  combineSigils,
  countBoardTraits,
  isSigil,
} from '@ebt/shared';
import { useGameStore } from '../store/gameStore';
import { AudioManager } from '../audio/AudioManager';

export function LeftRail() {
  const st = useGameStore((s) => s.roomState);
  const draggingItemIndex = useGameStore((s) => s.draggingItemIndex);
  const draggingRemover = useGameStore((s) => s.draggingRemover);
  const setDraggingItemIndex = useGameStore((s) => s.setDraggingItemIndex);
  const setDraggingRemover = useGameStore((s) => s.setDraggingRemover);
  const setHoveredItemPreview = useGameStore((s) => s.setHoveredItemPreview);

  if (!st || st.phase === 'lobby') return null;

  const me = st.players[st.mySide];
  const traits = countBoardTraits(me.board, me.emblemTrait);

  return (
    <div className="ebt-left-rail">
      {/* Active Traits */}
      <div className="panel ebt-rail-card ebt-interactive" style={{ flex: 1 }}>
        <div style={{ fontSize: 10.5, fontWeight: 800, color: '#94a3b8', marginBottom: 5 }}>
          TỘC & HỆ ({me.boardUnits}/{me.maxBoardUnits} THÚ)
        </div>
        {traits.length === 0 && (
          <div style={{ fontSize: 11, color: '#64748b' }}>Đặt thú lên sân để kích hoạt cộng hưởng.</div>
        )}
        {traits.map((t) => {
          const def = ALL_TRAITS[t.id];
          const nextIdx = t.tier === 0 ? 0 : t.tier === 1 ? 1 : 2;
          const tip = `${def.icon} ${def.name} (${t.count}/6)\n• 2: ${def.bonuses[0]}\n• 4: ${def.bonuses[1]}\n• 6: ${def.bonuses[2]}`;
          return (
            <div
              key={t.id}
              className={`ebt-trait-row tier-${t.tier}`}
              title={tip}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <span>{def.icon}</span>
                <span style={{ fontWeight: t.tier > 0 ? 700 : 500, color: t.tier > 0 ? '#f8fafc' : '#94a3b8' }}>
                  {def.name}
                </span>
              </span>
              <span style={{ fontSize: 10.5, fontWeight: 800, color: t.tier > 0 ? def.color : '#64748b' }}>
                {t.count}/{def.thresholds[nextIdx]}
              </span>
            </div>
          );
        })}
      </div>

      {/* Item / Sigil Bag + Remover */}
      <div className="panel ebt-rail-card ebt-interactive" style={{ maxHeight: 168 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 }}>
          <span style={{ fontSize: 10.5, fontWeight: 800, color: '#94a3b8' }}>KHO ẤN & TRANG BỊ</span>
          <span style={{ fontSize: 10, color: '#facc15' }}>Chọn rồi click thú</span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 4 }}>
          {me.items.map((itemId, idx) => {
            const def = ITEM_DEFS[itemId];
            const selected = draggingItemIndex === idx;
            const previewList = isSigil(itemId)
              ? me.items
                  .filter((o, oi) => oi !== idx && isSigil(o) && o !== itemId)
                  .map((o) => {
                    const c = combineSigils(itemId, o);
                    return c ? `${ITEM_DEFS[o].icon}→${ITEM_DEFS[c].name}` : '';
                  })
                  .filter(Boolean)
                  .slice(0, 2)
                  .join(' · ')
              : def.passive ?? '';

            return (
              <button
                key={`${itemId}_${idx}`}
                className="btn"
                style={{
                  padding: '6px 2px',
                  fontSize: 16,
                  borderColor: selected ? '#facc15' : def.color,
                  background: selected ? 'rgba(250,204,21,0.22)' : 'rgba(15,23,42,0.9)',
                }}
                onClick={() => {
                  setDraggingItemIndex(selected ? null : idx);
                  AudioManager.playSfx('ui_select');
                }}
                onMouseEnter={(e) => {
                  setHoveredItemPreview({
                    text: `${def.icon} ${def.name}\n${def.statsLabel}${previewList ? `\n${previewList}` : ''}`,
                    color: def.color,
                    x: e.clientX + 12,
                    y: e.clientY - 12,
                  });
                }}
                onMouseLeave={() => setHoveredItemPreview(null)}
              >
                {def.icon}
              </button>
            );
          })}

          {me.removers > 0 && (
            <button
              className="btn"
              title="Búa Tách Trang Bị — click chọn rồi click lên thú để tháo đồ"
              style={{
                padding: '6px 2px',
                fontSize: 13,
                borderColor: draggingRemover ? '#facc15' : '#94a3b8',
                background: draggingRemover ? 'rgba(250,204,21,0.22)' : undefined,
              }}
              onClick={() => {
                setDraggingRemover(!draggingRemover);
                AudioManager.playSfx('ui_select');
              }}
            >
              🔨{me.removers}
            </button>
          )}
        </div>
        {me.items.length === 0 && (
          <div style={{ fontSize: 10.5, color: '#64748b', marginTop: 4 }}>Chưa có ấn — săn Rương PvE R3/R7/R11!</div>
        )}
      </div>
    </div>
  );
}
