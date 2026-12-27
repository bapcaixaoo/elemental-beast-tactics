import {
  ALL_ELEMENTS,
  ALL_ORIGINS,
  ALL_TRAITS,
  BEAST_LIST,
  ITEM_DEFS,
  SIGIL_IDS,
  STARTER_COMPS,
  combineSigils,
} from '@ebt/shared';
import { useGameStore } from '../store/gameStore';

export function CompendiumModal() {
  const open = useGameStore((s) => s.compendiumOpen);
  const tab = useGameStore((s) => s.compendiumTab);
  const setOpen = useGameStore((s) => s.setCompendiumOpen);
  const pinnedCompId = useGameStore((s) => s.pinnedCompId);
  const setPinnedCompId = useGameStore((s) => s.setPinnedCompId);

  if (!open) return null;

  return (
    <div className="ebt-modal-backdrop" onClick={() => setOpen(false)}>
      <div
        className="panel"
        style={{ width: 880, maxWidth: '95vw', maxHeight: '86vh', padding: 18, display: 'flex', flexDirection: 'column', gap: 10 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', gap: 6 }}>
            {([
              ['traits', 'Tộc / Hệ & Khắc Chế'],
              ['items', 'Ma Trận 15 Trang Bị'],
              ['evolutions', '25 Dòng Tiến Hóa'],
              ['comps', 'Đội Hình Gợi Ý'],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                className={`btn ${tab === id ? 'btn-primary' : ''}`}
                onClick={() => setOpen(true, id)}
              >
                {label}
              </button>
            ))}
          </div>
          <button className="btn" onClick={() => setOpen(false)}>✖ Đóng [Esc]</button>
        </div>

        <div style={{ overflowY: 'auto', flex: 1, paddingRight: 4 }}>
          {tab === 'traits' && (
            <div>
              <div style={{ padding: 8, borderRadius: 8, background: 'rgba(15,23,42,0.8)', marginBottom: 10, fontSize: 12 }}>
                <b>Vòng Tương Khắc Nguyên Tố:</b> 🔥 Hỏa → 🌿 Độc → ⚡ Lôi → ❄️ Băng → 🔥 Hỏa (<b>+12%</b> sát thương) · ☀️ Thánh Quang ↔ 🌑 Hắc Ám (<b>+10%</b>)
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                {[...ALL_ORIGINS, ...ALL_ELEMENTS].map((tid) => {
                  const def = ALL_TRAITS[tid];
                  return (
                    <div key={tid} style={{ padding: 8, borderRadius: 8, background: 'rgba(15,23,42,0.75)', borderLeft: `3px solid ${def.color}` }}>
                      <div style={{ fontWeight: 800, fontSize: 13 }}>{def.icon} {def.name} <span style={{ fontSize: 10.5, color: '#94a3b8' }}>({def.subtitle})</span></div>
                      <div style={{ fontSize: 11, color: '#cbd5e1', marginTop: 3 }}>
                        <div><b>(2)</b> {def.bonuses[0]}</div>
                        <div><b>(4)</b> {def.bonuses[1]}</div>
                        <div><b>(6)</b> {def.bonuses[2]}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'items' && (
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
              <thead>
                <tr>
                  <th style={{ padding: 6 }}>+</th>
                  {SIGIL_IDS.map((s) => (
                    <th key={s} style={{ padding: 6, color: ITEM_DEFS[s].color }}>
                      {ITEM_DEFS[s].icon} {ITEM_DEFS[s].name.replace('Ấn ', '')}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {SIGIL_IDS.map((row) => (
                  <tr key={row}>
                    <td style={{ padding: 6, fontWeight: 800, color: ITEM_DEFS[row].color }}>
                      {ITEM_DEFS[row].icon} {ITEM_DEFS[row].name.replace('Ấn ', '')}
                    </td>
                    {SIGIL_IDS.map((col) => {
                      if (row === col) {
                        return <td key={col} style={{ textAlign: 'center', color: '#475569', background: 'rgba(2,6,23,0.4)' }}>—</td>;
                      }
                      const cid = combineSigils(row, col);
                      const cdef = cid ? ITEM_DEFS[cid] : null;
                      return (
                        <td
                          key={col}
                          title={cdef ? `${cdef.name}\n${cdef.statsLabel}\n${cdef.passive ?? ''}` : ''}
                          style={{ padding: 5, textAlign: 'center', border: '1px solid rgba(148,163,184,0.16)', background: 'rgba(15,23,42,0.7)' }}
                        >
                          <div style={{ fontSize: 15 }}>{cdef?.icon}</div>
                          <div style={{ fontSize: 9.5, color: '#e2e8f0' }}>{cdef?.name}</div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'evolutions' && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
              {BEAST_LIST.filter((b) => b.hasEvolution).map((b) => (
                <div key={b.id} style={{ padding: 8, borderRadius: 8, background: 'rgba(15,23,42,0.75)', border: '1px solid rgba(148,163,184,0.18)' }}>
                  <div style={{ fontWeight: 800, fontSize: 12.5 }}>
                    {ALL_TRAITS[b.origin].icon}{ALL_TRAITS[b.element].icon} {b.name} ({b.cost}G)
                  </div>
                  <div style={{ fontSize: 10.5, color: '#7dd3fc', marginTop: 2 }}>
                    1★ {b.models[0].split('/').pop()?.replace('.glb', '')} → 2★ {b.models[1].split('/').pop()?.replace('.glb', '')} → 3★ {b.models[2].split('/').pop()?.replace('.glb', '')}
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'comps' && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              {STARTER_COMPS.map((c) => {
                const pinned = pinnedCompId === c.id;
                return (
                  <div key={c.id} style={{ padding: 12, borderRadius: 10, background: 'rgba(15,23,42,0.8)', border: `2px solid ${pinned ? '#4ade80' : c.color}` }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <b style={{ fontSize: 14, color: c.color }}>{c.name}</b>
                      <span style={{ fontSize: 10.5, color: '#94a3b8' }}>Độ khó: {c.difficulty}</span>
                    </div>
                    <p style={{ fontSize: 11.5, color: '#cbd5e1', margin: '6px 0' }}>{c.summary}</p>
                    <button
                      className={`btn ${pinned ? 'btn-ready-on' : 'btn-primary'}`}
                      onClick={() => setPinnedCompId(pinned ? null : c.id)}
                    >
                      {pinned ? '✅ Đang ghim gợi ý trong Shop' : '📌 Ghim gợi ý đội hình này'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
