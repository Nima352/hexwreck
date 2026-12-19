import React from 'react';
import { MAP_DEFS, MapId } from '../game/types';
import { HexwreckEmblem } from './PixelIcons';

interface TitleScreenProps {
  selectedMap: MapId;
  botCount: number;
  onSelectMap: (mapId: MapId) => void;
  onChangeBotCount: (count: number) => void;
  onStartSolo: () => void;
  onStartLocal2P: () => void;
  onOpenLanLobby: () => void;
  onOpenGuide: () => void;
}

const MAPS: MapId[] = ['ruined_spire', 'magma_foundry', 'shattered_library'];

export const TitleScreen: React.FC<TitleScreenProps> = ({
  selectedMap,
  botCount,
  onSelectMap,
  onChangeBotCount,
  onStartSolo,
  onStartLocal2P,
  onOpenLanLobby,
  onOpenGuide,
}) => {
  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between pointer-events-none">
      {/* Subtle top & bottom gradient scrims so title and footer read cleanly over live pixel battle */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(180deg, rgba(7,9,18,0.82) 0%, rgba(7,9,18,0.22) 34%, rgba(7,9,18,0.26) 66%, rgba(7,9,18,0.92) 100%)',
        }}
      />

      {/* Top Emblem Lockup */}
      <div className="relative z-10 flex flex-col items-center pt-7 sm:pt-10 px-4">
        <HexwreckEmblem className="w-[300px] sm:w-[440px] max-w-[92vw] h-auto drop-shadow-[0_10px_0_rgba(4,6,12,0.85)]" />
        <p className="mt-2 text-xs sm:text-sm text-[#cbd5e1] tracking-wide text-center font-medium">
          Destructible Pixel Arena · 10 Chaotic Physics Spells · Procedural Ragdoll Combat
        </p>
      </div>

      {/* Bottom Action Dock & Arena Setup */}
      <div className="relative z-10 flex flex-col items-center gap-4 pb-5 px-4 pointer-events-auto">
        {/* Primary CTA + Secondary Modes */}
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            data-start="true"
            onClick={onStartSolo}
            className="pixel-btn font-pixel bg-[#ff6d1f] hover:bg-[#ff8542] text-[#090b14] font-bold text-sm sm:text-base px-7 py-3 cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#ffd54f]"
          >
            PLAY SOLO CHAOS
          </button>

          <button
            type="button"
            onClick={onStartLocal2P}
            className="pixel-btn font-pixel bg-[#1c2440] hover:bg-[#273359] text-[#eef2ff] text-xs sm:text-sm px-5 py-3 cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#00d4ff]"
          >
            2P LOCAL DUEL
          </button>

          <button
            type="button"
            onClick={onOpenLanLobby}
            className="pixel-btn font-pixel bg-[#1c2440] hover:bg-[#273359] text-[#eef2ff] text-xs sm:text-sm px-5 py-3 cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#00d4ff]"
          >
            LAN & WIZARD
          </button>
        </div>

        {/* Compact Arena & Bot Selector Bar */}
        <div className="pixel-panel px-4 py-3 flex flex-wrap items-center justify-center gap-4 sm:gap-6 max-w-4xl">
          {/* Map Selector */}
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-mono-num text-[#94a3b8] uppercase tracking-wider">Arena</span>
            <div className="flex items-center gap-1.5" role="group" aria-label="Select Arena">
              {MAPS.map((mId) => {
                const def = MAP_DEFS[mId];
                const active = selectedMap === mId;
                return (
                  <button
                    key={mId}
                    type="button"
                    onClick={() => onSelectMap(mId)}
                    className={`px-2.5 py-1.5 text-xs font-semibold border cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#2a365e] border-[#ffd54f] text-[#ffffff]'
                        : 'bg-[#111629] border-[#2e3859] text-[#94a3b8] hover:text-[#eef2ff]'
                    }`}
                  >
                    {def.name.replace('The ', '')}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="h-5 w-px bg-[#2e3859] hidden sm:block" aria-hidden="true" />

          {/* Chaos Bots Count */}
          <div className="flex items-center gap-2">
            <label htmlFor="bot-count-select" className="text-[11px] font-mono-num text-[#94a3b8] uppercase tracking-wider">
              Chaos Bots
            </label>
            <div className="flex items-center gap-1">
              {[1, 2, 3, 5, 7].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => onChangeBotCount(n)}
                  aria-label={`${n} Chaos Bots`}
                  className={`w-7 h-7 font-mono-num text-xs font-bold border cursor-pointer transition-colors ${
                    botCount === n
                      ? 'bg-[#2a365e] border-[#00d4ff] text-[#ffffff]'
                      : 'bg-[#111629] border-[#2e3859] text-[#94a3b8] hover:text-[#eef2ff]'
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>

          <div className="h-5 w-px bg-[#2e3859] hidden sm:block" aria-hidden="true" />

          {/* Spells & Controls Guide */}
          <button
            type="button"
            onClick={onOpenGuide}
            className="text-xs font-semibold text-[#7dd3fc] hover:text-[#ffffff] underline underline-offset-4 cursor-pointer whitespace-nowrap shrink-0"
          >
            Spells & Controls
          </button>
        </div>

        {/* Single Flat Borderless Control Hint Line */}
        <p className="text-[11px] font-mono-num text-[#94a3b8] text-center tracking-tight">
          A/D Move · W/Space Jump · Mouse Aim & Cast · Shift/RMB Dash & Parry · Q/Scroll Switch Spell · 1–4 Emote · Enter Start
        </p>
      </div>
    </div>
  );
};
