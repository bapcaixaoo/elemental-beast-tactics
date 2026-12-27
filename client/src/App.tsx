import { useEffect, useRef } from 'react';
import { ALL_TRAITS, BEAST_DEFS, ITEM_DEFS, combineSigils, isSigil } from '@ebt/shared';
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
import { CompendiumModal } from './ui/CompendiumModal';
import { MatchSummaryModal } from './ui/MatchSummaryModal';

export function App() {
  const canvasWrapRef = useRef<HTMLDivElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<EngineController | null>(null);

  const roomState = useGameStore((s) => s.roomState);
  const banner = useGameStore((s) => s.banner);
  const toastError = useGameStore((s) => s.toastError);
  const hoveredUnit = useGameStore((s) => s.hoveredUnit);
  const hoveredItemPreview = useGameStore((s) => s.hoveredItemPreview);
  const draggingItemIndex = useGameStore((s) => s.draggingItemIndex);
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);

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
      sendCastSpell: (slot, x, z, targetUid) =>
        NetClient.send({ type: 'cast_spell', slot, x, z, targetUid }),
      onHoverUnitChange: () => {},
      onHighlightBoard: () => {},
    });
    engineRef.current = engine;
    NetClient.bindEngine(engine);

    // Check if URL is /r/:roomId
    const match = window.location.pathname.match(/^\/r\/([A-Za-z0-9]{4,10})/);
    const roomId = match ? match[1].toUpperCase() : undefined;
    void NetClient.connectWithWake({
      roomId,
      create: roomId ? 'pvp' : 'solo',
      botDifficulty: 'tactical',
    });

    return () => {
      NetClient.bindEngine(null);
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    engineRef.current?.setGraphicsQuality(graphicsQuality === 'lite');
  }, [graphicsQuality]);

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
      <CompendiumModal />
      <MatchSummaryModal />

      {/* Center Moment Banner (Evolution / Perfect Parry / Overtime / Sudden Death / Arena Modifier) */}
      {banner && (
        <div key={banner.id} className="ebt-banner" style={{ borderColor: banner.color }}>
          <div style={{ fontSize: 17, fontWeight: 900, color: banner.color }}>{banner.title}</div>
          <div style={{ fontSize: 12, color: '#e2e8f0' }}>{banner.subtitle}</div>
        </div>
      )}

      {toastError && <div className="ebt-toast">⚠️ {toastError}</div>}

      {/* Hovered Beast Tooltip + Live Sigil Combine Preview */}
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
              combineNotice = {
                ok: false,
                text: '⚠️ Hai Ấn cùng hệ không thể hợp nhất!',
                color: '#f87171',
              };
            } else {
              const cid = combineSigils(heldItem, existingSigil);
              if (cid) {
                const cdef = ITEM_DEFS[cid];
                combineNotice = {
                  ok: true,
                  text: `✨ SẼ GHÉP THÀNH: ${cdef.icon} ${cdef.name} (${cdef.statsLabel})${cdef.passive ? ` — ${cdef.passive}` : ''}`,
                  color: cdef.color,
                };
              }
            }
          }
        }
        return (
          <div
            className="ebt-tooltip"
            style={{
              left: Math.min(window.innerWidth - 275, hoveredUnit.screenX + 14),
              top: Math.max(60, hoveredUnit.screenY - 90),
              borderColor: combineNotice ? combineNotice.color : undefined,
            }}
          >
            {combineNotice && (
              <div
                style={{
                  marginBottom: 6,
                  padding: '4px 6px',
                  borderRadius: 6,
                  fontSize: 10.5,
                  fontWeight: 800,
                  background: combineNotice.ok ? 'rgba(250,204,21,0.16)' : 'rgba(185,28,28,0.35)',
                  border: `1px solid ${combineNotice.color}`,
                  color: combineNotice.ok ? '#fef08a' : '#fca5a5',
                }}
              >
                {combineNotice.text}
              </div>
            )}
            <div style={{ fontWeight: 800, fontSize: 13 }}>
              {def.name} <span style={{ color: '#facc15' }}>{'★'.repeat(hoveredUnit.unit.star)}</span>
            </div>
            <div style={{ fontSize: 10.5, color: '#7dd3fc' }}>
              {ALL_TRAITS[def.origin].icon} {ALL_TRAITS[def.origin].name} · {ALL_TRAITS[def.element].icon} {ALL_TRAITS[def.element].name} · Tầm {def.range}
            </div>
            <div style={{ fontSize: 11, marginTop: 4 }}>
              ❤️ {def.hp[sIdx]} · ⚔️ {def.ad[sIdx]} · 🛡️ {def.armor}/{def.mr} · ⚡ {def.as.toFixed(2)}
            </div>
            <div style={{ fontSize: 10.5, color: '#fde047', marginTop: 4 }}>
              <b>{def.skillName}:</b> {def.skillDesc}
            </div>
            {hoveredUnit.unit.items.length > 0 && (
              <div style={{ marginTop: 4, fontSize: 10.5 }}>
                Đang đeo: {hoveredUnit.unit.items.map((id) => `${ITEM_DEFS[id].icon} ${ITEM_DEFS[id].name}`).join(', ')}
              </div>
            )}
          </div>
        );
      })()}

      {/* Hovered Item Preview Tooltip */}
      {hoveredItemPreview && (
        <div
          className="ebt-tooltip"
          style={{
            left: Math.min(window.innerWidth - 260, hoveredItemPreview.x),
            top: Math.max(60, hoveredItemPreview.y - 60),
            borderColor: hoveredItemPreview.color,
            whiteSpace: 'pre-line',
          }}
        >
          {hoveredItemPreview.text}
        </div>
      )}
    </div>
  );
}
