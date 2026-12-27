import { useEffect, useState } from 'react';
import { BEAST_DEFS, COMBAT_MAX_SEC, FINAL_BOSS_LEVEL, LOW_HP_WARNING, MYTHIC_MONSTER_IDS } from '@ebt/shared';
import { useGameStore } from '../store/gameStore';
import { NetClient } from '../net/NetClient';
import { AudioManager } from '../audio/AudioManager';
import { GameIcon } from './components/GameIcon';

const BOSS_MILESTONES = [5, 10, 15, 20, FINAL_BOSS_LEVEL] as const;

export function TopBar() {
  const st = useGameStore((s) => s.roomState);
  const myGold = useGameStore((s) => s.myGold);
  const combatClock = useGameStore((s) => s.combatClock);
  const combatOvertime = useGameStore((s) => s.combatOvertime);
  const audioMuted = useGameStore((s) => s.audioMuted);
  const setAudioMuted = useGameStore((s) => s.setAudioMuted);
  const codexOpen = useGameStore((s) => s.codexOpen);
  const setCodexOpen = useGameStore((s) => s.setCodexOpen);
  const pingMode = useGameStore((s) => s.pingMode);
  const setPingMode = useGameStore((s) => s.setPingMode);
  const setHoveredTooltip = useGameStore((s) => s.setHoveredTooltip);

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
            ? 'CUỒNG NỘ! x2 TĐ'
            : 'GIAO TRANH'
          : st.phase === 'round_result'
            ? 'KẾT QUẢ'
            : st.phase === 'victory_final'
              ? 'PHÁ ĐẢO!'
              : 'KẾT THÚC';

  return (
    <div className="panel ebt-topbar">
      {/* Left: Team HP + P1/P2 compact slot chips */}
      <div className="ebt-topbar-group">
        <div className={`ebt-hp-pill ${isLowHp ? 'low' : ''}`} title="HP Chung Của Đội (Chơi tới 0 HP)">
          <GameIcon name={isLowHp ? 'ui_heart_broken' : 'ui_heart'} size={16} />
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

      {/* Center: Level + Boss Milestone Road (5/10/15/20/25) + Timer + Ready */}
      <div className="ebt-topbar-group">
        <div className={`ebt-level-pill ${st.isFinalBoss ? 'final-boss' : st.isBossLevel ? 'boss' : ''} ${combatOvertime ? 'ot' : ''}`}>
          {(st.isBossLevel || st.isFinalBoss) && <GameIcon name={st.isFinalBoss ? 'ui_crown' : 'ui_alert'} size={15} tint={st.isFinalBoss ? '#be123c' : undefined} />}
          <span className="lv-text">
            {st.isFinalBoss
              ? `VÒNG CUỐI • LV.${st.level}`
              : st.level > FINAL_BOSS_LEVEL
                ? `ENDLESS LV.${st.level}`
                : `LEVEL ${st.level}${st.isBossLevel ? ' • BOSS' : ''}`}
          </span>
          <span className="ph-text">{phaseLabel}</span>
          <span className="tm-text" style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
            <GameIcon name="ui_timer" size={13} />
            {secLeft}s
          </span>
        </div>

        {/* Compact Road-to-Lv.25 Boss Milestone Pips */}
        <div className="ebt-milestone-bar" title="Cột mốc Boss: Level 5 · 10 · 15 · 20 · Vòng Cuối 25">
          {BOSS_MILESTONES.map((ms) => {
            const cleared = st.level > ms;
            const current = st.level === ms;
            return (
              <span
                key={ms}
                className={`ebt-ms-pip ${cleared ? 'done' : ''} ${current ? 'now' : ''} ${ms === FINAL_BOSS_LEVEL ? 'final' : ''}`}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}
              >
                {ms === FINAL_BOSS_LEVEL && <GameIcon name="ui_crown" size={11} tint="#b45309" />}
                <span>{ms}</span>
              </span>
            );
          })}
          {st.level > FINAL_BOSS_LEVEL && <span className="ebt-ms-pip done">∞</span>}
        </div>

        {st.phase === 'prep' && (
          <button
            className={`btn ${me.ready ? 'btn-ready-on' : 'btn-gold'}`}
            style={{ padding: '4px 12px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 5 }}
            onClick={() => {
              AudioManager.playSfx('ui_confirm');
              NetClient.send({ type: 'toggle_ready' });
            }}
          >
            <GameIcon name="ui_ready" size={13} invert={me.ready} />
            <span>{me.ready ? 'Đã Sẵn Sàng' : 'Chiến [Space]'}</span>
          </button>
        )}
      </div>

      {/* Right: Co-op Gold Gift + Tactical Ping [Q] + Codex Book + Mute + Fullscreen */}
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
                <GameIcon name="ui_gold" size={14} />
                +{amt}G
              </button>
            ))}
          </div>
        )}

        <button
          className={`btn icon-btn ${pingMode ? 'btn-gold' : ''}`}
          title="Ping Ô Lục Giác Co-op [Q] hoặc Alt + Click"
          onClick={() => {
            setPingMode(!pingMode);
            AudioManager.playSfx('ui_select');
          }}
        >
          <GameIcon name="ui_ping" size={15} />
          <span className="key-mini">Q</span>
        </button>

        {(() => {
          const unlocks = st.monsterUnlocks;
          const unlockedCount = unlocks?.unlockedIds.length ?? 0;
          const totalCount = MYTHIC_MONSTER_IDS.length;
          const buildTip = () => {
            const lines: string[] = [
              `THẦN QUÁI 9G (${unlockedCount}/${totalCount}) — Dùng chung tỷ lệ Bậc 5`,
            ];
            for (const ms of unlocks?.monsters ?? []) {
              const name = BEAST_DEFS[ms.id]?.name ?? ms.id;
              if (ms.unlocked) {
                lines.push(`[ĐÃ MỞ] ${name}: ĐÃ MỞ KHÓA (9 bản sao trong Shop Bậc 5)`);
              } else {
                const prog = ms.checks
                  .map((c) => `${c.done ? '[X]' : '[ ]'} ${c.label}: ${c.current}/${c.target}`)
                  .join(' · ');
                lines.push(`[KHÓA] ${name}: ${prog}`);
              }
            }
            lines.push('Click để xem chi tiết trong Bách Khoa.');
            return lines.join('\n');
          };
          return (
            <button
              className={`btn icon-btn ebt-monster-pill ${unlockedCount > 0 ? 'unlocked' : ''} ${unlockedCount >= totalCount ? 'all-unlocked' : ''}`}
              onClick={() => {
                setCodexOpen(true, 'beasts', 9);
                AudioManager.playSfx('ui_open');
              }}
              onMouseEnter={(e) =>
                setHoveredTooltip({
                  text: buildTip(),
                  color: unlockedCount > 0 ? '#e11d48' : '#d97706',
                  x: Math.max(8, e.clientX - 240),
                  y: 52,
                })
              }
              onMouseLeave={() => setHoveredTooltip(null)}
            >
              <GameIcon name={unlockedCount > 0 ? 'ui_unlock' : 'ui_lock'} size={14} invert={unlockedCount > 0} />
              <span style={{ fontSize: 11, fontWeight: 900 }}>
                9G ({unlockedCount}/{totalCount})
              </span>
            </button>
          );
        })()}

        <button
          className={`btn icon-btn ${codexOpen ? 'btn-primary' : ''}`}
          title="Quyển Sách Bách Khoa [B]"
          onClick={() => {
            setCodexOpen(!codexOpen);
            AudioManager.playSfx(codexOpen ? 'ui_close' : 'ui_open');
          }}
        >
          <GameIcon name="ui_book" size={16} tint="#0284c7" />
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
          <GameIcon name={audioMuted ? 'ui_audio_off' : 'ui_audio_on'} size={15} />
        </button>

        <button
          className="btn icon-btn"
          title="Toàn Màn Hình [F]"
          onClick={() => {
            if (!document.fullscreenElement) void document.documentElement.requestFullscreen?.();
            else void document.exitFullscreen?.();
          }}
        >
          <GameIcon name="ui_fullscreen" size={14} />
          <span className="key-mini">F</span>
        </button>
      </div>
    </div>
  );
}
