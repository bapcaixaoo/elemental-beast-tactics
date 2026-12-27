import { AUGMENT_DEFS } from '@ebt/shared';
import { useGameStore } from '../store/gameStore';
import { NetClient } from '../net/NetClient';
import { AudioManager } from '../audio/AudioManager';
import { EmoteIcon } from './EmoteIcon';

export function AugmentModal() {
  const st = useGameStore((s) => s.roomState);
  if (!st || st.phase !== 'augment') return null;

  const me = st.players[st.mySide];
  if (!me.augmentChoices || me.augmentChoices.length === 0) {
    return (
      <div className="ebt-modal-backdrop" style={{ background: 'rgba(2,6,23,0.45)' }}>
        <div className="panel" style={{ padding: 20, textAlign: 'center', display: 'flex', alignItems: 'center', gap: 8 }}>
          <EmoteIcon name="emote_dots3" size={20} />
          <span style={{ fontSize: 14, fontWeight: 700, color: '#38bdf8' }}>
            Đã chọn Cổ Vật — đang chờ đồng đội...
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="ebt-modal-backdrop">
      <div className="panel" style={{ width: 760, maxWidth: '94vw', padding: 22, textAlign: 'center' }}>
        <h2 style={{ margin: '0 0 4px', color: '#facc15', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
          <EmoteIcon name="emote_stars" size={24} />
          CHỌN 1 CỔ VẬT (LEVEL {st.level})
        </h2>
        <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 14 }}>
          Định hình sức mạnh đội hình vô hạn!
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
          {me.augmentChoices.map((aid) => {
            const def = AUGMENT_DEFS[aid];
            const tierLabel = def.tier === 'silver' ? 'BẠC' : def.tier === 'gold' ? 'VÀNG' : 'KIM CƯƠNG';
            return (
              <button
                key={aid}
                className="btn"
                style={{
                  padding: 16,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 8,
                  border: `2px solid ${def.color}`,
                  background: 'linear-gradient(180deg, #ffffff, #eef6fc)',
                  color: '#0f172a',
                }}
                onClick={() => {
                  AudioManager.playSfx('sfx_tech');
                  NetClient.send({ type: 'pick_augment', augmentId: aid });
                }}
              >
                <span style={{ fontSize: 10, fontWeight: 900, color: '#b45309', letterSpacing: 1.4 }}>{tierLabel}</span>
                <EmoteIcon name={def.emote} size={36} />
                <span style={{ fontSize: 14.5, fontWeight: 800, color: '#0f172a' }}>{def.name}</span>
                <span style={{ fontSize: 11.5, color: '#334155', fontWeight: 500, lineHeight: 1.4 }}>{def.desc}</span>
              </button>
            );
          })}
        </div>

        <button
          className="btn"
          style={{ marginTop: 14 }}
          disabled={me.augmentRerollUsed}
          onClick={() => {
            AudioManager.playSfx('sfx_dice');
            NetClient.send({ type: 'reroll_augment' });
          }}
        >
          {me.augmentRerollUsed ? 'Đã dùng lượt đổi' : 'Đổi lại Cổ Vật (1 lần)'}
        </button>
      </div>
    </div>
  );
}
