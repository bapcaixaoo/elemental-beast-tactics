import { ALL_TRAITS, ARENA_MODIFIERS, BEAST_DEFS, SESSION_ACHIEVEMENTS, TIER_COLORS } from '@ebt/shared';
import { useGameStore } from '../store/gameStore';
import { NetClient } from '../net/NetClient';
import { AudioManager } from '../audio/AudioManager';
import { PortraitCache } from '../engine/PortraitCache';
import { GameIcon } from './components/GameIcon';

export function MatchSummaryModal() {
  const st = useGameStore((s) => s.roomState);
  const highScore = useGameStore((s) => s.highScore);
  const hallOfFame = useGameStore((s) => s.hallOfFame);

  if (!st || (st.phase !== 'game_over' && st.phase !== 'victory_final') || !st.matchSummary) return null;

  const sum = st.matchSummary;
  const isVictoryFinal = st.phase === 'victory_final' || sum.victoryFinal;
  const mod = ARENA_MODIFIERS[sum.arenaModifier];
  const mvpDef = sum.mvp ? BEAST_DEFS[sum.mvp.defId] : null;
  const mvpPortrait = mvpDef ? PortraitCache.getCached(mvpDef.id) : null;
  const activePlayers = sum.players.filter((p) => p.active);
  const totalTeamDmg = Math.max(1, activePlayers.reduce((acc, p) => acc + p.totalDamage, 0));
  const isNewRecord = sum.reachedLevel >= highScore && sum.reachedLevel > 0;

  return (
    <div className="ebt-modal-backdrop">
      <div
        className="panel"
        style={{
          width: 840,
          maxWidth: '95vw',
          maxHeight: '92vh',
          overflowY: 'auto',
          padding: 22,
          textAlign: 'center',
          border: isVictoryFinal ? '2.5px solid #f59e0b' : '2px solid #0284c7',
          boxShadow: isVictoryFinal ? '0 0 40px rgba(245,158,11,0.35)' : undefined,
        }}
      >
        <GameIcon name={isVictoryFinal ? 'ui_crown' : isNewRecord ? 'ui_trophy' : 'ui_heart_broken'} size={44} tint={isVictoryFinal ? '#b45309' : undefined} />
        <h1 style={{ margin: '6px 0 2px', color: isVictoryFinal ? '#b45309' : '#0f172a', fontSize: isVictoryFinal ? 25 : 27 }}>
          {isVictoryFinal
            ? 'CHIẾN THẮNG VÒNG CUỐI VINH QUANG — PHÁ ĐẢO LEVEL 25!'
            : `KỶ LỤC LEVEL ${sum.reachedLevel}`}
        </h1>

        <div style={{ fontSize: 12, color: '#475569', marginBottom: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
          {isVictoryFinal && <span className="ebt-badge tier7">ĐẠI CHIẾN THẦN THÚ CLEAR!</span>}
          {isNewRecord && <span className="ebt-badge gold">KỶ LỤC MỚI!</span>}
          <span>Boss đã hạ: <b style={{ color: '#e11d48' }}>{sum.bossesSlain}</b></span>
          <span>Thời gian: {Math.floor(sum.durationSec / 60)}m {sum.durationSec % 60}s</span>
          <span>{mod.name}</span>
          {hallOfFame.finalBossClears > 0 && (
            <span style={{ color: '#7e22ce', fontWeight: 800 }}>
              Phá đảo Lv.25: {hallOfFame.finalBossClears} lần
            </span>
          )}
        </div>

        {/* Esports Co-op Contribution Split Bar */}
        {activePlayers.length === 2 && (
          <div style={{ marginBottom: 12, padding: '6px 10px', borderRadius: 8, background: 'rgba(255,255,255,0.86)', border: '1px solid rgba(56,130,196,0.28)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, fontWeight: 800, marginBottom: 4 }}>
              <span style={{ color: '#0284c7' }}>
                {activePlayers[0].name}: {Math.round((activePlayers[0].totalDamage / totalTeamDmg) * 100)}%
              </span>
              <span style={{ color: '#475569' }}>TỶ LỆ ĐÓNG GÓP CO-OP</span>
              <span style={{ color: '#b45309' }}>
                {activePlayers[1].name}: {Math.round((activePlayers[1].totalDamage / totalTeamDmg) * 100)}%
              </span>
            </div>
            <div style={{ display: 'flex', height: 8, borderRadius: 5, overflow: 'hidden', background: '#e2e8f0' }}>
              <div style={{ width: `${(activePlayers[0].totalDamage / totalTeamDmg) * 100}%`, background: 'linear-gradient(90deg, #0ea5e9, #2563eb)' }} />
              <div style={{ width: `${(activePlayers[1].totalDamage / totalTeamDmg) * 100}%`, background: 'linear-gradient(90deg, #f59e0b, #ea580c)' }} />
            </div>
          </div>
        )}

        {/* MVP Beast Spotlight */}
        {sum.mvp && mvpDef && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, background: 'linear-gradient(90deg, rgba(250,204,21,0.2), rgba(232,121,249,0.14))', border: '1.5px solid #f59e0b', borderRadius: 10, padding: 10, marginBottom: 12 }}>
            <div style={{ width: 54, height: 54, borderRadius: 8, overflow: 'hidden', border: `2px solid ${TIER_COLORS[mvpDef.cost]}`, background: '#1e293b', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              {mvpPortrait ? <img src={mvpPortrait} alt={mvpDef.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <GameIcon name={ALL_TRAITS[mvpDef.origin].icon} size={28} tint={ALL_TRAITS[mvpDef.origin].color} badge />}
            </div>
            <div style={{ textAlign: 'left' }}>
              <div style={{ fontSize: 10, fontWeight: 900, color: '#b45309', letterSpacing: 1.2 }}>
                MVP TOÀN TRẬN • P{sum.mvp.side + 1}
              </div>
              <div style={{ fontSize: 16, fontWeight: 900 }}>
                {mvpDef.name} {'★'.repeat(sum.mvp.star)}
                {mvpDef.cost === 7 && <span className="ebt-badge tier7" style={{ marginLeft: 6 }}>7G</span>}
                {mvpDef.cost === 9 && <span className="ebt-badge tier9" style={{ marginLeft: 6 }}>9G Thần Quái</span>}
              </div>
              <div style={{ fontSize: 11.5, color: '#c2410c', fontWeight: 700 }}>
                {sum.mvp.totalDamage.toLocaleString()} sát thương • {sum.mvp.kills} hạ gục
              </div>
            </div>
          </div>
        )}

        {/* Joint Team Synergies */}
        {sum.jointTraits && sum.jointTraits.filter((t) => t.tier > 0).length > 0 && (
          <div style={{ display: 'flex', justifyContent: 'center', flexWrap: 'wrap', gap: 5, marginBottom: 12 }}>
            {sum.jointTraits.filter((t) => t.tier > 0).map((t) => (
              <span key={t.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, padding: '3px 7px', borderRadius: 6, background: t.tier === 3 ? 'linear-gradient(135deg,#bae6fd,#f5d0fe)' : '#e0f2fe', border: '1px solid #0284c7', fontWeight: 800, color: '#0f172a' }}>
                <GameIcon name={ALL_TRAITS[t.id].icon} size={14} tint={ALL_TRAITS[t.id].color} badge /> {t.count}
              </span>
            ))}
          </div>
        )}

        {/* Active Players Cards + Final Board Mini-Portraits */}
        <div style={{ display: 'grid', gridTemplateColumns: activePlayers.length === 2 ? '1fr 1fr' : '1fr', gap: 12, marginBottom: 12, textAlign: 'left' }}>
          {activePlayers.map((pl, sIdx) => (
            <div key={sIdx} style={{ padding: 11, borderRadius: 10, background: 'rgba(255,255,255,0.92)', border: `1.5px solid ${sIdx === 0 ? '#0284c7' : '#d97706'}`, color: '#0f172a' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <b style={{ fontSize: 14, color: sIdx === 0 ? '#0284c7' : '#b45309' }}>{pl.name}</b>
                <span style={{ fontWeight: 800, fontSize: 12 }}>{pl.totalDamage.toLocaleString()} DMG</span>
              </div>
              <div style={{ fontSize: 11, color: '#334155', marginTop: 3 }}>
                Thắng {pl.stats.levelsWon} · Chuỗi {pl.stats.maxStreak} · 2★/3★: {pl.stats.evolutions2Star}/{pl.stats.evolutions3Star} · Quà Co-op: {pl.stats.goldGifted}G
              </div>
              {/* Final Lineup Mini-Portraits */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 7 }}>
                {pl.finalBoard
                  .slice()
                  .sort((a, b) => (BEAST_DEFS[b.defId]?.cost ?? 1) * 10 + b.star * 5 - ((BEAST_DEFS[a.defId]?.cost ?? 1) * 10 + a.star * 5))
                  .slice(0, 14)
                  .map((u) => {
                    const bd = BEAST_DEFS[u.defId];
                    if (!bd) return null;
                    const pUrl = PortraitCache.getPortraitUrl(u.defId);
                    return (
                      <div
                        key={u.uid}
                        title={`${bd.name} ${'★'.repeat(u.star)} (${bd.cost}G)`}
                        style={{
                          position: 'relative',
                          width: 34,
                          height: 34,
                          borderRadius: 6,
                          overflow: 'hidden',
                          border: `2px solid ${TIER_COLORS[bd.cost]}`,
                          background: '#1e293b',
                        }}
                      >
                        {pUrl && <img src={pUrl} alt={bd.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                        <span style={{ position: 'absolute', bottom: 0, left: 0, right: 0, fontSize: 7.5, fontWeight: 900, textAlign: 'center', background: 'rgba(15,23,42,0.78)', color: u.star === 3 ? '#facc15' : '#e2e8f0', lineHeight: 1.1 }}>
                          {'★'.repeat(u.star)}
                        </span>
                      </div>
                    );
                  })}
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
                <span key={id} title={a.desc} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '4px 8px', borderRadius: 6, background: 'rgba(250,204,21,0.18)', border: '1px solid #f59e0b', fontSize: 11, fontWeight: 700 }}>
                  <GameIcon name={a.icon} size={14} /> {a.name}
                </span>
              );
            })}
          </div>
        )}

        {/* Action Buttons */}
        <div style={{ display: 'flex', justifyContent: 'center', gap: 12, flexWrap: 'wrap' }}>
          <button
            className="btn btn-gold"
            style={{ padding: '10px 26px', fontSize: 14.5, display: 'inline-flex', alignItems: 'center', gap: 8 }}
            onClick={() => {
              AudioManager.playSfx('sfx_wave_horn');
              NetClient.send({ type: 'rematch' });
            }}
          >
            <GameIcon name="ui_roll" size={16} /> Chơi Ván Mới
          </button>

          {st.phase === 'victory_final' && (
            <button
              className="btn btn-primary"
              style={{ padding: '10px 26px', fontSize: 14.5, display: 'inline-flex', alignItems: 'center', gap: 8 }}
              onClick={() => {
                AudioManager.playSfx('sfx_upgrade_legend');
                NetClient.send({ type: 'continue_endless' });
              }}
            >
              <GameIcon name="ui_stars" size={18} /> Chinh Phục Vô Tận (Endless Level 26+)
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
