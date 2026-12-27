import { ALL_TRAITS, ARENA_MODIFIERS, BEAST_DEFS, SESSION_ACHIEVEMENTS } from '@ebt/shared';
import { useGameStore } from '../store/gameStore';
import { NetClient } from '../net/NetClient';
import { AudioManager } from '../audio/AudioManager';

export function MatchSummaryModal() {
  const st = useGameStore((s) => s.roomState);
  if (!st || st.phase !== 'game_over' || !st.matchSummary) return null;

  const sum = st.matchSummary;
  const iWon = sum.winnerSide === st.mySide;
  const mod = ARENA_MODIFIERS[sum.arenaModifier];
  const mvpDef = sum.mvp ? BEAST_DEFS[sum.mvp.defId] : null;
  const mySum = sum.players[st.mySide];

  return (
    <div className="ebt-modal-backdrop">
      <div className="panel" style={{ width: 820, maxWidth: '94vw', padding: 24, textAlign: 'center', border: `2px solid ${iWon ? '#facc15' : '#ef4444'}` }}>
        <div style={{ fontSize: 42, lineHeight: 1 }}>{iWon ? '🏆' : '💔'}</div>
        <h1 style={{ margin: '6px 0 2px', color: iWon ? '#facc15' : '#f87171', fontSize: 28 }}>
          {iWon ? 'CHIẾN THẮNG VINH QUANG!' : 'THẤT BẠI ĐÁNG TIẾC'}
        </h1>
        <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 14 }}>
          {sum.totalRounds} Round • {Math.floor(sum.durationSec / 60)}m {sum.durationSec % 60}s • {mod.icon} {mod.name}
        </div>

        {/* MVP Spotlight */}
        {sum.mvp && mvpDef && (
          <div style={{ background: 'linear-gradient(90deg, rgba(250,204,21,0.16), rgba(56,189,248,0.14))', border: '1px solid #facc15', borderRadius: 10, padding: 10, marginBottom: 14 }}>
            <div style={{ fontSize: 10.5, fontWeight: 800, color: '#facc15', letterSpacing: 1.5 }}>⭐ TƯỚNG MVP CỦA TRẬN ĐẤU</div>
            <div style={{ fontSize: 17, fontWeight: 800 }}>
              {mvpDef.name} {'★'.repeat(sum.mvp.star)} — <span style={{ color: '#fb923c' }}>{sum.mvp.totalDamage} sát thương</span> • {sum.mvp.kills} hạ gục
            </div>
          </div>
        )}

        {/* Both Players Final Boards */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14, textAlign: 'left' }}>
          {sum.players.map((pl, sIdx) => (
            <div
              key={sIdx}
              style={{
                padding: 12,
                borderRadius: 10,
                background: 'rgba(15,23,42,0.8)',
                border: `1px solid ${sum.winnerSide === sIdx ? '#facc15' : 'rgba(148,163,184,0.22)'}`,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <b style={{ fontSize: 14 }}>{sum.winnerSide === sIdx ? '👑 ' : ''}{pl.name}</b>
                <span style={{ fontWeight: 800, color: pl.hp > 0 ? '#4ade80' : '#ef4444' }}>{pl.hp} HP</span>
              </div>
              <div style={{ fontSize: 11, color: '#cbd5e1', marginTop: 4 }}>
                Thắng {pl.stats.roundsWon} · Chuỗi {pl.stats.maxStreak} · Tiến hóa 2★/3★: {pl.stats.evolutions2Star}/{pl.stats.evolutions3Star} · Phản đòn: {pl.stats.perfectParries}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 6 }}>
                {pl.finalTraits.filter((t) => t.tier > 0).map((t) => (
                  <span key={t.id} style={{ fontSize: 10, padding: '2px 5px', borderRadius: 4, background: 'rgba(30,41,59,0.9)', color: ALL_TRAITS[t.id].color }}>
                    {ALL_TRAITS[t.id].icon} {ALL_TRAITS[t.id].name} {t.count}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Unlocked Achievements */}
        {mySum.stats.achievements.length > 0 && (
          <div style={{ marginBottom: 14 }}>
            <div style={{ fontSize: 11, color: '#94a3b8', marginBottom: 4 }}>THÀNH TỰU PHIÊN CHƠI ĐẠT ĐƯỢC</div>
            <div style={{ display: 'flex', justifyContent: 'center', flexWrap: 'wrap', gap: 6 }}>
              {mySum.stats.achievements.map((id) => {
                const a = SESSION_ACHIEVEMENTS.find((x) => x.id === id);
                if (!a) return null;
                return (
                  <span key={id} title={a.desc} style={{ padding: '4px 8px', borderRadius: 6, background: 'rgba(250,204,21,0.18)', border: '1px solid #facc15', fontSize: 11.5, fontWeight: 700 }}>
                    {a.icon} {a.name}
                  </span>
                );
              })}
            </div>
          </div>
        )}

        <button
          className="btn btn-gold"
          style={{ padding: '10px 30px', fontSize: 15 }}
          onClick={() => {
            AudioManager.playSfx('sfx_wave_horn');
            NetClient.send({ type: 'rematch' });
          }}
        >
          🔄 TÁI ĐẤU NGAY (1 CHẠM)
        </button>
      </div>
    </div>
  );
}
