import { useState } from 'react';
import { AUGMENT_DEFS, BEAST_DEFS } from '@ebt/shared';
import { useGameStore } from '../store/gameStore';
import { NetClient } from '../net/NetClient';
import { AudioManager } from '../audio/AudioManager';

const EMOTES = [
  'emote_faceHappy.png',
  'emote_laugh.png',
  'emote_faceAngry.png',
  'emote_faceSad.png',
  'emote_exclamation.png',
  'emote_heart.png',
  'emote_star.png',
  'emote_swirl.png',
];

export function RightRail() {
  const st = useGameStore((s) => s.roomState);
  const damageMeter = useGameStore((s) => s.damageMeter);
  const showChat = useGameStore((s) => s.showChat);
  const setShowChat = useGameStore((s) => s.setShowChat);
  const [chatText, setChatText] = useState('');

  if (!st || st.phase === 'lobby') return null;

  const me = st.players[st.mySide];
  const maxDmg = Math.max(1, ...damageMeter.map((d) => d.physical + d.magic + d.trueDmg));

  return (
    <div className="ebt-right-rail">
      {/* Damage Meter */}
      <div className="panel ebt-rail-card ebt-interactive" style={{ flex: 1 }}>
        <div style={{ fontSize: 10.5, fontWeight: 800, color: '#94a3b8', marginBottom: 5 }}>
          SÁT THƯƠNG VÒNG NÀY
        </div>
        {damageMeter.slice(0, 8).map((d) => {
          const total = d.physical + d.magic + d.trueDmg;
          const bName = BEAST_DEFS[d.defId]?.name ?? d.defId;
          const pPct = (d.physical / maxDmg) * 100;
          const mPct = (d.magic / maxDmg) * 100;
          const tPct = (d.trueDmg / maxDmg) * 100;
          return (
            <div key={d.uid} style={{ marginBottom: 5 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5 }}>
                <span style={{ color: d.side === st.mySide ? '#7dd3fc' : '#fdba74', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 125 }}>
                  {bName} {'★'.repeat(d.star)}
                </span>
                <span style={{ fontWeight: 700 }}>{total}</span>
              </div>
              <div style={{ height: 5, background: 'rgba(2,6,23,0.7)', borderRadius: 3, overflow: 'hidden', display: 'flex' }}>
                <div style={{ width: `${pPct}%`, background: '#f97316' }} />
                <div style={{ width: `${mPct}%`, background: '#38bdf8' }} />
                <div style={{ width: `${tPct}%`, background: '#f8fafc' }} />
              </div>
            </div>
          );
        })}
        {damageMeter.length === 0 && (
          <div style={{ fontSize: 11, color: '#64748b' }}>Chưa có dữ liệu giao tranh.</div>
        )}
      </div>

      {/* Augments */}
      <div className="panel ebt-rail-card ebt-interactive" style={{ maxHeight: 112 }}>
        <div style={{ fontSize: 10.5, fontWeight: 800, color: '#94a3b8', marginBottom: 4 }}>CỔ VẬT ({me.augments.length}/3)</div>
        {me.augments.length === 0 && <div style={{ fontSize: 10.5, color: '#64748b' }}>Nhận tại R1, R5, R9.</div>}
        {me.augments.map((aid) => {
          const def = AUGMENT_DEFS[aid];
          return (
            <div
              key={aid}
              title={def.desc}
              style={{
                fontSize: 11,
                padding: '3px 6px',
                borderRadius: 5,
                marginBottom: 3,
                background: 'rgba(15,23,42,0.75)',
                borderLeft: `3px solid ${def.color}`,
              }}
            >
              {def.icon} {def.name}
            </div>
          );
        })}
      </div>

      {/* Emotes + Chat toggle */}
      <div className="panel ebt-rail-card ebt-interactive" style={{ padding: 6 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
          <span style={{ fontSize: 10, fontWeight: 800, color: '#94a3b8' }}>BIỂU CẢM</span>
          <button className="btn" style={{ padding: '1px 6px', fontSize: 10 }} onClick={() => setShowChat(!showChat)}>
            💬 {showChat ? 'Ẩn' : 'Nhật ký'}
          </button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 3 }}>
          {EMOTES.map((em) => (
            <button
              key={em}
              className="btn"
              style={{ padding: 2, display: 'flex', justifyContent: 'center' }}
              onClick={() => {
                NetClient.send({ type: 'send_emote', emoteId: em });
                AudioManager.playSfx('ui_click');
              }}
            >
              <img src={`/assets/emotes/${em}`} alt="" width={18} height={18} />
            </button>
          ))}
        </div>
        {showChat && (
          <div style={{ marginTop: 5 }}>
            <div style={{ maxHeight: 74, overflowY: 'auto', fontSize: 10, color: '#cbd5e1', marginBottom: 4 }}>
              {st.chat.slice(-8).map((c) => (
                <div key={c.id}>
                  <b style={{ color: c.side === 'system' ? '#facc15' : '#38bdf8' }}>{c.sender}:</b> {c.text}
                </div>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (chatText.trim()) {
                  NetClient.send({ type: 'send_chat', text: chatText });
                  setChatText('');
                }
              }}
              style={{ display: 'flex', gap: 3 }}
            >
              <input
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
                placeholder="Nhắn..."
                style={{
                  flex: 1, minWidth: 0, fontSize: 10.5, padding: '3px 5px', borderRadius: 4,
                  border: '1px solid rgba(255,255,255,0.2)', background: '#0b1220', color: '#fff',
                }}
              />
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
