import { useState } from 'react';
import { AVATAR_DEFS } from '@ebt/shared';
import { useGameStore } from '../store/gameStore';
import { NetClient } from '../net/NetClient';
import { AudioManager } from '../audio/AudioManager';
import { GameIcon } from './components/GameIcon';

export function LobbyOverlay() {
  const roomState = useGameStore((s) => s.roomState);
  const connStatus = useGameStore((s) => s.connStatus);
  const wakeMessage = useGameStore((s) => s.wakeMessage);
  const highScore = useGameStore((s) => s.highScore);
  const hallOfFame = useGameStore((s) => s.hallOfFame);
  const setCodexOpen = useGameStore((s) => s.setCodexOpen);

  const [name, setName] = useState(() => {
    try { return localStorage.getItem('ebt_name') || 'Thuần Thú Sư'; } catch { return 'Thuần Thú Sư'; }
  });
  const [joinCode, setJoinCode] = useState('');
  const [copied, setCopied] = useState(false);

  const saveName = (v: string) => {
    setName(v);
    try { localStorage.setItem('ebt_name', v); } catch { /* ignore */ }
    if (roomState && v.trim().length >= 2) {
      NetClient.send({ type: 'update_profile', name: v.trim() });
    }
  };

  const me = roomState ? roomState.players[roomState.mySide] : null;
  const partner = roomState ? roomState.players[roomState.mySide === 0 ? 1 : 0] : null;

  const copyInvite = () => {
    if (!roomState) return;
    void navigator.clipboard?.writeText(`${window.location.origin}/r/${roomState.roomId}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
    AudioManager.playSfx('ui_confirm');
  };

  const handleJoinRoom = () => {
    const code = joinCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length >= 4) {
      AudioManager.unlock();
      void NetClient.connectWithWake({ roomId: code, create: 'coop', name });
    }
  };

  const handleCreateCoop = () => {
    AudioManager.unlock();
    if (roomState && roomState.phase === 'lobby' && roomState.mode !== 'coop') {
      NetClient.send({ type: 'create_coop' });
      AudioManager.playSfx('ui_confirm');
    } else {
      void NetClient.connectWithWake({ create: 'coop', name });
    }
  };

  if (connStatus === 'waking' || connStatus === 'connecting') {
    return (
      <div className="ebt-modal-backdrop">
        <div className="panel" style={{ padding: 26, textAlign: 'center', maxWidth: 400 }}>
          <GameIcon name="ui_stars" size={40} />
          <h2 style={{ margin: '8px 0 6px', color: '#0284c7' }}>Cờ Thú Nguyên Tố 3D</h2>
          <p style={{ margin: 0, color: '#334155', fontSize: 13 }}>
            {wakeMessage || 'Đang kết nối tới đấu trường Hex...'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="ebt-modal-backdrop" style={{ background: 'rgba(125, 200, 248, 0.28)' }}>
      <div className="panel" style={{ width: 720, maxWidth: '94vw', padding: 22 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <div>
            <h1 style={{ margin: 0, fontSize: 23, display: 'flex', alignItems: 'center', gap: 8 }}>
              <GameIcon name="ui_stars" size={26} />
              <span style={{ color: '#0284c7' }}>CỜ THÚ</span>
              <span style={{ color: '#d97706' }}>NGUYÊN TỐ 3D</span>
            </h1>
            <div style={{ fontSize: 11.5, color: '#475569', marginTop: 3 }}>
              Co-op 10 × 10 Hex • Max Lv.14 (14 Slot) • 48 Linh Thú (7G &amp; 3 Thần Quái 9G) • Boss Cuối Lv.25
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {hallOfFame.finalBossClears > 0 && (
              <div className="ebt-highscore-chip" style={{ background: '#fae8ff', borderColor: '#c026d3', color: '#86198f' }}>
                <GameIcon name="ui_crown" size={14} tint="#a21caf" /> Clear Lv.25 ×{hallOfFame.finalBossClears}
              </div>
            )}
            {highScore > 0 && (
              <div className="ebt-highscore-chip">
                <GameIcon name="ui_trophy" size={14} /> Kỷ Lục: Lv.{highScore}
              </div>
            )}
            <button className="btn" onClick={() => setCodexOpen(true)} style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <GameIcon name="ui_book" size={16} tint="#0284c7" /> Bách Khoa [B]
            </button>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14 }}>
          {/* Solo Endless */}
          <div className="ebt-lobby-card">
            <div className="ebt-micro-label">TÊN THUẦN THÚ SƯ</div>
            <input
              value={name}
              maxLength={16}
              onChange={(e) => saveName(e.target.value)}
              placeholder="Nhập tên (2-16 ký tự)"
              className="ebt-input"
              style={{ width: '100%', fontSize: 14, fontWeight: 700, padding: '7px 10px' }}
            />
            <div style={{ fontSize: 11.5, color: '#475569', marginTop: 10 }}>
              Chơi Solo trên toàn bộ 50 ô lục giác nửa dưới (Max Lv.14 · 14 Slot &amp; 14 ô Hàng Chờ).
            </div>
            <button
              className="btn btn-gold"
              style={{ width: '100%', marginTop: 10, padding: '10px 12px', fontSize: 14, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
              onClick={() => {
                AudioManager.unlock();
                AudioManager.playSfx('sfx_wave_horn');
                NetClient.send({ type: 'start_solo' });
              }}
            >
              <GameIcon name="ui_solo" size={16} /> Bắt Đầu Solo Vô Hạn
            </button>
          </div>

          {/* Co-op 2P */}
          <div className="ebt-lobby-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="ebt-micro-label" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <GameIcon name="ui_coop" size={14} /> CO-OP 2 NGƯỜI
              </span>
              {roomState?.mode === 'coop' && (
                <span style={{ color: '#b45309', fontWeight: 900, letterSpacing: 1.5, fontSize: 13 }}>
                  {roomState.roomId}
                </span>
              )}
            </div>
            <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
              <input
                value={joinCode}
                maxLength={6}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleJoinRoom();
                }}
                placeholder="Mã phòng..."
                className="ebt-input"
                style={{ flex: 1, color: '#0f172a', fontWeight: 800, letterSpacing: 1.2 }}
              />
              <button className="btn btn-primary" onClick={handleJoinRoom}>
                Vào
              </button>
            </div>
            <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
              <button
                className="btn"
                style={{ flex: 1 }}
                onClick={handleCreateCoop}
              >
                Tạo Phòng Co-op
              </button>
              {roomState?.mode === 'coop' && (
                <button className="btn" onClick={copyInvite}>
                  {copied ? 'Đã Copy' : 'Copy Link'}
                </button>
              )}
            </div>
            {roomState?.mode === 'coop' && (
              <button
                className={`btn ${me?.ready ? 'btn-ready-on' : 'btn-primary'}`}
                style={{ width: '100%', marginTop: 8, padding: '8px 12px', fontSize: 13 }}
                onClick={() => {
                  AudioManager.unlock();
                  NetClient.send({ type: 'toggle_ready' });
                }}
              >
                {me?.ready ? 'Đã Sẵn Sàng (Chờ đồng đội...)' : 'Sẵn Sàng Co-op'}
              </button>
            )}
            <div style={{ marginTop: 5, fontSize: 11, color: '#94a3b8' }}>
              Đồng đội: <b style={{ color: partner?.connected ? '#4ade80' : '#f59e0b' }}>
                {roomState?.mode === 'coop' && partner?.connected
                  ? `${partner.name} ${partner.ready ? '• Sẵn sàng' : '• Đang chờ'}`
                  : 'Chưa vào phòng'}
              </b>
            </div>
          </div>
        </div>

        {/* 8-Avatar Picker */}
        <div>
          <div className="ebt-micro-label" style={{ marginBottom: 6 }}>
            CHỌN THÚ ĐẠI DIỆN 3D (HIỂN THỊ NHỎ GỌN BÊN CẠNH HÀNG CHỜ)
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
            {AVATAR_DEFS.map((av) => {
              const isMine = me?.avatarId === av.id;
              const isPartner = roomState?.mode === 'coop' && partner?.connected && partner?.avatarId === av.id;
              return (
                <button
                  key={av.id}
                  disabled={Boolean(isPartner)}
                  className="btn"
                  style={{
                    textAlign: 'left',
                    padding: '6px 8px',
                    borderColor: isMine ? '#d97706' : isPartner ? '#dc2626' : undefined,
                    background: isMine ? 'rgba(254,240,138,0.55)' : undefined,
                  }}
                  onClick={() => {
                    AudioManager.playSfx('ui_select');
                    NetClient.send({ type: 'update_profile', avatarId: av.id });
                  }}
                >
                  <div style={{ fontSize: 11.5, fontWeight: 800, color: '#0f172a' }}>{av.name}</div>
                  <div style={{ fontSize: 9.5, color: '#475569' }}>
                    {isPartner ? `Đã chọn (${partner?.name})` : isMine ? 'Đang chọn' : av.style}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
