import React from 'react';
import {
  AudioSettings,
  EmoteType,
  HudSnapshot,
  HudWizardState,
  MATCH_WIN_TARGET,
  SPELL_DEFS,
} from '../game/types';
import { HeartPipIcon, SpellPixelIcon } from './PixelIcons';

interface GameHudProps {
  hud: HudSnapshot;
  audio: AudioSettings;
  onToggleMute: () => void;
  onToggleMusic: () => void;
  onToggleCrt: () => void;
  onOpenGuide: () => void;
  onTogglePause: () => void;
  onTriggerEmote: (emote: EmoteType) => void;
}

const PlayerPanel: React.FC<{ player: HudWizardState; label: string; alignRight?: boolean }> = ({
  player,
  label,
  alignRight = false,
}) => {
  const hearts = 5;
  const hpPerHeart = player.maxHp / hearts;
  const secondaryDef = player.secondarySpell ? SPELL_DEFS[player.secondarySpell] : null;
  const dashReady = player.dashCooldownRatio <= 0.02;

  return (
    <div
      className={`px-3 py-2 bg-[#0b0e1c]/90 border-2 border-[#364163] shadow-[0_4px_0_rgba(4,6,12,0.8)] ${
        alignRight ? 'items-end text-right' : 'items-start text-left'
      } flex flex-col gap-1.5 min-w-[205px]`}
    >
      {/* Header Row: Name + Win Pips */}
      <div className={`w-full flex items-center justify-between gap-3 ${alignRight ? 'flex-row-reverse' : ''}`}>
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="w-2.5 h-2.5 shrink-0 border border-[#090b14]"
            style={{ backgroundColor: player.palette.primary }}
          />
          <span className="font-pixel text-xs text-[#f8fafc] truncate max-w-[110px]">
            {player.name}
          </span>
          <span className="text-[10px] font-mono-num text-[#94a3b8]">{label}</span>
        </div>

        {/* Round Wins Pips (first to 3) */}
        <div className="flex items-center gap-1" aria-label={`${player.roundWins} of ${MATCH_WIN_TARGET} round wins`}>
          {Array.from({ length: MATCH_WIN_TARGET }).map((_, idx) => (
            <span
              key={idx}
              className={`w-2 h-2 border border-[#090b14] ${
                idx < player.roundWins ? 'bg-[#ffd54f]' : 'bg-[#1f263e]'
              }`}
            />
          ))}
        </div>
      </div>

      {/* Vitality Heart Pips + Integer HP */}
      <div className={`w-full flex items-center justify-between gap-2 ${alignRight ? 'flex-row-reverse' : ''}`}>
        <div className="flex items-center gap-1">
          {Array.from({ length: hearts }).map((_, i) => {
            const threshold = (i + 1) * hpPerHeart;
            const state =
              player.hp >= threshold - 2
                ? 'full'
                : player.hp >= threshold - hpPerHeart * 0.6
                  ? 'half'
                  : 'empty';
            return <HeartPipIcon key={i} state={state} color={player.palette.primary} />;
          })}
        </div>
        <span className="font-mono-num text-xs font-bold text-[#e2e8f0]">
          {player.alive ? `${player.hp}` : 'KO'}
        </span>
      </div>

      {/* Spell Slots + Dash Readiness */}
      <div className={`w-full flex items-center gap-1.5 pt-0.5 ${alignRight ? 'flex-row-reverse' : ''}`}>
        {/* Slot 1: Arcane Bolt */}
        <div
          className={`flex items-center gap-1.5 px-1.5 py-1 border ${
            player.activeSlot === 0
              ? 'border-[#63e6ff] bg-[#182442]'
              : 'border-[#273152] bg-[#0e1324] opacity-75'
          }`}
        >
          <SpellPixelIcon spellId="arcane_bolt" className="w-5 h-5" />
          <div className="leading-none text-left">
            <div className="font-pixel text-[9px] text-[#e2e8f0]">BOLT</div>
            <div className="font-mono-num text-[9px] text-[#63e6ff]">INF</div>
          </div>
        </div>

        {/* Slot 2: Pickup Spell */}
        <div
          className={`flex items-center gap-1.5 px-1.5 py-1 border ${
            secondaryDef && player.activeSlot === 1
              ? 'border-[#ffd54f] bg-[#241f38]'
              : 'border-[#273152] bg-[#0e1324]'
          }`}
        >
          {secondaryDef ? (
            <>
              <SpellPixelIcon spellId={secondaryDef.id} className="w-5 h-5" />
              <div className="leading-none text-left">
                <div className="font-pixel text-[9px] text-[#ffffff]">
                  {secondaryDef.shortName}
                </div>
                <div className="font-mono-num text-[9px] text-[#ffd54f]">
                  x{player.secondaryCharges}
                </div>
              </div>
            </>
          ) : (
            <div className="px-1.5 py-0.5 font-mono-num text-[9px] text-[#64748b] whitespace-nowrap">
              NO DROP
            </div>
          )}
        </div>

        {/* Dash / Parry Cooldown Gauge */}
        <div className="ml-auto flex flex-col items-end gap-0.5">
          <span
            className={`font-pixel text-[8px] ${
              dashReady ? 'text-[#ffd54f]' : 'text-[#64748b]'
            }`}
          >
            {dashReady ? 'DASH' : 'WAIT'}
          </span>
          <div className="w-10 h-1.5 bg-[#1b2238] border border-[#2c3759]">
            <div
              className="h-full transition-transform duration-75 origin-left"
              style={{
                backgroundColor: dashReady ? '#ffd54f' : '#38bdf8',
                transform: `scaleX(${1 - player.dashCooldownRatio})`,
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
};

export const GameHud: React.FC<GameHudProps> = ({
  hud,
  audio,
  onToggleMute,
  onToggleMusic,
  onToggleCrt,
  onOpenGuide,
  onTogglePause,
  onTriggerEmote,
}) => {
  const p1 = hud.players.find((p) => p.controlType === 'p1');
  const p2 = hud.players.find((p) => p.controlType === 'p2');
  const timeSec = Math.ceil(hud.timeRemaining);
  const mins = Math.floor(timeSec / 60);
  const secs = String(timeSec % 60).padStart(2, '0');

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-3 sm:p-4">
      {/* Top Perimeter Row */}
      <div className="flex items-start justify-between gap-3">
        {/* Top-Left: Kill Feed */}
        <div className="flex flex-col gap-1 w-56 min-h-[32px]">
          {hud.killFeed.map((item) => (
            <div
              key={item.id}
              className="px-2 py-0.5 bg-[#090c18]/85 border border-[#273152] text-[11px] font-semibold truncate"
              style={{ color: item.color }}
            >
              {item.text}
            </div>
          ))}
        </div>

        {/* Top-Center: Round / Clock / Survivors */}
        <div
          className={`px-4 py-1.5 bg-[#0b0e1c]/90 border-2 ${
            hud.suddenDeath ? 'border-[#ff3d00]' : 'border-[#384369]'
          } shadow-[0_4px_0_rgba(4,6,12,0.8)] flex items-center gap-4`}
        >
          <div className="text-center leading-tight">
            <div className="text-[9px] font-mono-num uppercase text-[#94a3b8]">Round</div>
            <div className="font-pixel text-sm text-[#f8fafc]">{hud.roundNumber}</div>
          </div>

          <div className="h-6 w-px bg-[#2c3659]" aria-hidden="true" />

          <div className="text-center leading-tight min-w-[54px]">
            <div className={`text-[9px] font-mono-num uppercase ${hud.suddenDeath ? 'text-[#ff5252]' : 'text-[#94a3b8]'}`}>
              {hud.suddenDeath ? 'Sudden' : 'Time'}
            </div>
            <div
              className={`font-mono-num text-base font-bold ${
                hud.suddenDeath ? 'text-[#ff5252]' : 'text-[#ffd54f]'
              }`}
            >
              {mins}:{secs}
            </div>
          </div>

          <div className="h-6 w-px bg-[#2c3659]" aria-hidden="true" />

          <div className="text-center leading-tight">
            <div className="text-[9px] font-mono-num uppercase text-[#94a3b8]">Alive</div>
            <div className="font-mono-num text-sm font-bold text-[#7dd3fc]">
              {hud.aliveCount}/{hud.totalCount}
            </div>
          </div>
        </div>

        {/* Top-Right: Compact Square Utility Controls */}
        <div className="flex items-center gap-1.5 pointer-events-auto">
          <button
            type="button"
            tabIndex={-1}
            aria-label={audio.muted ? 'Unmute audio' : 'Mute audio'}
            title="Mute / Unmute [M]"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            className={`w-9 h-9 flex items-center justify-center border-2 cursor-pointer text-xs font-mono-num font-bold ${
              audio.muted
                ? 'bg-[#2c151b] border-[#7f1d1d] text-[#fca5a5]'
                : 'bg-[#0e1324]/92 border-[#39456b] text-[#e2e8f0] hover:border-[#7dd3fc]'
            }`}
          >
            {audio.muted ? 'OFF' : 'SFX'}
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label={audio.musicEnabled ? 'Disable chiptune music' : 'Enable chiptune music'}
            title="Battle Synth Music"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMusic();
            }}
            className={`w-9 h-9 flex items-center justify-center border-2 cursor-pointer text-xs font-mono-num font-bold ${
              audio.musicEnabled
                ? 'bg-[#1e2c52] border-[#ffd54f] text-[#ffd54f]'
                : 'bg-[#0e1324]/92 border-[#39456b] text-[#94a3b8] hover:border-[#7dd3fc]'
            }`}
          >
            BGM
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label={audio.crtEnabled ? 'Disable CRT scanlines' : 'Enable CRT scanlines'}
            title="Toggle CRT Scanlines"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleCrt();
            }}
            className={`w-9 h-9 flex items-center justify-center border-2 cursor-pointer text-xs font-mono-num font-bold ${
              audio.crtEnabled
                ? 'bg-[#1e2c52] border-[#00d4ff] text-[#00d4ff]'
                : 'bg-[#0e1324]/92 border-[#39456b] text-[#94a3b8] hover:border-[#7dd3fc]'
            }`}
          >
            CRT
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Open Spells and Controls Guide"
            title="Spells & Controls"
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenGuide();
            }}
            className="w-9 h-9 flex items-center justify-center border-2 bg-[#0e1324]/92 border-[#39456b] text-[#e2e8f0] hover:border-[#7dd3fc] cursor-pointer font-pixel text-xs"
          >
            ?
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Pause Game"
            title="Pause [Esc / P]"
            onClick={(e) => {
              e.currentTarget.blur();
              onTogglePause();
            }}
            className="w-9 h-9 flex items-center justify-center border-2 bg-[#0e1324]/92 border-[#39456b] text-[#e2e8f0] hover:border-[#ffd54f] cursor-pointer font-pixel text-xs"
          >
            II
          </button>
        </div>
      </div>

      {/* Transient Center Announcement Banner (Round Start / Sudden Death / Winner) */}
      {hud.bannerText && (
        <div className="self-center px-5 py-2 bg-[#090c18]/92 border-2 border-[#ffd54f] shadow-[0_6px_0_rgba(4,6,12,0.85)]">
          <span
            className="font-pixel text-base sm:text-xl tracking-wider"
            style={{ color: hud.bannerColor }}
          >
            {hud.bannerText}
          </span>
        </div>
      )}

      {/* Bottom Perimeter Row */}
      <div className="flex items-end justify-between gap-3">
        {/* Bottom-Left: P1 Vitality & Spells + Quick Emote Buttons */}
        <div className="flex flex-col gap-1.5">
          {p1 && <PlayerPanel player={p1} label="P1" />}
          <div className="flex items-center gap-1 pointer-events-auto">
            {(
              [
                { id: 'coffee', key: '1', label: 'Coffee emote', text: '1:CUP' },
                { id: 'skull', key: '2', label: 'Skull emote', text: '2:SKL' },
                { id: 'confused', key: '3', label: 'Confused emote', text: '3:???' },
                { id: 'laugh', key: '4', label: 'Laugh emote', text: '4:LOL' },
              ] as Array<{ id: EmoteType; key: string; label: string; text: string }>
            ).map((em) => (
              <button
                key={em.id}
                type="button"
                tabIndex={-1}
                aria-label={em.label}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onTriggerEmote(em.id);
                }}
                className="px-2 py-1 bg-[#0b0e1c]/88 border border-[#313c60] hover:border-[#ffd54f] text-[10px] font-mono-num text-[#cbd5e1] cursor-pointer"
              >
                {em.text}
              </button>
            ))}
          </div>
        </div>

        {/* Bottom-Right: P2 Panel in 2P mode, OR compact Bot Roster alive indicators */}
        {p2 ? (
          <PlayerPanel player={p2} label="P2" alignRight />
        ) : (
          <div className="hidden sm:flex items-center gap-2 px-3 py-2 bg-[#0b0e1c]/88 border-2 border-[#2d3654]">
            {hud.players.map((pl) => (
              <div
                key={pl.id}
                className={`flex items-center gap-1.5 text-[11px] font-mono-num ${
                  pl.alive ? 'text-[#e2e8f0]' : 'text-[#475569] line-through'
                }`}
              >
                <span
                  className="w-2 h-2 border border-[#090b14]"
                  style={{ backgroundColor: pl.alive ? pl.palette.primary : '#334155' }}
                />
                <span>{pl.name}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
