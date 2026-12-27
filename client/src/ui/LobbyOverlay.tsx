import { useEffect, useState } from 'react';
import { AVATAR_DEFS, type BotDifficulty } from '@ebt/shared';
import { useGameStore } from '../store/gameStore';
import { NetClient } from '../net/NetClient';
import { AudioManager } from '../audio/AudioManager';

export function LobbyOverlay() {
  const roomState = useGameStore((s) => s.roomState);
  const connStatus = useGameStore((s) => s.connStatus);
  const wakeMessage = useGameStore((s) => s.wakeMessage);
  const [name, setName] = useState(() => {
    try { return localStorage.getItem('ebt_name') || 'Thuần Thú Sư'; } catch { return 'Thuần Thú Sư'; }
  });
  const [botDiff, setBotDiff] = useState<BotDifficulty>('tactical');
  const [joinCode, setJoinCode] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (roomState && roomState.players[roomState.mySide].name) {
      // keep user-entered name synced once
    }
  }, [roomState]);

  const saveName = (v: string) => {
    setName(v);
    try { localStorage.setItem('ebt_name', v); } catch { /* ignore */ }
    if (roomState && v.trim().length >= 2) {
      NetClient.send({ type: 'update_profile', name: v.trim() });
    }
  };

  const me = roomState ? roomState.players[roomState.mySide] : null;
  const opp = roomState ? roomState.players[roomState.mySide === 0 ? 1 : 0] : null;

  const copyInvite = () => {
    if (!roomState) return;
    const url = `${window.location.origin}/r/${roomState.roomId}`;
    void navigator.clipboard?.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
    AudioManager.playSfx('ui_confirm');
  };

  if (connStatus === 'waking' || connStatus === 'connecting') {
    return (
      <div className="ebt-modal-backdrop">
        <div className="panel" style={{ padding: 28, textAlign: 'center', maxWidth: 420 }}>
          <div style={{ fontSize: 38, marginBottom: 8 }}>🐉</div>
          <h2 style={{ margin: '0 0 8px', color: '#38bdf8' }}>Cờ Thú Nguyên Tố 3D</h2>
          <p style={{ margin: 0, color: '#cbd5e1', fontSize: 13 }}>
            {wakeMessage || 'Đang kết nối tới đấu trường...'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="ebt-modal-backdrop" style={{ background: 'rgba(5, 10, 20, 0.56)' }}>
      <div className="panel" style={{ width: 760, maxWidth: '94vw', padding: 22 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <div>
            <h1 style={{ margin: 0, fontSize: 24, letterSpacing: 0.4 }}>
              🐉 <span style={{ color: '#38bdf8' }}>CỜ THÚ</span>{' '}
              <span style={{ color: '#facc15' }}>NGUYÊN TỐ 3D</span>
            </h1>
            <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 2 }}>
              1v1 Auto-Battler • 42 Linh Thú Tiến Hóa 3D • 7 Tộc × 6 Hệ • 9 Phép Chủ Động (Q/W/E)
            </div>
          </div>
          {roomState && (
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: 11, color: '#94a3b8' }}>MÃ PHÒNG</div>
              <div style={{ fontSize: 18, fontWeight: 800, color: '#facc15', letterSpacing: 2 }}>
                {roomState.roomId}
              </div>
              {roomState.mode === 'pvp' && (
                <button className="btn" style={{ marginTop: 4, fontSize: 11 }} onClick={copyInvite}>
                  {copied ? '✅ Đã copy link!' : '📋 Copy link mời bạn'}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Name + Mode */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 14 }}>
          <div style={{ background: 'rgba(15,23,42,0.75)', borderRadius: 10, padding: 12, border: '1px solid rgba(255,255,255,0.1)' }}>
            <div style={{ fontSize: 11, color: '#94a3b8', marginBottom: 4 }}>TÊN THUẦN THÚ SƯ</div>
            <input
              value={name}
              maxLength={16}
              onChange={(e) => saveName(e.target.value)}
              placeholder="Nhập tên (2-16 ký tự)"
              style={{
                width: '100%', padding: '7px 10px', borderRadius: 6,
                border: '1px solid rgba(148,163,184,0.35)', background: '#0b1220',
                color: '#f8fafc', fontSize: 14, fontWeight: 600,
              }}
            />
            <div style={{ marginTop: 10, fontSize: 11, color: '#94a3b8' }}>
              CHẾ ĐỘ LUYỆN TẬP SOLO VS BOT
            </div>
            <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
              {([['novice', 'Tân Thủ'], ['tactical', 'Chiến Thuật'], ['master', 'Cao Thủ']] as const).map(([id, label]) => (
                <button
                  key={id}
                  className={`btn ${botDiff === id ? 'btn-primary' : ''}`}
                  style={{ flex: 1 }}
                  onClick={() => setBotDiff(id)}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              className="btn btn-gold"
              style={{ width: '100%', marginTop: 10, padding: '9px 12px', fontSize: 14 }}
              onClick={() => {
                AudioManager.unlock();
                AudioManager.playSfx('sfx_wave_horn');
                NetClient.send({ type: 'start_solo', botDifficulty: botDiff });
              }}
            >
              ⚔️ Chơi Ngay Với Bot ({botDiff === 'novice' ? 'Tân Thủ' : botDiff === 'master' ? 'Cao Thủ' : 'Chiến Thuật'})
            </button>
          </div>

          <div style={{ background: 'rgba(15,23,42,0.75)', borderRadius: 10, padding: 12, border: '1px solid rgba(255,255,255,0.1)' }}>
            <div style={{ fontSize: 11, color: '#94a3b8', marginBottom: 4 }}>CHẾ ĐỘ 1v1 PvP TRỰC TIẾP</div>
            <div style={{ display: 'flex', gap: 6 }}>
              <input
                value={joinCode}
                maxLength={6}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="Mã phòng 6 ký tự..."
                style={{
                  flex: 1, padding: '7px 10px', borderRadius: 6,
                  border: '1px solid rgba(148,163,184,0.35)', background: '#0b1220',
                  color: '#facc15', fontSize: 13, fontWeight: 700, letterSpacing: 1.5,
                }}
              />
              <button
                className="btn btn-primary"
                onClick={() => {
                  if (joinCode.length >= 4) {
                    AudioManager.unlock();
                    void NetClient.connectWithWake({ roomId: joinCode, create: 'pvp', name });
                  }
                }}
              >
                Vào Phòng
              </button>
            </div>
            <button
              className="btn"
              style={{ width: '100%', marginTop: 8 }}
              onClick={() => {
                AudioManager.unlock();
                void NetClient.connectWithWake({ create: 'pvp', name });
              }}
            >
              🏟️ Tạo Phòng PvP Mới & Mời Bạn
            </button>
            {roomState?.mode === 'pvp' && (
              <button
                className={`btn ${me?.ready ? 'btn-ready-on' : 'btn-primary'}`}
                style={{ width: '100%', marginTop: 8, padding: '9px 12px', fontSize: 14 }}
                onClick={() => {
                  AudioManager.unlock();
                  NetClient.send({ type: 'toggle_ready' });
                }}
              >
                {me?.ready ? '✅ Đã Sẵn Sàng (Đợi đối thủ...)' : '🚀 Sẵn Sàng Vào Trận PvP'}
              </button>
            )}
            <div style={{ marginTop: 6, fontSize: 11, color: '#94a3b8' }}>
              Đối thủ: <b style={{ color: opp?.connected ? '#4ade80' : '#f97316' }}>
                {opp?.name} {opp?.isBot ? '(Bot)' : opp?.connected ? (opp.ready ? '• Sẵn sàng' : '• Đang chờ') : '• Trống'}
              </b>
            </div>
          </div>
        </div>

        {/* 8-Avatar anti-duplicate picker */}
        <div>
          <div style={{ fontSize: 11, color: '#94a3b8', marginBottom: 6 }}>
            CHỌN THÚ ĐẠI DIỆN 3D (CHỐNG TRÙNG PHÒNG 1v1)
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
            {AVATAR_DEFS.map((av) => {
              const isMine = me?.avatarId === av.id;
              const isOpp = roomState?.mode === 'pvp' && opp?.avatarId === av.id;
              return (
                <button
                  key={av.id}
                  disabled={!!isOpp}
                  className="btn"
                  style={{
                    textAlign: 'left',
                    padding: '6px 8px',
                    borderColor: isMine ? '#facc15' : isOpp ? '#ef4444' : undefined,
                    background: isMine ? 'rgba(250,204,21,0.16)' : undefined,
                  }}
                  onClick={() => {
                    AudioManager.playSfx('ui_select');
                    NetClient.send({ type: 'update_profile', avatarId: av.id });
                  }}
                >
                  <div style={{ fontSize: 12, fontWeight: 700, color: av.color }}>{av.name}</div>
                  <div style={{ fontSize: 10, color: '#94a3b8' }}>
                    {isOpp ? `🔒 ${opp?.name}` : isMine ? '⭐ Đang chọn' : av.style}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div style={{ marginTop: 12, fontSize: 11, color: '#94a3b8', display: 'flex', justifyContent: 'space-between' }}>
          <span>Phím tắt: <b>1–5</b> Mua · <b>D</b> Roll · <b>G</b> EXP · <b>S</b> Bán · <b>Q/W/E</b> Phép · <b>Space</b> Sẵn Sàng · <b>F</b> Fullscreen</span>
          <span><b>M/N</b> Nhạc nền</span>
        </div>
      </div>
    </div>
  );
}
