import { ALL_TRAITS, ARENA_MODIFIERS, BEAST_DEFS, SESSION_ACHIEVEMENTS } from '@ebt/shared';
import { useGameStore } from '../store/gameStore';
import { NetClient } from '../net/NetClient';
import { AudioManager } from '../audio/AudioManager';
import { PortraitCache } from '../engine/PortraitCache';
import { EmoteIcon } from './EmoteIcon';
import { TraitIcon } from './TraitIcon';

export function MatchSummaryModal() {
  const st = useGameStore((s) => s.roomState);
  const highScore = useGameStore((s) => s.highScore);
  if (!st || st.phase !== 'game_over' || !st.matchSummary) return null;

  const sum = st.matchSummary;
  const mod = ARENA_MODIFIERS[sum.arenaModifier];
  const mvpDef = sum.mvp ? BEAST_DEFS[sum.mvp.defId] : null;
  const mvpPortrait = mvpDef ? PortraitCache.getCached(mvpDef.id) : null;
  const activePlayers = sum.players.filter((p) => p.active);
  const maxTeamDmg = Math.max(1, ...activePlayers.map((p) => p.totalDamage));
  const isNewRecord = sum.reachedLevel >= highScore && sum.reachedLevel > 0;

  return (
    <div className="ebt-modal-backdrop">
      <div className="panel" style={{ width: 800, maxWidth: '94vw', padding: 24, textAlign: 'center', border: '2px solid #facc15' }}>
        <EmoteIcon name={isNewRecord ? 'emote_stars' : 'emote_heartBroken'} size={42} />
        <h1 style={{ margin: '6px 0 2px', color: '#b45309', fontSize: 28 }}>
          KỶ LỤC LEVEL {sum.reachedLevel}
        </h1>
        <div style={{ fontSize: 12, color: '#475569', marginBottom: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
          {isNewRecord && <span className="ebt-badge gold">KỶ LỤC MỚI!</span>}
          <span>Boss đã hạ: <b style={{ color: '#fb7185' }}>{sum.bossesSlain}</b></span>
          <span>Thời gian: {Math.floor(sum.durationSec / 60)}m {sum.durationSec % 60}s</span>
          <span>{mod.name}</span>
        </div>

        {/* MVP Beast Spotlight */}
        {sum.mvp && mvpDef && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, background: 'linear-gradient(90deg, rgba(250,204,21,0.16), rgba(56,189,248,0.12))', border: '1px solid #facc15', borderRadius: 10, padding: 10, marginBottom: 14 }}>
            <div style={{ width: 52, height: 52, borderRadius: 8, overflow: 'hidden', border: '2px solid #facc15', background: '#070d18', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              {mvpPortrait ? <img src={mvpPortrait} alt={mvpDef.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <TraitIcon id={mvpDef.origin} size={28} />}
            </div>
            <div style={{ textAlign: 'left' }}>
              <div style={{ fontSize: 10, fontWeight: 900, color: '#facc15', letterSpacing: 1.3 }}>MVP TOÀN TRẬN</div>
              <div style={{ fontSize: 16, fontWeight: 800 }}>
                {mvpDef.name} {'★'.repeat(sum.mvp.star)}
              </div>
              <div style={{ fontSize: 11.5, color: '#fb923c' }}>
                {sum.mvp.totalDamage.toLocaleString()} sát thương • {sum.mvp.kills} hạ gục
              </div>
            </div>
          </div>
        )}

        {/* Active Players Damage Comparison + Final Traits */}
        <div style={{ display: 'grid', gridTemplateColumns: activePlayers.length === 2 ? '1fr 1fr' : '1fr', gap: 12, marginBottom: 14, textAlign: 'left' }}>
          {activePlayers.map((pl, sIdx) => (
            <div key={sIdx} style={{ padding: 12, borderRadius: 10, background: 'rgba(255,255,255,0.9)', border: `1.5px solid ${sIdx === 0 ? '#0284c7' : '#d97706'}`, color: '#0f172a' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <b style={{ fontSize: 14, color: sIdx === 0 ? '#0284c7' : '#b45309' }}>{pl.name}</b>
                <span style={{ fontWeight: 800, fontSize: 12 }}>{pl.totalDamage.toLocaleString()} DMG</span>
              </div>
              <div style={{ height: 7, borderRadius: 4, background: 'rgba(15,23,42,0.12)', overflow: 'hidden', margin: '6px 0' }}>
                <div style={{ height: '100%', width: `${(pl.totalDamage / maxTeamDmg) * 100}%`, background: sIdx === 0 ? '#0284c7' : '#d97706' }} />
              </div>
              <div style={{ fontSize: 11, color: '#334155' }}>
                Thắng {pl.stats.levelsWon} · Chuỗi {pl.stats.maxStreak} · 2★/3★: {pl.stats.evolutions2Star}/{pl.stats.evolutions3Star} · Quà Co-op: {pl.stats.goldGifted}G
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 6 }}>
                {pl.finalTraits.filter((t) => t.tier > 0).map((t) => (
                  <span key={t.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 10, padding: '2px 5px', borderRadius: 4, background: '#e2f2fc', color: '#0f172a', fontWeight: 700 }}>
                    <TraitIcon id={t.id} size={12} /> {t.count}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Achievements */}
        {activePlayers[0]?.stats.achievements.length > 0 && (
          <div style={{ marginBottom: 14, display: 'flex', justifyContent: 'center', flexWrap: 'wrap', gap: 6 }}>
            {activePlayers[0].stats.achievements.map((id) => {
              const a = SESSION_ACHIEVEMENTS.find((x) => x.id === id);
              if (!a) return null;
              return (
                <span key={id} title={a.desc} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '4px 8px', borderRadius: 6, background: 'rgba(250,204,21,0.16)', border: '1px solid #facc15', fontSize: 11, fontWeight: 700 }}>
                  <EmoteIcon name={a.emote} size={14} /> {a.name}
                </span>
              );
            })}
          </div>
        )}

        <button
          className="btn btn-gold"
          style={{ padding: '10px 30px', fontSize: 15, display: 'inline-flex', alignItems: 'center', gap: 8 }}
          onClick={() => {
            AudioManager.playSfx('sfx_wave_horn');
            NetClient.send({ type: 'rematch' });
          }}
        >
          <EmoteIcon name="emote_star" size={18} /> TÁI ĐẤU NGAY (1 CHẠM)
        </button>
      </div>
    </div>
  );
}
