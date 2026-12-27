import { useEffect, useState } from 'react';
import {
  ALL_AUGMENT_IDS,
  ALL_ELEMENTS,
  ALL_ORIGINS,
  ALL_TRAITS,
  AUGMENT_DEFS,
  BEAST_LIST,
  ELEMENTAL_HEX_DEFS,
  ITEM_DEFS,
  SHOP_ODDS,
  SIGIL_IDS,
  TIER_COLORS,
  combineSigils,
  type ElementId,
  type OriginId,
} from '@ebt/shared';
import { useGameStore } from '../store/gameStore';
import { PortraitCache } from '../engine/PortraitCache';
import { EmoteIcon } from './EmoteIcon';
import { TraitIcon } from './TraitIcon';

export function CodexModal() {
  const open = useGameStore((s) => s.codexOpen);
  const tab = useGameStore((s) => s.codexTab);
  const setOpen = useGameStore((s) => s.setCodexOpen);

  const [costFilter, setCostFilter] = useState<number>(0);
  const [originFilter, setOriginFilter] = useState<OriginId | 'all'>('all');
  const [elemFilter, setElemFilter] = useState<ElementId | 'all'>('all');
  const [slotFilter, setSlotFilter] = useState<0 | 1 | 2>(0);
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string>(BEAST_LIST[0].id);
  const [, setTick] = useState(0);

  useEffect(() => PortraitCache.subscribe(() => setTick((n) => n + 1)), []);

  if (!open) return null;

  const filtered = BEAST_LIST.filter((b) => {
    if (costFilter > 0 && b.cost !== costFilter) return false;
    if (originFilter !== 'all' && b.origin !== originFilter) return false;
    if (elemFilter !== 'all' && b.element !== elemFilter) return false;
    if (slotFilter > 0 && b.slotCost !== slotFilter) return false;
    if (search.trim() && !b.name.toLowerCase().includes(search.trim().toLowerCase())) return false;
    return true;
  });

  const selected = filtered.find((b) => b.id === selectedId) ?? filtered[0] ?? BEAST_LIST[0];

  return (
    <div className="ebt-modal-backdrop" onClick={() => setOpen(false)}>
      <div className="panel ebt-codex" onClick={(e) => e.stopPropagation()}>
        <div className="ebt-codex-head">
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {([
              ['beasts', 'Tất Cả Linh Thú (42)'],
              ['traits', 'Tộc & Hệ (7 × 6)'],
              ['items', 'Trang Bị & Cổ Vật'],
              ['rules', 'Luật Sàn Hex & Phím Tắt'],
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
          <button className="btn" onClick={() => setOpen(false)} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <EmoteIcon name="emote_cross" size={14} /> Đóng [Esc]
          </button>
        </div>

        <div className="ebt-codex-body">
          {/* TAB 1: All 42 Beasts */}
          {tab === 'beasts' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, height: '100%' }}>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Tìm tên linh thú..."
                  className="ebt-input"
                  style={{ width: 170 }}
                />
                <select value={costFilter} onChange={(e) => setCostFilter(Number(e.target.value))} className="ebt-input">
                  <option value={0}>Tất cả Bậc</option>
                  {[1, 2, 3, 4, 5].map((c) => <option key={c} value={c}>{c}G</option>)}
                </select>
                <select value={originFilter} onChange={(e) => setOriginFilter(e.target.value as OriginId | 'all')} className="ebt-input">
                  <option value="all">Tất cả Tộc</option>
                  {ALL_ORIGINS.map((o) => <option key={o} value={o}>{ALL_TRAITS[o].name}</option>)}
                </select>
                <select value={elemFilter} onChange={(e) => setElemFilter(e.target.value as ElementId | 'all')} className="ebt-input">
                  <option value="all">Tất cả Hệ</option>
                  {ALL_ELEMENTS.map((el) => <option key={el} value={el}>{ALL_TRAITS[el].name}</option>)}
                </select>
                <select value={slotFilter} onChange={(e) => setSlotFilter(Number(e.target.value) as 0 | 1 | 2)} className="ebt-input">
                  <option value={0}>1 & 2 Slot</option>
                  <option value={1}>1 Slot</option>
                  <option value={2}>Cự Thú 2 Slot</option>
                </select>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 310px', gap: 12, flex: 1, minHeight: 0 }}>
                <div style={{ overflowY: 'auto', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(126px, 1fr))', gap: 6, alignContent: 'start', paddingRight: 4 }}>
                  {filtered.map((b) => {
                    const p = PortraitCache.requestPortrait(b.id);
                    const active = selected.id === b.id;
                    return (
                      <button
                        key={b.id}
                        className="btn"
                        onClick={() => setSelectedId(b.id)}
                        style={{
                          padding: 6,
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          gap: 4,
                          borderColor: active ? '#facc15' : TIER_COLORS[b.cost],
                          background: active ? 'rgba(250,204,21,0.14)' : 'rgba(15,23,42,0.85)',
                        }}
                      >
                        <div style={{ position: 'relative', width: 58, height: 58, borderRadius: 8, overflow: 'hidden', border: `1px solid ${TIER_COLORS[b.cost]}66`, background: '#0b1220', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          {p ? <img src={p} alt={b.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <TraitIcon id={b.origin} size={28} />}
                          {b.slotCost === 2 && (
                            <span style={{ position: 'absolute', bottom: 1, right: 1, fontSize: 8.5, fontWeight: 900, background: '#f59e0b', color: '#0b1120', padding: '0 3px', borderRadius: 3 }}>2S</span>
                          )}
                        </div>
                        <div style={{ fontSize: 10.5, fontWeight: 700, color: TIER_COLORS[b.cost], textAlign: 'center', lineHeight: 1.15 }}>
                          {b.name}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 10 }}>
                          <TraitIcon id={b.origin} size={13} />
                          <TraitIcon id={b.element} size={13} />
                          <span style={{ color: '#facc15', fontWeight: 800 }}>{b.cost}G</span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Right detail card */}
                <div style={{ background: 'rgba(15,23,42,0.88)', borderRadius: 10, padding: 12, border: `1px solid ${TIER_COLORS[selected.cost]}`, overflowY: 'auto' }}>
                  <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 8 }}>
                    <div style={{ width: 72, height: 72, borderRadius: 10, overflow: 'hidden', border: `2px solid ${TIER_COLORS[selected.cost]}`, background: '#070d18', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      {PortraitCache.getCached(selected.id) ? (
                        <img src={PortraitCache.getCached(selected.id)!} alt={selected.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      ) : (
                        <TraitIcon id={selected.origin} size={36} />
                      )}
                    </div>
                    <div>
                      <div style={{ fontSize: 15, fontWeight: 900, color: TIER_COLORS[selected.cost] }}>{selected.name}</div>
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 2, fontSize: 11 }}>
                        <TraitIcon id={selected.origin} size={14} /> {ALL_TRAITS[selected.origin].name}
                        <TraitIcon id={selected.element} size={14} /> {ALL_TRAITS[selected.element].name}
                      </div>
                      <div style={{ fontSize: 11, color: '#facc15', marginTop: 3, fontWeight: 800 }}>
                        {selected.cost}G · {selected.slotCost === 2 ? 'CỰ THÚ 2 SLOT' : '1 Slot'} · Tầm {selected.range} ô
                      </div>
                    </div>
                  </div>

                  <table className="ebt-table" style={{ marginBottom: 8 }}>
                    <thead>
                      <tr>
                        <th>Chỉ số</th>
                        <th>1★</th>
                        <th style={{ color: '#7dd3fc' }}>2★</th>
                        <th style={{ color: '#facc15' }}>3★</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr><td>HP</td><td>{selected.hp[0]}</td><td>{selected.hp[1]}</td><td style={{ color: '#facc15', fontWeight: 800 }}>{selected.hp[2]}</td></tr>
                      <tr><td>ATK</td><td>{selected.ad[0]}</td><td>{selected.ad[1]}</td><td style={{ color: '#facc15', fontWeight: 800 }}>{selected.ad[2]}</td></tr>
                      <tr><td>Giáp / KP</td><td colSpan={3}>{selected.armor} / {selected.mr} · TĐ {selected.as.toFixed(2)} · Mana {selected.startMana}/{selected.maxMana}</td></tr>
                    </tbody>
                  </table>

                  <div style={{ fontSize: 11.5, marginBottom: 8, lineHeight: 1.4 }}>
                    <div style={{ fontWeight: 800, color: '#38bdf8' }}>{selected.skillName}</div>
                    <div style={{ color: '#e2e8f0' }}>{selected.skillDesc}</div>
                  </div>
                  <div style={{ padding: 7, borderRadius: 7, background: 'rgba(250,204,21,0.12)', border: '1px solid rgba(250,204,21,0.45)', fontSize: 11, lineHeight: 1.35, marginBottom: 8 }}>
                    <b style={{ color: '#facc15' }}>Đột Phá 3★:</b> {selected.star3BonusDesc}
                  </div>
                  <div style={{ fontSize: 10.5, color: '#94a3b8' }}>
                    <b>Chuỗi Hình Thái:</b>{' '}
                    {selected.models.map((m, i) => `${i + 1}★ ${m.split('/').pop()?.replace('.glb', '')}`).join(' → ')}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: Traits */}
          {tab === 'traits' && (
            <div>
              <div style={{ padding: 8, borderRadius: 8, background: 'rgba(15,23,42,0.85)', marginBottom: 10, fontSize: 12 }}>
                <b>Vòng Khắc Chế Nguyên Tố:</b> Hỏa → Độc → Lôi → Băng → Hỏa (<b>+12%</b> sát thương) · Thánh Quang ↔ Hắc Ám (<b>+10%</b>)
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                {[...ALL_ORIGINS, ...ALL_ELEMENTS].map((tid) => {
                  const def = ALL_TRAITS[tid];
                  const members = BEAST_LIST.filter((b) => b.origin === tid || b.element === tid);
                  return (
                    <div key={tid} style={{ padding: 10, borderRadius: 8, background: 'rgba(15,23,42,0.78)', borderLeft: `3px solid ${def.color}` }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 800, fontSize: 13 }}>
                        <TraitIcon id={tid} size={18} />
                        <span>{def.name}</span>
                        <span style={{ fontSize: 10.5, color: '#94a3b8', fontWeight: 500 }}>({def.subtitle})</span>
                      </div>
                      <div style={{ fontSize: 11, color: '#cbd5e1', marginTop: 4, lineHeight: 1.4 }}>
                        <div><b>(2)</b> {def.bonuses[0]}</div>
                        <div><b>(4)</b> {def.bonuses[1]}</div>
                        <div><b>(6)</b> {def.bonuses[2]}</div>
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 6 }}>
                        {members.map((m) => (
                          <span key={m.id} style={{ fontSize: 10, padding: '1px 5px', borderRadius: 4, background: 'rgba(30,41,59,0.9)', color: TIER_COLORS[m.cost] }}>
                            {m.name} ({m.cost}G)
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 3: Items & Augments */}
          {tab === 'items' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <h4 style={{ margin: '0 0 6px', color: '#38bdf8' }}>Bảng Ghép 6 Ấn → 15 Trang Bị Hoàn Chỉnh</h4>
                <table className="ebt-table">
                  <thead>
                    <tr>
                      <th>+</th>
                      {SIGIL_IDS.map((s) => (
                        <th key={s} style={{ color: ITEM_DEFS[s].color }}>
                          {ITEM_DEFS[s].icon} {ITEM_DEFS[s].name.replace('Ấn ', '')}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {SIGIL_IDS.map((row) => (
                      <tr key={row}>
                        <td style={{ fontWeight: 800, color: ITEM_DEFS[row].color }}>
                          {ITEM_DEFS[row].icon} {ITEM_DEFS[row].name.replace('Ấn ', '')}
                        </td>
                        {SIGIL_IDS.map((col) => {
                          if (row === col) return <td key={col} style={{ color: '#475569' }}>—</td>;
                          const cid = combineSigils(row, col);
                          const cdef = cid ? ITEM_DEFS[cid] : null;
                          return (
                            <td key={col} title={cdef ? `${cdef.name}\n${cdef.statsLabel}\n${cdef.passive ?? ''}` : ''}>
                              <div style={{ fontSize: 14 }}>{cdef?.icon}</div>
                              <div style={{ fontSize: 9.5 }}>{cdef?.name}</div>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div>
                <h4 style={{ margin: '0 0 6px', color: '#facc15' }}>15 Cổ Vật Thuần Thú (Level 1, 5, 10, 15)</h4>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
                  {ALL_AUGMENT_IDS.map((aid) => {
                    const a = AUGMENT_DEFS[aid];
                    return (
                      <div key={aid} style={{ padding: 7, borderRadius: 7, background: 'rgba(15,23,42,0.8)', borderLeft: `3px solid ${a.color}`, fontSize: 11 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 800, color: a.color }}>
                          <EmoteIcon name={a.emote} size={15} /> {a.name}
                        </div>
                        <div style={{ color: '#cbd5e1', marginTop: 2 }}>{a.desc}</div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: Rules & Hotkeys */}
          {tab === 'rules' && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, fontSize: 12, lineHeight: 1.5 }}>
              <div style={{ padding: 12, borderRadius: 10, background: 'rgba(15,23,42,0.82)' }}>
                <h4 style={{ margin: '0 0 6px', color: '#38bdf8' }}>Sàn Lục Giác 8 × 8 Chia Ngang (Co-op Vô Hạn)</h4>
                <ul style={{ margin: 0, paddingLeft: 18, color: '#cbd5e1' }}>
                  <li><b>Nửa trên (Hàng 0–3):</b> Đội hình Quái & Boss vô hạn Level.</li>
                  <li><b>Nửa dưới (Hàng 4–7):</b> Phe Ta (Co-op chia Trái P1 / Phải P2 khi Chuẩn Bị; Solo xếp tự do cả 32 ô).</li>
                  <li><b>Vào Giao Tranh:</b> Gỡ ranh giới — 6 hướng lục giác tự do bọc hậu, khóa cứng <b>1 con vật / 1 ô hex</b>.</li>
                  <li><b>Cự Thú 2 Slot:</b> Vẫn đứng 1 ô lục giác nhưng tốn 2 Slot đội hình; chỉ số HP/ATK/AoE vượt trội ~1.7×.</li>
                  <li><b>Hàng Chờ 12 ô & Shop khi đang đánh:</b> Được Mua, Roll, Mua EXP, Bán và Ghép sao trên Hàng Chờ ngay lúc giao tranh!</li>
                  <li><b>HP 100 & Trừ máu nhẹ:</b> Thua mất <code>1 + quái sống (+2 Boss)</code>, trần tối đa <b>5 HP</b> (Lv 1–10), <b>7 HP</b> (Lv 11–20), <b>9 HP</b> (Lv 21+). Thắng Boss mỗi 5 Level hồi <b>+3 HP</b>!</li>
                </ul>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ padding: 10, borderRadius: 10, background: 'rgba(15,23,42,0.82)' }}>
                  <h4 style={{ margin: '0 0 6px', color: '#facc15' }}>Chênh Lệch Cấp Sao & Ô Nguyên Tố</h4>
                  <div style={{ fontSize: 11.5, color: '#cbd5e1', marginBottom: 6 }}>
                    <b>1★:</b> 1.0× HP / ATK / Skill · <b>2★:</b> 2.0× HP / 1.85× ATK / 1.9× Skill · <b style={{ color: '#facc15' }}>3★:</b> 3.8× HP / 3.5× ATK / 3.8× Skill (+1 ô AoE, +2 mục tiêu, -15% Mana!)
                  </div>
                  {Object.values(ELEMENTAL_HEX_DEFS).map((h) => (
                    <div key={h.kind} style={{ fontSize: 11, color: '#cbd5e1' }}>
                      <b style={{ color: h.color }}>{h.name}:</b> {h.desc}
                    </div>
                  ))}
                </div>

                <div style={{ padding: 10, borderRadius: 10, background: 'rgba(15,23,42,0.82)' }}>
                  <h4 style={{ margin: '0 0 6px', color: '#4ade80' }}>Phím Tắt</h4>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, fontSize: 11.5, color: '#cbd5e1' }}>
                    <span><b>1–5</b> Mua tướng</span>
                    <span><b>D</b> Roll Shop (2G)</span>
                    <span><b>G</b> Mua EXP (4G)</span>
                    <span><b>E / X</b> Bán nhanh</span>
                    <span><b>B / I</b> Bách Khoa</span>
                    <span><b>Space</b> Sẵn Sàng</span>
                    <span><b>M / N</b> Nhạc nền</span>
                    <span><b>F / Esc</b> Full / Đóng</span>
                  </div>
                </div>
              </div>

              <div style={{ gridColumn: '1 / -1', padding: 10, borderRadius: 10, background: 'rgba(15,23,42,0.82)' }}>
                <h4 style={{ margin: '0 0 6px', color: '#c084fc' }}>Tỷ Lệ Roll Theo Cấp (Lv 3–10)</h4>
                <table className="ebt-table">
                  <thead>
                    <tr>
                      <th>Cấp</th>
                      <th style={{ color: TIER_COLORS[1] }}>1G</th>
                      <th style={{ color: TIER_COLORS[2] }}>2G</th>
                      <th style={{ color: TIER_COLORS[3] }}>3G</th>
                      <th style={{ color: TIER_COLORS[4] }}>4G</th>
                      <th style={{ color: TIER_COLORS[5] }}>5G</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(SHOP_ODDS).map(([lv, row]) => (
                      <tr key={lv}>
                        <td><b>Lv {lv}</b></td>
                        {row.map((v, i) => <td key={i}>{v}%</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
