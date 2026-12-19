import React from 'react';
import {
  HatStyle,
  MAP_DEFS,
  MapId,
  WIZARD_PALETTES,
} from '../game/types';
import type { ConnectionStatus } from '../game/net/NetworkManager';
import { WizardPreviewSvg } from './PixelIcons';

interface LanLobbyProps {
  playerName: string;
  paletteId: string;
  hatStyle: HatStyle;
  selectedMap: MapId;
  serverUrl: string;
  netStatus: ConnectionStatus;
  netMessage: string;
  onChangeName: (name: string) => void;
  onChangePalette: (id: string) => void;
  onChangeHat: (hat: HatStyle) => void;
  onSelectMap: (mapId: MapId) => void;
  onChangeServerUrl: (url: string) => void;
  onConnect: () => void;
  onDisconnect: () => void;
  onLaunchArena: () => void;
  onBack: () => void;
}

const HAT_OPTIONS: Array<{ id: HatStyle; label: string }> = [
  { id: 'pointy', label: 'Classic Pointy' },
  { id: 'crown', label: 'Crowned Mage' },
  { id: 'mushroom', label: 'Mushroom Cap' },
  { id: 'cyber', label: 'Cyber Hood' },
];

export const LanLobby: React.FC<LanLobbyProps> = ({
  playerName,
  paletteId,
  hatStyle,
  selectedMap,
  serverUrl,
  netStatus,
  netMessage,
  onChangeName,
  onChangePalette,
  onChangeHat,
  onSelectMap,
  onChangeServerUrl,
  onConnect,
  onDisconnect,
  onLaunchArena,
  onBack,
}) => {
  const palette = WIZARD_PALETTES.find((p) => p.id === paletteId) || WIZARD_PALETTES[0];

  const statusColor =
    netStatus === 'connected'
      ? 'text-[#4ade80]'
      : netStatus === 'connecting'
        ? 'text-[#ffd54f]'
        : netStatus === 'error'
          ? 'text-[#f87171]'
          : 'text-[#94a3b8]';

  const dotColor =
    netStatus === 'connected'
      ? 'bg-[#4ade80]'
      : netStatus === 'connecting'
        ? 'bg-[#ffd54f]'
        : netStatus === 'error'
          ? 'bg-[#f87171]'
          : 'bg-[#64748b]';

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(7, 9, 18, 0.84)' }}
    >
      <div className="pixel-panel w-full max-w-3xl max-h-[92vh] overflow-y-auto p-6">
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#2b3454]">
          <div>
            <h2 className="font-pixel text-xl text-[#f8fafc] tracking-wide">
              WIZARD CUSTOMIZER & LAN ARENA
            </h2>
            <p className="text-xs text-[#94a3b8] mt-1">
              Customize your wizard robe & hat, or connect to a local LAN WebSocket server.
            </p>
          </div>
          <button
            type="button"
            onClick={onBack}
            className="pixel-btn px-3.5 py-2 text-xs font-pixel bg-[#1c2440] text-[#eef2ff] cursor-pointer whitespace-nowrap shrink-0"
          >
            BACK
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-5">
          {/* Left Column: Wizard Customizer + Live SVG Preview */}
          <div className="flex flex-col gap-4">
            <div className="flex items-center gap-4 p-4 bg-[#0b0f1e] border border-[#2b3454]">
              <div className="w-24 h-24 flex items-center justify-center bg-[#141a30] border border-[#323d63] shrink-0">
                <WizardPreviewSvg palette={palette} hatStyle={hatStyle} className="w-20 h-20" />
              </div>
              <div className="flex-1 min-w-0">
                <label htmlFor="wizard-name-input" className="block text-xs font-mono-num text-[#94a3b8] uppercase">
                  Wizard Name
                </label>
                <input
                  id="wizard-name-input"
                  type="text"
                  maxLength={14}
                  value={playerName}
                  onChange={(e) => onChangeName(e.target.value)}
                  placeholder="Arcanist"
                  className="mt-1.5 w-full bg-[#151c33] border border-[#3e4c7a] px-3 py-2 text-sm text-[#ffffff] font-semibold focus:outline-none focus:border-[#00d4ff]"
                />
                <p className="mt-2 text-xs text-[#94a3b8]">
                  {palette.name} · {HAT_OPTIONS.find((h) => h.id === hatStyle)?.label}
                </p>
              </div>
            </div>

            {/* Robe Color Picker */}
            <div>
              <span className="block text-xs font-mono-num text-[#94a3b8] uppercase mb-2">
                Robe Palette
              </span>
              <div className="grid grid-cols-2 gap-2">
                {WIZARD_PALETTES.map((p) => {
                  const selected = p.id === paletteId;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onChangePalette(p.id)}
                      aria-label={`Select ${p.name} robe`}
                      className={`flex items-center gap-2 px-2.5 py-1.5 border text-xs cursor-pointer transition-colors whitespace-nowrap ${
                        selected
                          ? 'bg-[#263259] border-[#ffd54f] text-[#ffffff]'
                          : 'bg-[#0f1426] border-[#293252] text-[#cbd5e1] hover:border-[#4c5b8c]'
                      }`}
                    >
                      <span
                        className="w-3.5 h-3.5 shrink-0 border border-[#090b14]"
                        style={{ backgroundColor: p.primary }}
                      />
                      <span>{p.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Hat Style Selector */}
            <div>
              <span className="block text-xs font-mono-num text-[#94a3b8] uppercase mb-2">
                Hat Style
              </span>
              <div className="grid grid-cols-2 gap-2">
                {HAT_OPTIONS.map((h) => {
                  const selected = hatStyle === h.id;
                  return (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => onChangeHat(h.id)}
                      className={`px-3 py-2 text-xs font-semibold border cursor-pointer transition-colors whitespace-nowrap ${
                        selected
                          ? 'bg-[#263259] border-[#00d4ff] text-[#ffffff]'
                          : 'bg-[#0f1426] border-[#293252] text-[#cbd5e1] hover:border-[#4c5b8c]'
                      }`}
                    >
                      {h.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right Column: LAN WebSocket Connection & Map */}
          <div className="flex flex-col justify-between gap-4">
            <div className="flex flex-col gap-4">
              <div>
                <label htmlFor="lan-url-input" className="block text-xs font-mono-num text-[#94a3b8] uppercase">
                  LAN WebSocket Server
                </label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    id="lan-url-input"
                    type="text"
                    value={serverUrl}
                    onChange={(e) => onChangeServerUrl(e.target.value)}
                    placeholder="ws://192.168.1.10:8080"
                    className="flex-1 min-w-0 bg-[#151c33] border border-[#3e4c7a] px-3 py-2 text-xs font-mono-num text-[#ffffff] focus:outline-none focus:border-[#00d4ff]"
                  />
                  {netStatus === 'connected' || netStatus === 'connecting' ? (
                    <button
                      type="button"
                      onClick={onDisconnect}
                      className="pixel-btn px-3.5 py-2 text-xs font-pixel bg-[#7f1d1d] text-[#ffffff] cursor-pointer whitespace-nowrap shrink-0"
                    >
                      LEAVE
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onConnect}
                      className="pixel-btn px-3.5 py-2 text-xs font-pixel bg-[#223057] hover:bg-[#2c3f73] text-[#ffffff] cursor-pointer whitespace-nowrap shrink-0"
                    >
                      CONNECT
                    </button>
                  )}
                </div>

                {/* Live WebSocket Connection Status */}
                <div className="mt-2.5 flex items-start gap-2 text-xs">
                  <span className={`w-2 h-2 mt-1 shrink-0 ${dotColor}`} aria-hidden="true" />
                  <span className={`${statusColor} leading-snug`}>{netMessage}</span>
                </div>
              </div>

              {/* Arena Selection */}
              <div>
                <span className="block text-xs font-mono-num text-[#94a3b8] uppercase mb-2">
                  Arena Map
                </span>
                <div className="flex flex-col gap-1.5">
                  {(['ruined_spire', 'magma_foundry', 'shattered_library'] as MapId[]).map((mId) => {
                    const def = MAP_DEFS[mId];
                    const active = selectedMap === mId;
                    return (
                      <button
                        key={mId}
                        type="button"
                        onClick={() => onSelectMap(mId)}
                        className={`text-left px-3 py-2 border cursor-pointer transition-colors ${
                          active
                            ? 'bg-[#263259] border-[#ffd54f] text-[#ffffff]'
                            : 'bg-[#0f1426] border-[#293252] text-[#cbd5e1] hover:border-[#4c5b8c]'
                        }`}
                      >
                        <div className="text-xs font-bold">{def.name}</div>
                        <div className="text-[11px] text-[#94a3b8]">{def.subtitle}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-[#2b3454] flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={onLaunchArena}
                className="pixel-btn font-pixel bg-[#ff6d1f] hover:bg-[#ff8542] text-[#090b14] font-bold text-xs sm:text-sm px-5 py-2.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                {netStatus === 'connected' ? 'READY & DEPLOY' : 'ENTER ARENA'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
