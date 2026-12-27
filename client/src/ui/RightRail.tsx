import { AUGMENT_DEFS, BEAST_DEFS, DAMAGE_TYPE_META } from '@ebt/shared';
import { useGameStore } from '../store/gameStore';
import { NetClient } from '../net/NetClient';
import { AudioManager } from '../audio/AudioManager';
import { EmoteIcon } from './EmoteIcon';

const QUICK_EMOTES = [
  'emote_faceHappy',
  'emote_laugh',
  'emote_heart',
  'emote_star',
  'emote_alert',
  'emote_faceSad',
];

/** Minimalist Right Rail: Augment icon pills, collapsible Damage Meter, 6 quick Kenney Emotes */
export function RightRail() {
  const st = useGameStore((s) => s.roomState);
  const damageMeter = useGameStore((s) => s.damageMeter);
  const showDamageMeter = useGameStore((s) => s.showDamageMeter);
  const setShowDamageMeter = useGameStore((s) => s.setShowDamageMeter);
  const setHoveredTooltip = useGameStore((s) => s.setHoveredTooltip);

  if (!st || st.phase === 'lobby') return null;

  const me = st.players[st.mySide];
  const maxDmg = Math.max(1, ...damageMeter.map((d) => d.physical + d.magic + d.trueDmg));

  return (
    <div className="ebt-right-rail">
      {/* Augment icon strip */}
      {me.augments.length > 0 && (
        <div className="panel ebt-aug-strip ebt-interactive">
          {me.augments.map((aid) => {
            const def = AUGMENT_DEFS[aid];
            return (
              <div
                key={aid}
                className="ebt-aug-pill"
                style={{ borderColor: def.color }}
                onMouseEnter={(e) =>
                  setHoveredTooltip({
                    text: `${def.name}\n${def.desc}`,
                    color: def.color,
                    x: Math.max(12, e.clientX - 250),
                    y: e.clientY - 12,
                  })
                }
                onMouseLeave={() => setHoveredTooltip(null)}
              >
                <EmoteIcon name={def.emote} size={18} />
              </div>
            );
          })}
        </div>
      )}

      {/* Collapsible compact Damage Meter */}
      <div className="panel ebt-meter-panel ebt-interactive">
        <button
          className="ebt-meter-toggle"
          onClick={() => setShowDamageMeter(!showDamageMeter)}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <EmoteIcon name="emote_bars" size={14} />
            <span>DMG</span>
          </span>
          <span style={{ fontSize: 10, color: '#475569' }}>{showDamageMeter ? '−' : '+'}</span>
        </button>

        {showDamageMeter && (
          <div style={{ marginTop: 4 }}>
            {damageMeter.slice(0, 6).map((d) => {
              const total = d.physical + d.magic + d.trueDmg;
              const bDef = BEAST_DEFS[d.defId];
              const bName = bDef?.name ?? d.defId;
              const dmgMeta = bDef ? DAMAGE_TYPE_META[bDef.damageType] : null;
              const barColor = d.team === 1 ? '#e11d48' : d.ownerSide === 1 ? '#d97706' : '#0284c7';
              const meterTip =
                `${bName}${dmgMeta ? ` [${dmgMeta.short}]` : ''}\n` +
                `Tổng ST: ${total.toLocaleString()}\n` +
                `• STVL (Vật Lý): ${d.physical.toLocaleString()}\n` +
                `• STPT (Phép Thuật): ${d.magic.toLocaleString()}` +
                (d.trueDmg > 0 ? `\n• ST Chuẩn: ${d.trueDmg.toLocaleString()}` : '');
              return (
                <div
                  key={d.uid}
                  className="ebt-meter-row"
                  onMouseEnter={(e) =>
                    setHoveredTooltip({
                      text: meterTip,
                      color: dmgMeta?.color ?? barColor,
                      x: Math.max(12, e.clientX - 240),
                      y: e.clientY - 24,
                    })
                  }
                  onMouseLeave={() => setHoveredTooltip(null)}
                >
                  <div className="ebt-meter-labels">
                    <span className="name" style={{ color: barColor }}>
                      {bName}
                    </span>
                    <span style={{ color: '#0f172a', fontWeight: 700 }}>{total}</span>
                  </div>
                  <div className="ebt-meter-track">
                    <div
                      className="ebt-meter-fill"
                      style={{ width: `${(total / maxDmg) * 100}%`, background: barColor }}
                    />
                  </div>
                </div>
              );
            })}
            {damageMeter.length === 0 && (
              <div style={{ fontSize: 10, color: '#64748b', textAlign: 'center', padding: '4px 0' }}>—</div>
            )}
          </div>
        )}
      </div>

      {/* 6 Quick Kenney Emotes */}
      <div className="panel ebt-emote-strip ebt-interactive">
        {QUICK_EMOTES.map((em) => (
          <button
            key={em}
            className="btn ebt-emote-btn"
            onClick={() => {
              NetClient.send({ type: 'send_emote', emoteId: `${em}.png` });
              AudioManager.playSfx('ui_click');
            }}
          >
            <EmoteIcon name={em} size={18} />
          </button>
        ))}
      </div>
    </div>
  );
}
