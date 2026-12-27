import { useEffect, useRef } from 'react';
import { ALL_TRAITS, BEAST_DEFS, DAMAGE_TYPE_META, ELEMENTAL_HEX_DEFS, ITEM_DEFS, combineSigils, isSigil, type IconKey } from '@ebt/shared';
import { resetGameStore, useGameStore } from './store/gameStore';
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
import { GameIcon } from './ui/components/GameIcon';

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
  const combatOvertime = useGameStore((s) => s.combatOvertime);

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
      sendPingHex: (col, row) => NetClient.send({ type: 'ping_hex', col, row }),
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
      NetClient.disconnect();
      AudioManager.stopAll();
      engine.dispose();
      engineRef.current = null;
      resetGameStore(true);
    };
  }, []);

  return (
    <div className="ebt-root">
      <div ref={canvasWrapRef} className="ebt-canvas-wrap" />
      <div ref={overlayRef} className="ebt-overlay-3d" />
      {combatOvertime && roomState?.phase === 'combat' && <div className="ebt-overtime-vignette" />}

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
            <GameIcon name={banner.icon} size={22} />
            <span>{banner.title}</span>
          </div>
          <div style={{ fontSize: 11.5, color: '#334155', marginTop: 2 }}>{banner.subtitle}</div>
        </div>
      )}

      {toastError && (
        <div className="ebt-toast">
          <GameIcon name="ui_alert" size={15} invert /> {toastError}
        </div>
      )}

      {/* Hovered Beast Tooltip + Elemental Hex + Live Sigil Fusion Preview */}
      {hoveredUnit && BEAST_DEFS[hoveredUnit.unit.defId] && (() => {
        const def = BEAST_DEFS[hoveredUnit.unit.defId];
        const sIdx = hoveredUnit.unit.star - 1;
        const me = roomState ? roomState.players[roomState.mySide] : null;
        const heldItem = draggingItemIndex !== null && me ? me.items[draggingItemIndex] : null;
        let combineNotice: { ok: boolean; icon: IconKey; text: string; color: string } | null = null;
        if (heldItem && isSigil(heldItem)) {
          const existingSigil = hoveredUnit.unit.items.find((it) => isSigil(it));
          if (existingSigil) {
            const cid = combineSigils(heldItem, existingSigil);
            if (cid) {
              const cdef = ITEM_DEFS[cid];
              combineNotice = {
                ok: true,
                icon: cdef.icon,
                text: `SẼ GHÉP: ${cdef.name} (${cdef.statsLabel})`,
                color: cdef.color,
              };
            }
          }
        }
        const elemHex =
          hoveredUnit.unit.location === 'board' && roomState
            ? roomState.elementalHexes.find((h) => h.col === hoveredUnit.unit.col && h.row === hoveredUnit.unit.row)
            : null;
        const originTrait = ALL_TRAITS[def.origin];
        const elemTrait = ALL_TRAITS[def.element];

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
              <div style={{ marginBottom: 5, padding: '3px 6px', borderRadius: 5, fontSize: 10.5, fontWeight: 800, background: 'rgba(254,240,138,0.55)', border: `1px solid ${combineNotice.color}`, color: '#713f12', display: 'flex', alignItems: 'center', gap: 5 }}>
                <GameIcon name={combineNotice.icon} size={16} tint={combineNotice.color} badge />
                <span>{combineNotice.text}</span>
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 5, fontWeight: 800, fontSize: 12.5 }}>
              <span>{def.name} <span style={{ color: '#ca8a04' }}>{'★'.repeat(hoveredUnit.unit.star)}</span></span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                <span className={`ebt-dmg-tag ${def.damageType}`}>{DAMAGE_TYPE_META[def.damageType].short}</span>
                {def.slotCost === 2 && <span className="ebt-badge gold">2 SLOT</span>}
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 10.5, color: '#0369a1', marginTop: 2 }}>
              <GameIcon name={originTrait.icon} size={15} tint={originTrait.color} badge /> {originTrait.name}
              <GameIcon name={elemTrait.icon} size={15} tint={elemTrait.color} badge /> {elemTrait.name}
              <span>· Tầm {def.range}</span>
            </div>
            <div style={{ fontSize: 10.5, fontWeight: 700, color: DAMAGE_TYPE_META[def.damageType].color, marginTop: 2 }}>
              {DAMAGE_TYPE_META[def.damageType].short} ({DAMAGE_TYPE_META[def.damageType].full})
            </div>
            <div style={{ fontSize: 11, marginTop: 3 }}>
              HP {def.hp[sIdx]} · STVL {def.ad[sIdx]} · Giáp {def.armor}/{def.mr} · TĐ {def.as.toFixed(2)}
            </div>
            <div style={{ fontSize: 10.5, color: '#b45309', marginTop: 4 }}>
              <b>{def.skillName}:</b> {def.skillDesc}
            </div>
            {elemHex && (
              <div style={{ marginTop: 4, fontSize: 10, color: ELEMENTAL_HEX_DEFS[elemHex.kind].color, fontWeight: 700 }}>
                {ELEMENTAL_HEX_DEFS[elemHex.kind].name}: {ELEMENTAL_HEX_DEFS[elemHex.kind].desc}
              </div>
            )}
            {hoveredUnit.unit.items.length > 0 && (
              <div style={{ marginTop: 5, fontSize: 10.5, display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 4 }}>
                <span style={{ fontWeight: 700 }}>Đang đeo:</span>
                {hoveredUnit.unit.items.map((id, i) => {
                  const idef = ITEM_DEFS[id];
                  return (
                    <span key={`${id}_${i}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                      <GameIcon name={idef.icon} size={15} tint={idef.color} badge />
                      <span>{idef.name}</span>
                    </span>
                  );
                })}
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
