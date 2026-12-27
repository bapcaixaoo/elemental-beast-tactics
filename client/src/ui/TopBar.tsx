import { useEffect, useState } from 'react';
import { COMBAT_MAX_SEC, LOW_HP_WARNING } from '@ebt/shared';
import { useGameStore } from '../store/gameStore';
import { NetClient } from '../net/NetClient';
import { AudioManager } from '../audio/AudioManager';
import { EmoteIcon } from './EmoteIcon';

export function TopBar() {
  const st = useGameStore((s) => s.roomState);
  const myGold = useGameStore((s) => s.myGold);
  const combatClock = useGameStore((s) => s.combatClock);
  const combatOvertime = useGameStore((s) => s.combatOvertime);
  const audioMuted = useGameStore((s) => s.audioMuted);
  const setAudioMuted = useGameStore((s) => s.setAudioMuted);
  const codexOpen = useGameStore((s) => s.codexOpen);
  const setCodexOpen = useGameStore((s) => s.setCodexOpen);

  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, []);

  if (!st || st.phase === 'lobby') return null;

  const p0 = st.players[0];
  const p1 = st.players[1];
  const me = st.players[st.mySide];
  const isLowHp = st.teamHp <= LOW_HP_WARNING;
  const secLeft =
    st.phase === 'combat'
      ? Math.max(0, Math.ceil(COMBAT_MAX_SEC - combatClock))
      : Math.max(0, Math.ceil((st.phaseEndsAt - now) / 1000));

  const phaseLabel =
    st.phase === 'augment'
      ? 'CỔ VẬT'
      : st.phase === 'prep'
        ? 'CHUẨN BỊ'
        : st.phase === 'combat'
          ? combatOvertime
            ? 'CUỒNG NỘ'
            : 'GIAO TRANH'
          : st.phase === 'round_result'
            ? 'KẾT QUẢ'
            : 'KẾT THÚC';

  return (
    <div className="panel ebt-topbar">
      {/* Left: Team HP + P1/P2 compact slot chips */}
      <div className="ebt-topbar-group">
        <div className={`ebt-hp-pill ${isLowHp ? 'low' : ''}`} title="HP Chung Của Đội (Chơi tới 0 HP)">
          <EmoteIcon name={isLowHp ? 'emote_heartBroken' : 'emote_heart'} size={16} />
          <span>{st.teamHp}</span>
        </div>

        <div className={`ebt-pchip ${st.mySide === 0 ? 'me' : ''}`}>
          <span className="dot p1" />
          <span>{p0.name}</span>
          <span className="muted">
            {p0.usedBoardSlots}/{p0.maxBoardSlots}
          </span>
        </div>

        {st.mode === 'coop' && (
          <div className={`ebt-pchip ${st.mySide === 1 ? 'me' : ''}`}>
            <span className="dot p2" />
            <span>{p1.name}</span>
            <span className="muted">
              {p1.usedBoardSlots}/{p1.maxBoardSlots}
            </span>
          </div>
        )}
      </div>

      {/* Center: Endless Level + Timer + Ready */}
      <div className="ebt-topbar-group">
        <div className={`ebt-level-pill ${st.isBossLevel ? 'boss' : ''} ${combatOvertime ? 'ot' : ''}`}>
          {st.isBossLevel && <EmoteIcon name="emote_alert" size={14} />}
          <span className="lv-text">
            LEVEL {st.level} {st.isBossLevel ? '• BOSS' : ''}
          </span>
          <span className="ph-text">{phaseLabel}</span>
          <span className="tm-text">{secLeft}s</span>
        </div>

        {st.phase === 'prep' && (
          <button
            className={`btn ${me.ready ? 'btn-ready-on' : 'btn-gold'}`}
            style={{ padding: '4px 12px', fontSize: 12 }}
            onClick={() => {
              AudioManager.playSfx('ui_confirm');
              NetClient.send({ type: 'toggle_ready' });
            }}
          >
            {me.ready ? 'Đã Sẵn Sàng' : 'Chiến [Space]'}
          </button>
        )}
      </div>

      {/* Right: Co-op Gold Gift + Codex Book + Mute + Fullscreen (ZERO Settings bloat!) */}
      <div className="ebt-topbar-group">
        {st.mode === 'coop' && (st.phase === 'prep' || st.phase === 'combat') && (
          <div style={{ display: 'flex', gap: 4 }}>
            {([10, 25] as const).map((amt) => (
              <button
                key={amt}
                className="btn"
                disabled={myGold < amt}
                title={`Chuyển ${amt}G hỗ trợ đồng đội`}
                style={{ padding: '3px 7px', fontSize: 11, display: 'flex', alignItems: 'center', gap: 3 }}
                onClick={() => {
                  NetClient.send({ type: 'send_gold', amount: amt });
                  AudioManager.playSfx('sfx_gold');
                }}
              >
                <EmoteIcon name="emote_cash" size={13} />
                +{amt}G
              </button>
            ))}
          </div>
        )}

        <button
          className={`btn icon-btn ${codexOpen ? 'btn-primary' : ''}`}
          title="Quyển Sách Bách Khoa [B]"
          onClick={() => {
            setCodexOpen(!codexOpen);
            AudioManager.playSfx(codexOpen ? 'ui_close' : 'ui_open');
          }}
        >
          <EmoteIcon name="emote_idea" size={16} />
          <span className="key-mini">B</span>
        </button>

        <button
          className="btn icon-btn"
          title="Bật / Tắt Âm Thanh [M]"
          onClick={() => {
            setAudioMuted(!audioMuted);
            AudioManager.applyVolumes();
          }}
        >
          <EmoteIcon name={audioMuted ? 'emote_cross' : 'emote_music'} size={16} />
        </button>

        <button
          className="btn icon-btn"
          title="Toàn Màn Hình [F]"
          onClick={() => {
            if (!document.fullscreenElement) void document.documentElement.requestFullscreen?.();
            else void document.exitFullscreen?.();
          }}
        >
          <span style={{ fontSize: 13, fontWeight: 800 }}>[F]</span>
        </button>
      </div>
    </div>
  );
}
