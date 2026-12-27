import { AUGMENT_DEFS } from '@ebt/shared';
import { useGameStore } from '../store/gameStore';
import { NetClient } from '../net/NetClient';
import { AudioManager } from '../audio/AudioManager';

export function AugmentModal() {
  const st = useGameStore((s) => s.roomState);
  if (!st || st.phase !== 'augment') return null;

  const me = st.players[st.mySide];
  if (!me.augmentChoices || me.augmentChoices.length === 0) {
    return (
      <div className="ebt-modal-backdrop" style={{ background: 'rgba(2,6,23,0.45)' }}>
        <div className="panel" style={{ padding: 20, textAlign: 'center' }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: '#38bdf8' }}>
            ✅ Đã chọn Cổ Vật — đang chờ đối thủ...
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="ebt-modal-backdrop">
      <div className="panel" style={{ width: 780, maxWidth: '94vw', padding: 22, textAlign: 'center' }}>
        <h2 style={{ margin: '0 0 4px', color: '#facc15' }}>✨ CHỌN 1 CỔ VẬT THUẦN THÚ (ROUND {st.round})</h2>
        <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 16 }}>
          Định hình chiến thuật riêng cho trận đấu này!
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
                  textAlign: 'center',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 8,
                  border: `2px solid ${def.color}`,
                  background: 'linear-gradient(180deg, rgba(30,41,59,0.95), rgba(11,18,32,0.98))',
                }}
                onClick={() => {
                  AudioManager.playSfx('sfx_tech');
                  NetClient.send({ type: 'pick_augment', augmentId: aid });
                }}
              >
                <span style={{ fontSize: 10, fontWeight: 800, color: def.color, letterSpacing: 1.5 }}>{tierLabel}</span>
                <span style={{ fontSize: 38 }}>{def.icon}</span>
                <span style={{ fontSize: 15, fontWeight: 800, color: '#f8fafc' }}>{def.name}</span>
                <span style={{ fontSize: 12, color: '#cbd5e1', fontWeight: 400, lineHeight: 1.4 }}>{def.desc}</span>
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
          🎲 {me.augmentRerollUsed ? 'Đã dùng lượt đổi' : 'Đổi lại Cổ Vật (1 lần)'}
        </button>
      </div>
    </div>
  );
}
