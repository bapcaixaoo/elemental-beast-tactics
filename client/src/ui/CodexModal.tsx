import { useEffect, useState } from 'react';
import {
  ALL_AUGMENT_IDS,
  ALL_ELEMENTS,
  ALL_ORIGINS,
  ALL_TRAITS,
  AUGMENT_DEFS,
  BEASTS_BY_DAMAGE_TYPE,
  BEAST_LIST,
  DAMAGE_TYPE_META,
  ELEMENTAL_HEX_DEFS,
  ITEM_DEFS,
  SHOP_ODDS,
  SIGIL_IDS,
  TIER_COLORS,
  combineSigils,
  type DamageType,
  type ElementId,
  type OriginId,
} from '@ebt/shared';
import { useGameStore } from '../store/gameStore';
import { PortraitCache } from '../engine/PortraitCache';
import { GameIcon } from './components/GameIcon';

export function CodexModal() {
  const open = useGameStore((s) => s.codexOpen);
  const tab = useGameStore((s) => s.codexTab);
  const storeCostFilter = useGameStore((s) => s.codexCostFilter);
  const roomState = useGameStore((s) => s.roomState);
  const setOpen = useGameStore((s) => s.setCodexOpen);

  const [costFilter, setCostFilter] = useState<number>(0);
  const [originFilter, setOriginFilter] = useState<OriginId | 'all'>('all');
  const [elemFilter, setElemFilter] = useState<ElementId | 'all'>('all');
  const [dmgFilter, setDmgFilter] = useState<DamageType | 'all'>('all');
  const [slotFilter, setSlotFilter] = useState<0 | 1 | 2>(0);
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string>(BEAST_LIST[0].id);
  const [, setTick] = useState(0);

  useEffect(() => PortraitCache.subscribe(() => setTick((n) => n + 1)), []);
  useEffect(() => {
    if (open) setCostFilter(storeCostFilter);
  }, [open, storeCostFilter]);

  if (!open) return null;

  const filtered = BEAST_LIST.filter((b) => {
    if (costFilter > 0 && b.cost !== costFilter) return false;
    if (originFilter !== 'all' && b.origin !== originFilter) return false;
    if (elemFilter !== 'all' && b.element !== elemFilter) return false;
    if (dmgFilter !== 'all' && b.damageType !== dmgFilter) return false;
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
              ['beasts', `Tất Cả Linh Thú (${BEAST_LIST.length})`],
              ['traits', 'Tộc & Hệ (7 × 6)'],
              ['items', 'Trang Bị & Cổ Vật'],
              ['rules', 'Luật Sàn 10×10 & Phím Tắt'],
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
            <GameIcon name="ui_close" size={13} /> Đóng [Esc]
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
                  {[1, 2, 3, 4, 5, 7, 9].map((c) => (
                    <option key={c} value={c}>
                      {c === 9 ? '9G (Thần Quái)' : c === 7 ? '7G (Thần Thú)' : `${c}G`}
                    </option>
                  ))}
                </select>
                <select value={originFilter} onChange={(e) => setOriginFilter(e.target.value as OriginId | 'all')} className="ebt-input">
                  <option value="all">Tất cả Tộc</option>
                  {ALL_ORIGINS.map((o) => <option key={o} value={o}>{ALL_TRAITS[o].name}</option>)}
                </select>
                <select value={elemFilter} onChange={(e) => setElemFilter(e.target.value as ElementId | 'all')} className="ebt-input">
                  <option value="all">Tất cả Hệ</option>
                  {ALL_ELEMENTS.map((el) => <option key={el} value={el}>{ALL_TRAITS[el].name}</option>)}
                </select>
                <select value={dmgFilter} onChange={(e) => setDmgFilter(e.target.value as DamageType | 'all')} className="ebt-input">
                  <option value="all">Tất cả ST (STVL &amp; STPT)</option>
                  <option value="physical">STVL — Vật Lý ({BEASTS_BY_DAMAGE_TYPE.physical.length} thú)</option>
                  <option value="magic">STPT — Phép Thuật ({BEASTS_BY_DAMAGE_TYPE.magic.length} thú)</option>
                </select>
                <select value={slotFilter} onChange={(e) => setSlotFilter(Number(e.target.value) as 0 | 1 | 2)} className="ebt-input">
                  <option value={0}>1 & 2 Slot</option>
                  <option value={1}>1 Slot (47 thú)</option>
                  <option value={2}>Cự Thú 2 Slot (Giganotosaurus 7G)</option>
                </select>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 310px', gap: 12, flex: 1, minHeight: 0 }}>
                <div style={{ overflowY: 'auto', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(126px, 1fr))', gap: 6, alignContent: 'start', paddingRight: 4 }}>
                  {filtered.map((b) => {
                    const p = PortraitCache.getPortraitUrl(b.id);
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
                          borderColor: active ? '#eab308' : TIER_COLORS[b.cost],
                          background: active ? 'rgba(254,240,138,0.5)' : 'rgba(255,255,255,0.88)',
                        }}
                      >
                        <div style={{ position: 'relative', width: 58, height: 58, borderRadius: 8, overflow: 'hidden', border: `1px solid ${TIER_COLORS[b.cost]}99`, background: '#1e293b', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          {p ? <img src={p} alt={b.name} decoding="async" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <GameIcon name={ALL_TRAITS[b.origin].icon} size={28} tint={ALL_TRAITS[b.origin].color} badge />}
                          <span className={`ebt-dmg-tag ${b.damageType}`} style={{ position: 'absolute', top: 1, left: 1, fontSize: 7.5, padding: '0 3px' }}>
                            {DAMAGE_TYPE_META[b.damageType].short}
                          </span>
                          {b.slotCost === 2 && (
                            <span style={{ position: 'absolute', bottom: 1, right: 1, fontSize: 8.5, fontWeight: 900, background: '#f59e0b', color: '#0b1120', padding: '0 3px', borderRadius: 3 }}>2S</span>
                          )}
                        </div>
                        <div style={{ fontSize: 10.5, fontWeight: 800, color: '#0f172a', textAlign: 'center', lineHeight: 1.15 }}>
                          {b.name}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 10 }}>
                          <GameIcon name={ALL_TRAITS[b.origin].icon} size={14} tint={ALL_TRAITS[b.origin].color} badge />
                          <GameIcon name={ALL_TRAITS[b.element].icon} size={14} tint={ALL_TRAITS[b.element].color} badge />
                          <span style={{ color: '#b45309', fontWeight: 900 }}>{b.cost}G</span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Right detail card */}
                <div style={{ background: 'rgba(255,255,255,0.9)', borderRadius: 10, padding: 12, border: `2px solid ${TIER_COLORS[selected.cost]}`, overflowY: 'auto', color: '#0f172a' }}>
                  <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 8 }}>
                    <div style={{ width: 72, height: 72, borderRadius: 10, overflow: 'hidden', border: `2px solid ${TIER_COLORS[selected.cost]}`, background: '#1e293b', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      {PortraitCache.getPortraitUrl(selected.id) ? (
                        <img src={PortraitCache.getPortraitUrl(selected.id)!} alt={selected.name} decoding="async" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      ) : (
                        <GameIcon name={ALL_TRAITS[selected.origin].icon} size={36} tint={ALL_TRAITS[selected.origin].color} badge />
                      )}
                    </div>
                    <div>
                      <div style={{ fontSize: 15, fontWeight: 900, color: '#0f172a', display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                        <span>{selected.name}</span>
                        <span className={`ebt-dmg-tag ${selected.damageType}`}>{DAMAGE_TYPE_META[selected.damageType].short}</span>
                        {selected.isMythicMonster && <span className="ebt-badge tier9">Thần Quái</span>}
                      </div>
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 2, fontSize: 11, color: '#334155' }}>
                        <GameIcon name={ALL_TRAITS[selected.origin].icon} size={15} tint={ALL_TRAITS[selected.origin].color} badge /> {ALL_TRAITS[selected.origin].name}
                        <GameIcon name={ALL_TRAITS[selected.element].icon} size={15} tint={ALL_TRAITS[selected.element].color} badge /> {ALL_TRAITS[selected.element].name}
                      </div>
                      <div style={{ fontSize: 11, color: selected.cost === 9 ? '#be123c' : '#b45309', marginTop: 3, fontWeight: 800 }}>
                        {selected.cost}G · {selected.slotCost === 2 ? 'VUA CỰ THÚ 2 SLOT' : '1 Slot'} · Tầm {selected.range} ô
                      </div>
                      {(selected.cost === 7 || selected.cost === 9) && (
                        <div style={{ fontSize: 10, color: '#7e22ce', fontWeight: 800, marginTop: 2 }}>
                          Dùng chung tỷ lệ bậc 5 (5G / 7G / 9G) · Bể chung 9 bản sao
                        </div>
                      )}
                    </div>
                  </div>

                  <div style={{ padding: '5px 8px', borderRadius: 6, marginBottom: 8, background: DAMAGE_TYPE_META[selected.damageType].bg, border: `1px solid ${DAMAGE_TYPE_META[selected.damageType].color}`, fontSize: 10.5, color: '#0f172a' }}>
                    <b style={{ color: DAMAGE_TYPE_META[selected.damageType].color }}>
                      {DAMAGE_TYPE_META[selected.damageType].short} — {DAMAGE_TYPE_META[selected.damageType].full}:
                    </b>{' '}
                    {DAMAGE_TYPE_META[selected.damageType].buildHint}
                  </div>

                  <table className="ebt-table" style={{ marginBottom: 8 }}>
                    <thead>
                      <tr>
                        <th>Chỉ số</th>
                        <th>1★</th>
                        <th style={{ color: '#0284c7' }}>2★</th>
                        <th style={{ color: '#b45309' }}>3★</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr><td>HP</td><td>{selected.hp[0]}</td><td>{selected.hp[1]}</td><td style={{ color: '#b45309', fontWeight: 800 }}>{selected.hp[2]}</td></tr>
                      <tr><td>STVL (ATK)</td><td>{selected.ad[0]}</td><td>{selected.ad[1]}</td><td style={{ color: '#b45309', fontWeight: 800 }}>{selected.ad[2]}</td></tr>
                      <tr><td>Giáp / KP</td><td colSpan={3}>{selected.armor} / {selected.mr} · TĐ {selected.as.toFixed(2)} · Mana {selected.startMana}/{selected.maxMana}</td></tr>
                    </tbody>
                  </table>

                  <div style={{ fontSize: 11.5, marginBottom: 8, lineHeight: 1.4 }}>
                    <div style={{ fontWeight: 800, color: '#0369a1' }}>{selected.skillName}</div>
                    <div style={{ color: '#1e293b' }}>{selected.skillDesc}</div>
                  </div>
                  <div style={{ padding: 7, borderRadius: 7, background: 'rgba(254,240,138,0.45)', border: '1px solid #d97706', fontSize: 11, lineHeight: 1.35, marginBottom: 8, color: '#451a03' }}>
                    <b style={{ color: '#b45309' }}>Đột Phá 3★:</b> {selected.star3BonusDesc}
                  </div>
                  {selected.unlockRequired && (
                    <div style={{ padding: 8, borderRadius: 7, background: 'rgba(254,226,226,0.65)', border: '1.5px solid #e11d48', fontSize: 11, lineHeight: 1.4, marginBottom: 8, color: '#4c0519' }}>
                      <div style={{ fontWeight: 900, color: '#be123c', marginBottom: 3, display: 'flex', alignItems: 'center', gap: 4 }}>
                        <span>Điều Kiện Mở Khóa Trong Trận</span>
                        {roomState?.monsterUnlocks?.unlockedIds.includes(selected.id) ? (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                            (<GameIcon name="ui_unlock" size={12} /> ĐÃ MỞ KHÓA)
                          </span>
                        ) : roomState && roomState.phase !== 'lobby' ? (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                            (<GameIcon name="ui_lock" size={12} /> ĐANG KHÓA)
                          </span>
                        ) : null}
                      </div>
                      <div><b>Co-op:</b> {selected.unlockDescCoop}</div>
                      <div><b>Solo:</b> {selected.unlockDescSolo}</div>
                    </div>
                  )}
                  <div style={{ fontSize: 10.5, color: '#475569' }}>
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
              <div style={{ padding: 8, borderRadius: 8, background: 'rgba(224,242,254,0.85)', marginBottom: 10, fontSize: 12, color: '#0f172a', border: '1px solid rgba(56,130,196,0.3)' }}>
                <b>Vòng Khắc Chế Nguyên Tố:</b> Lửa → Độc → Sét → Băng → Lửa (<b>+12%</b> sát thương) · Ánh Sáng &lt;-&gt; Bóng Tối (<b>+10%</b>)
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                {[...ALL_ORIGINS, ...ALL_ELEMENTS].map((tid) => {
                  const def = ALL_TRAITS[tid];
                  const members = BEAST_LIST.filter((b) => b.origin === tid || b.element === tid);
                  return (
                    <div key={tid} style={{ padding: 10, borderRadius: 8, background: 'rgba(255,255,255,0.88)', borderLeft: `4px solid ${def.color}`, color: '#0f172a', boxShadow: '0 2px 8px rgba(15,23,42,0.06)' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 800, fontSize: 13 }}>
                        <GameIcon name={def.icon} size={20} tint={def.color} badge />
                        <span>{def.name}</span>
                        <span style={{ fontSize: 10.5, color: '#475569', fontWeight: 600 }}>({def.subtitle})</span>
                      </div>
                      <div style={{ fontSize: 11, color: '#334155', marginTop: 4, lineHeight: 1.4 }}>
                        <div><b>(2)</b> {def.bonuses[0]}</div>
                        <div><b>(4)</b> {def.bonuses[1]}</div>
                        <div><b>(6)</b> {def.bonuses[2]}</div>
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 6 }}>
                        {members.map((m) => (
                          <span key={m.id} style={{ fontSize: 10, padding: '1px 5px', borderRadius: 4, background: '#e2f2fc', border: `1px solid ${TIER_COLORS[m.cost]}`, color: '#0f172a', fontWeight: 600 }}>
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
                <h4 style={{ margin: '0 0 6px', color: '#0369a1' }}>Bảng Ghép 6 × 6 Mảnh Cơ Bản → 21 Trang Bị Hoàn Chỉnh (Kể cả 2 Mảnh Giống Nhau!)</h4>
                <table className="ebt-table">
                  <thead>
                    <tr>
                      <th>+</th>
                      {SIGIL_IDS.map((s) => (
                        <th key={s} style={{ color: '#0f172a' }}>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <GameIcon name={ITEM_DEFS[s].icon} size={16} tint={ITEM_DEFS[s].color} badge />
                            <span>{ITEM_DEFS[s].shortName}</span>
                          </div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {SIGIL_IDS.map((row) => (
                      <tr key={row}>
                        <td style={{ fontWeight: 800, color: '#0f172a' }}>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <GameIcon name={ITEM_DEFS[row].icon} size={16} tint={ITEM_DEFS[row].color} badge />
                            <span>{ITEM_DEFS[row].shortName}</span>
                          </div>
                        </td>
                        {SIGIL_IDS.map((col) => {
                          const cid = combineSigils(row, col);
                          const cdef = cid ? ITEM_DEFS[cid] : null;
                          const isDiag = row === col;
                          return (
                            <td
                              key={col}
                              title={cdef ? `${cdef.name}\n${cdef.statsLabel}\n${cdef.passive ?? ''}` : ''}
                              style={{ background: isDiag ? 'rgba(254,240,138,0.45)' : undefined }}
                            >
                              {cdef && (
                                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                                  <GameIcon name={cdef.icon} size={22} tint={cdef.color} badge />
                                  <div style={{ fontSize: 9.5, fontWeight: isDiag ? 800 : 600 }}>{cdef.name}</div>
                                </div>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div>
                <h4 style={{ margin: '0 0 6px', color: '#b45309' }}>15 Cổ Vật Thuần Thú (Level 1, 5, 10, 15)</h4>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
                  {ALL_AUGMENT_IDS.map((aid) => {
                    const a = AUGMENT_DEFS[aid];
                    return (
                      <div key={aid} style={{ padding: 7, borderRadius: 7, background: 'rgba(255,255,255,0.88)', borderLeft: `4px solid ${a.color}`, fontSize: 11, color: '#0f172a' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 800, color: '#0f172a' }}>
                          <GameIcon name={a.icon} size={16} /> {a.name}
                        </div>
                        <div style={{ color: '#334155', marginTop: 2 }}>{a.desc}</div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: Rules & Hotkeys */}
          {tab === 'rules' && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, fontSize: 12, lineHeight: 1.5, color: '#0f172a' }}>
              <div style={{ padding: 12, borderRadius: 10, background: 'rgba(255,255,255,0.88)' }}>
                <h4 style={{ margin: '0 0 6px', color: '#0369a1' }}>Sàn Lục Giác 10 × 10 (100 Ô) &amp; Max Level 14 (14 Slot)</h4>
                <ul style={{ margin: 0, paddingLeft: 18, color: '#334155' }}>
                  <li><b>Nửa trên (Hàng 0–4, 50 ô):</b> Phe Địch/Boss tối đa <b>28 Slot</b> (Co-op) / <b>16 Slot</b> (Solo) và mỗi loài tối đa <b>1 con 3★</b>.</li>
                  <li><b>Nửa dưới (Hàng 5–9, 50 ô):</b> Co-op chia Trái P1 (<code>cột 0–4</code>, tối đa 14 Slot) / Phải P2 (<code>cột 5–9</code>, tối đa 14 Slot) → tổng <b>28 Slot</b>. Hàng Chờ mở rộng <b>14 ô</b>.</li>
                  <li><b>Vào Giao Tranh:</b> Gỡ ranh giới — 6 hướng tự do bọc hậu, khóa cứng <b>1 con / 1 ô hex</b>. Chuẩn bị <b>25s</b>, Cuồng Nộ ở <b>42s</b>, tối đa <b>65s</b>.</li>
                  <li><b>3 Thần Thú 7G &amp; 3 Thần Quái 9G (Luật 2 Slot Duy Nhất):</b> Chỉ <b>Thần Long Giganotosaurus (7G)</b> tốn <b>2 Slot</b>; 47 linh thú còn lại (bao gồm cả 3 Thần Quái 9G) đều 1 Slot!</li>
                  <li><b>Dùng Chung Tỷ Lệ Roll Bậc 5:</b> Cả <code>5G</code>, <code>7G</code> và <code>9G</code> đã mở khóa dùng chung đúng cột <b>Bậc 5</b> trong bảng tỷ lệ theo số bản sao còn lại.</li>
                  <li><b>Bể Tướng Chung &amp; Chặn 3★ Cả Đội:</b> <code>1G–4G: 12</code>, <code>5G: 10</code>, <code>7G: 9</code>, <code>9G: 9</code> bản sao chung phòng. Khi P1 hoặc P2 lên 3★ loài X, cả 2 người đều không roll ra X nữa.</li>
                  <li><b>Tộc/Hệ Chung Co-op:</b> Cộng gộp loài duy nhất của P1 + P2 và buff lên toàn bộ quân của cả 2 người chơi!</li>
                  <li><b>Vòng Cuối Siêu Khó Level 25:</b> Hạ gục Đại Chiến Thần Thú (28 Slot) để thắng vinh quang hoặc tiếp tục <b>Endless Level 26+</b>!</li>
                </ul>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ padding: 10, borderRadius: 10, background: 'rgba(255,255,255,0.88)' }}>
                  <h4 style={{ margin: '0 0 6px', color: '#b45309' }}>Chênh Lệch Cấp Sao & Ô Nguyên Tố</h4>
                  <div style={{ fontSize: 11.5, color: '#334155', marginBottom: 6 }}>
                    <b>1★:</b> 1.0× · <b>2★:</b> 2.0× HP / 1.85× ATK / 1.9× Skill · <b style={{ color: '#b45309' }}>3★:</b> 3.8× HP / 3.5× ATK / 3.8× Skill (+1 ô AoE, +2 mục tiêu, -15% Mana!)
                  </div>
                  {Object.values(ELEMENTAL_HEX_DEFS).map((h) => (
                    <div key={h.kind} style={{ fontSize: 11, color: '#334155' }}>
                      <b style={{ color: '#0f172a' }}>{h.name}:</b> {h.desc}
                    </div>
                  ))}
                </div>

                <div style={{ padding: 10, borderRadius: 10, background: 'rgba(255,255,255,0.88)' }}>
                  <h4 style={{ margin: '0 0 6px', color: '#15803d' }}>Phím Tắt</h4>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, fontSize: 11.5, color: '#334155' }}>
                    <span><b>1–5</b> Mua tướng</span>
                    <span><b>D</b> Roll Shop (2G)</span>
                    <span><b>G</b> Mua EXP (4G)</span>
                    <span><b>E / X</b> Bán nhanh</span>
                    <span><b>B / I</b> Bách Khoa</span>
                    <span><b>Space</b> Sẵn Sàng</span>
                    <span><b>Q / Alt+Click</b> Ping Ô</span>
                    <span><b>M / N</b> Nhạc nền</span>
                    <span><b>F / Esc</b> Full / Đóng</span>
                  </div>
                </div>
              </div>

              <div style={{ gridColumn: '1 / -1', padding: 10, borderRadius: 10, background: 'rgba(255,255,255,0.88)' }}>
                <h4 style={{ margin: '0 0 6px', color: '#7e22ce' }}>Tỷ Lệ Roll 5 Bậc Theo Cấp (Lv 1–14 • Bậc 5 dùng chung 5G / 7G / 9G)</h4>
                <table className="ebt-table">
                  <thead>
                    <tr>
                      <th>Cấp</th>
                      <th>Bậc 1 (1G)</th>
                      <th>Bậc 2 (2G)</th>
                      <th>Bậc 3 (3G)</th>
                      <th>Bậc 4 (4G)</th>
                      <th style={{ color: '#be123c' }}>Bậc 5 (5G / 7G / 9G)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(SHOP_ODDS).map(([lv, row]) => (
                      <tr key={lv}>
                        <td><b>Lv {lv}</b></td>
                        {row.map((v, i) => <td key={i} style={i === 4 && v > 0 ? { color: '#b45309', fontWeight: 800 } : undefined}>{v}%</td>)}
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
