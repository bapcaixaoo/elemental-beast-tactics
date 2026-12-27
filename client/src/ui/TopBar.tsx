import { useEffect, useState } from 'react';
import { ARENA_MODIFIERS } from '@ebt/shared';
import { useGameStore } from '../store/gameStore';
import { NetClient } from '../net/NetClient';
import { AudioManager } from '../audio/AudioManager';

export function TopBar() {
  const st = useGameStore((s) => s.roomState);
  const combatOvertime = useGameStore((s) => s.combatOvertime);
  const combatClock = useGameStore((s) => s.combatClock);
  const bgmMuted = useGameStore((s) => s.bgmMuted);
  const sfxMuted = useGameStore((s) => s.sfxMuted);
  const bgmVolume = useGameStore((s) => s.bgmVolume);
  const sfxVolume = useGameStore((s) => s.sfxVolume);
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const setBgmMuted = useGameStore((s) => s.setBgmMuted);
  const setSfxMuted = useGameStore((s) => s.setSfxMuted);
  const setBgmVolume = useGameStore((s) => s.setBgmVolume);
  const setSfxVolume = useGameStore((s) => s.setSfxVolume);
  const setGraphicsQuality = useGameStore((s) => s.setGraphicsQuality);
  const setCompendiumOpen = useGameStore((s) => s.setCompendiumOpen);

  const [audioOpen, setAudioOpen] = useState(false);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, []);

  if (!st || st.phase === 'lobby') return null;

  const p0 = st.players[0];
  const p1 = st.players[1];
  const me = st.players[st.mySide];
  const mod = ARENA_MODIFIERS[st.arenaModifier];
  const secLeft =
    st.phase === 'combat'
      ? Math.max(0, Math.ceil(35 - combatClock))
      : Math.max(0, Math.ceil((st.phaseEndsAt - now) / 1000));

  const phaseLabel =
    st.phase === 'augment'
      ? 'CHỌN CỔ VẬT'
      : st.phase === 'prep'
        ? st.isPveRound
          ? 'CHUẨN BỊ (KHO BÁU)'
          : 'CHUẨN BỊ'
        : st.phase === 'combat'
          ? combatOvertime
            ? '⚡ CUỒNG NỘ'
            : st.isPveRound
              ? 'ĐÁNH KHO BÁU'
              : 'GIAO TRANH'
          : st.phase === 'round_result'
            ? 'KẾT QUẢ'
            : 'KẾT THÚC';

  return (
    <div className="panel ebt-topbar">
      {/* P1 */}
      <div className="ebt-player-chip">
        <span className="ebt-hp-badge" style={{ color: p0.hp <= 25 ? '#ef4444' : '#22d3ee' }}>
          ❤️ {p0.hp}
        </span>
        <div>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#e2e8f0' }}>{p0.name}</div>
          <div style={{ fontSize: 10, color: '#94a3b8' }}>
            Lv {p0.level} · {p0.streak > 0 ? `🔥+${p0.streak}` : p0.streak < 0 ? `❄️${p0.streak}` : '—'} ·{' '}
            <span style={{ color: '#facc15' }}>{p0.gold}G</span>
          </div>
        </div>
      </div>

      {/* Center Clock & Modifier */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <div
          title={mod.desc}
          style={{
            padding: '3px 8px',
            borderRadius: 6,
            fontSize: 11,
            fontWeight: 700,
            background: 'rgba(15,23,42,0.85)',
            border: `1px solid ${mod.color}`,
            color: mod.color,
          }}
        >
          {mod.icon} {mod.name}
        </div>
        <div
          style={{
            padding: '3px 14px',
            borderRadius: 8,
            background: combatOvertime ? 'rgba(185,28,28,0.8)' : 'rgba(15,23,42,0.9)',
            border: `1px solid ${combatOvertime ? '#fca5a5' : 'rgba(56,189,248,0.5)'}`,
            textAlign: 'center',
            minWidth: 150,
          }}
        >
          <div style={{ fontSize: 10, color: combatOvertime ? '#fef08a' : '#7dd3fc', fontWeight: 800 }}>
            ROUND {st.round} • {phaseLabel}
          </div>
          <div style={{ fontSize: 15, fontWeight: 800, lineHeight: 1.1 }}>⏱ {secLeft}s</div>
        </div>
        {st.phase === 'prep' && (
          <button
            className={`btn ${me.ready ? 'btn-ready-on' : 'btn-gold'}`}
            onClick={() => {
              AudioManager.playSfx('ui_confirm');
              NetClient.send({ type: 'toggle_ready' });
            }}
          >
            {me.ready ? '✅ Sẵn Sàng' : '⚔️ Chiến [Space]'}
          </button>
        )}
      </div>

      {/* P2 & Quick Controls */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <div className="ebt-player-chip" style={{ justifyContent: 'flex-end', textAlign: 'right', minWidth: 165 }}>
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#e2e8f0' }}>{p1.name}</div>
            <div style={{ fontSize: 10, color: '#94a3b8' }}>
              Lv {p1.level} · {p1.streak > 0 ? `🔥+${p1.streak}` : p1.streak < 0 ? `❄️${p1.streak}` : '—'}
            </div>
          </div>
          <span className="ebt-hp-badge" style={{ color: p1.hp <= 25 ? '#ef4444' : '#f59e0b' }}>
            {p1.hp} ❤️
          </span>
        </div>

        <button className="btn" title="Sổ Tay Tộc/Hệ & Trang Bị" onClick={() => setCompendiumOpen(true)}>
          📖
        </button>
        <div style={{ position: 'relative' }}>
          <button
            className="btn"
            title="Cài đặt Âm thanh BGM/SFX"
            onClick={() => setAudioOpen((v) => !v)}
          >
            {bgmMuted && sfxMuted ? '🔇' : '🔊'}
          </button>
          {audioOpen && (
            <div
              className="panel ebt-interactive"
              style={{
                position: 'absolute',
                top: 40,
                right: 0,
                width: 220,
                padding: 10,
                zIndex: 45,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                fontSize: 11.5,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <b>🎵 Nhạc nền (BGM)</b>
                <button
                  className="btn"
                  style={{ padding: '2px 6px', fontSize: 10 }}
                  onClick={() => {
                    setBgmMuted(!bgmMuted);
                    AudioManager.applyVolumes();
                  }}
                >
                  {bgmMuted ? 'Bật [M]' : 'Tắt [M]'}
                </button>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={bgmVolume}
                onChange={(e) => {
                  setBgmVolume(Number(e.target.value));
                  AudioManager.applyVolumes();
                }}
              />
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <b>💥 Hiệu ứng (SFX)</b>
                <button
                  className="btn"
                  style={{ padding: '2px 6px', fontSize: 10 }}
                  onClick={() => setSfxMuted(!sfxMuted)}
                >
                  {sfxMuted ? 'Bật' : 'Tắt'}
                </button>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={sfxVolume}
                onChange={(e) => setSfxVolume(Number(e.target.value))}
              />
              <button className="btn" style={{ fontSize: 11 }} onClick={() => AudioManager.nextBgm()}>
                ⏭ Chuyển bài nhạc kế [N]
              </button>
            </div>
          )}
        </div>
        <button className="btn" title="Đổi bài nhạc [N]" onClick={() => AudioManager.nextBgm()}>
          ⏭
        </button>
        <button
          className="btn"
          title="Chế độ đồ họa"
          onClick={() => setGraphicsQuality(graphicsQuality === 'pretty' ? 'lite' : 'pretty')}
        >
          {graphicsQuality === 'pretty' ? '✨' : '⚡'}
        </button>
        <button
          className="btn"
          title="Toàn màn hình [F]"
          onClick={() => {
            if (!document.fullscreenElement) void document.documentElement.requestFullscreen?.();
            else void document.exitFullscreen?.();
          }}
        >
          ⛶
        </button>
      </div>
    </div>
  );
}
