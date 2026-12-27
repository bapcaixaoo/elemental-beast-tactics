import { useEffect, useRef } from 'react';
import { ALL_TRAITS, BEAST_DEFS, ELEMENTAL_HEX_DEFS, ITEM_DEFS, combineSigils, isSigil } from '@ebt/shared';
import { useGameStore } from './store/gameStore';
import { EngineController } from './engine/EngineController';
import { NetClient } from './net/NetClient';
import { AudioManager } from './audio/AudioManager';
import { LobbyOverlay } from './ui/LobbyOverlay';
import { TopBar } from './ui/TopBar';
import { LeftRail } from './ui/LeftRail';
import { RightRail } from './ui/RightRail';
import { BottomDock } from './ui/BottomDock';
import { AugmentModal } from './ui/AugmentModal';
import { CodexModal } from './ui/CodexModal';
import { MatchSummaryModal } from './ui/MatchSummaryModal';
import { EmoteIcon } from './ui/EmoteIcon';
import { TraitIcon } from './ui/TraitIcon';

export function App() {
  const canvasWrapRef = useRef<HTMLDivElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<EngineController | null>(null);

  const roomState = useGameStore((s) => s.roomState);
  const banner = useGameStore((s) => s.banner);
  const toastError = useGameStore((s) => s.toastError);
  const hoveredUnit = useGameStore((s) => s.hoveredUnit);
  const hoveredTooltip = useGameStore((s) => s.hoveredTooltip);
  const draggingItemIndex = useGameStore((s) => s.draggingItemIndex);

  useEffect(() => {
    void AudioManager.init();
    if (!canvasWrapRef.current || !overlayRef.current) return;

    const engine = new EngineController(canvasWrapRef.current, overlayRef.current, {
      sendBuyShop: (index) => NetClient.send({ type: 'buy_shop', index }),
      sendRoll: () => NetClient.send({ type: 'roll_shop' }),
      sendBuyXp: () => NetClient.send({ type: 'buy_xp' }),
      sendSellUnit: (uid) => NetClient.send({ type: 'sell_unit', uid }),
      sendMoveUnit: (uid, toLocation, col, row, benchIndex) =>
        NetClient.send({ type: 'move_unit', uid, toLocation, col, row, benchIndex }),
      sendEquipItem: (itemIndex, uid) => NetClient.send({ type: 'equip_item', itemIndex, uid }),
      sendUseRemover: (uid) => NetClient.send({ type: 'use_remover', uid }),
      sendToggleReady: () => NetClient.send({ type: 'toggle_ready' }),
    });
    engineRef.current = engine;
    NetClient.bindEngine(engine);

    const match = window.location.pathname.match(/^\/r\/([A-Za-z0-9]{4,10})/);
    const roomId = match ? match[1].toUpperCase() : undefined;
    void NetClient.connectWithWake({
      roomId,
      create: roomId ? 'coop' : 'solo',
    });

    return () => {
      NetClient.bindEngine(null);
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  return (
    <div className="ebt-root">
      <div ref={canvasWrapRef} className="ebt-canvas-wrap" />
      <div ref={overlayRef} className="ebt-overlay-3d" />

      <div className="ebt-hud">
        <TopBar />
        <LeftRail />
        <RightRail />
        <BottomDock />
      </div>

      {(!roomState || roomState.phase === 'lobby') && <LobbyOverlay />}
      <AugmentModal />
      <CodexModal />
      <MatchSummaryModal />

      {/* Center Moment Banner */}
      {banner && (
        <div key={banner.id} className="ebt-banner" style={{ borderColor: banner.color }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, fontSize: 16, fontWeight: 900, color: banner.color }}>
            <EmoteIcon name={banner.emote} size={22} />
            <span>{banner.title}</span>
          </div>
          <div style={{ fontSize: 11.5, color: '#e2e8f0', marginTop: 2 }}>{banner.subtitle}</div>
        </div>
      )}

      {toastError && (
        <div className="ebt-toast">
          <EmoteIcon name="emote_alert" size={15} /> {toastError}
        </div>
      )}

      {/* Hovered Beast Tooltip + Elemental Hex + Live Sigil Fusion Preview */}
      {hoveredUnit && BEAST_DEFS[hoveredUnit.unit.defId] && (() => {
        const def = BEAST_DEFS[hoveredUnit.unit.defId];
        const sIdx = hoveredUnit.unit.star - 1;
        const me = roomState ? roomState.players[roomState.mySide] : null;
        const heldItem = draggingItemIndex !== null && me ? me.items[draggingItemIndex] : null;
        let combineNotice: { ok: boolean; text: string; color: string } | null = null;
        if (heldItem && isSigil(heldItem)) {
          const existingSigil = hoveredUnit.unit.items.find((it) => isSigil(it));
          if (existingSigil) {
            if (existingSigil === heldItem) {
              combineNotice = { ok: false, text: 'Hai Ấn cùng hệ không thể hợp nhất!', color: '#f87171' };
            } else {
              const cid = combineSigils(heldItem, existingSigil);
              if (cid) {
                const cdef = ITEM_DEFS[cid];
                combineNotice = {
                  ok: true,
                  text: `SẼ GHÉP: ${cdef.icon} ${cdef.name} (${cdef.statsLabel})`,
                  color: cdef.color,
                };
              }
            }
          }
        }
        const elemHex =
          hoveredUnit.unit.location === 'board' && roomState
            ? roomState.elementalHexes.find((h) => h.col === hoveredUnit.unit.col && h.row === hoveredUnit.unit.row)
            : null;

        return (
          <div
            className="ebt-tooltip"
            style={{
              left: Math.min(window.innerWidth - 280, Math.max(8, hoveredUnit.screenX + 14)),
              top: Math.max(54, hoveredUnit.screenY - 120),
              borderColor: combineNotice ? combineNotice.color : undefined,
            }}
          >
            {combineNotice && (
              <div style={{ marginBottom: 5, padding: '3px 6px', borderRadius: 5, fontSize: 10.5, fontWeight: 800, background: combineNotice.ok ? 'rgba(250,204,21,0.16)' : 'rgba(185,28,28,0.35)', border: `1px solid ${combineNotice.color}`, color: combineNotice.ok ? '#fef08a' : '#fca5a5' }}>
                {combineNotice.text}
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontWeight: 800, fontSize: 12.5 }}>
              <span>{def.name} <span style={{ color: '#facc15' }}>{'★'.repeat(hoveredUnit.unit.star)}</span></span>
              {def.slotCost === 2 && <span className="ebt-badge gold">2 SLOT</span>}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 10.5, color: '#7dd3fc', marginTop: 2 }}>
              <TraitIcon id={def.origin} size={13} /> {ALL_TRAITS[def.origin].name}
              <TraitIcon id={def.element} size={13} /> {ALL_TRAITS[def.element].name}
              <span>· Tầm {def.range}</span>
            </div>
            <div style={{ fontSize: 11, marginTop: 4 }}>
              HP {def.hp[sIdx]} · ATK {def.ad[sIdx]} · Giáp {def.armor}/{def.mr} · TĐ {def.as.toFixed(2)}
            </div>
            <div style={{ fontSize: 10.5, color: '#fde047', marginTop: 4 }}>
              <b>{def.skillName}:</b> {def.skillDesc}
            </div>
            {elemHex && (
              <div style={{ marginTop: 4, fontSize: 10, color: ELEMENTAL_HEX_DEFS[elemHex.kind].color, fontWeight: 700 }}>
                {ELEMENTAL_HEX_DEFS[elemHex.kind].name}: {ELEMENTAL_HEX_DEFS[elemHex.kind].desc}
              </div>
            )}
            {hoveredUnit.unit.items.length > 0 && (
              <div style={{ marginTop: 4, fontSize: 10.5 }}>
                Đang đeo: {hoveredUnit.unit.items.map((id) => `${ITEM_DEFS[id].icon} ${ITEM_DEFS[id].name}`).join(', ')}
              </div>
            )}
          </div>
        );
      })()}

      {/* Generic Floating Tooltip (Traits / Items / Augments / Shop Cards) */}
      {hoveredTooltip && (
        <div
          className="ebt-tooltip"
          style={{
            left: Math.min(window.innerWidth - 270, Math.max(8, hoveredTooltip.x)),
            top: Math.max(50, Math.min(window.innerHeight - 140, hoveredTooltip.y)),
            borderColor: hoveredTooltip.color,
            whiteSpace: 'pre-line',
          }}
        >
          {hoveredTooltip.text}
        </div>
      )}
    </div>
  );
}
