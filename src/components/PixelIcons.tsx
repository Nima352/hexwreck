import React from 'react';
import type { HatStyle, PaletteColor, SpellId } from '../game/types';

export const HexwreckEmblem: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg
    viewBox="0 0 420 96"
    className={className}
    role="img"
    aria-label="HEXWRECK"
    shapeRendering="crispEdges"
  >
    {/* Carved obsidian stone plaque backplate */}
    <rect x="8" y="14" width="404" height="74" fill="#070912" />
    <rect x="12" y="10" width="396" height="74" fill="#151b30" />
    <rect x="14" y="12" width="392" height="4" fill="#2e385c" />
    <rect x="14" y="78" width="392" height="4" fill="#090c18" />

    {/* Left arcane crystal sigil */}
    <polygon points="34,26 44,46 34,66 24,46" fill="#00d4ff" />
    <polygon points="34,30 40,46 34,62 28,46" fill="#b2f5ff" />
    <rect x="33" y="42" width="2" height="8" fill="#ffffff" />

    {/* Right fiery rune sigil */}
    <polygon points="386,26 396,46 386,66 376,46" fill="#ff6d1f" />
    <polygon points="386,30 392,46 386,62 380,46" fill="#ffd54f" />
    <rect x="385" y="42" width="2" height="8" fill="#ffffff" />

    {/* Stepped shadow lettering */}
    <text
      x="210"
      y="64"
      textAnchor="middle"
      fill="#070912"
      fontFamily="'Silkscreen', monospace"
      fontWeight="700"
      fontSize="44"
      letterSpacing="4"
    >
      HEXWRECK
    </text>
    {/* Bevel rim */}
    <text
      x="210"
      y="60"
      textAnchor="middle"
      fill="#7c3aed"
      fontFamily="'Silkscreen', monospace"
      fontWeight="700"
      fontSize="44"
      letterSpacing="4"
    >
      HEXWRECK
    </text>
    {/* Crisp foreground face */}
    <text
      x="210"
      y="57"
      textAnchor="middle"
      fill="#f8fafc"
      fontFamily="'Silkscreen', monospace"
      fontWeight="700"
      fontSize="44"
      letterSpacing="4"
    >
      HEXWRECK
    </text>

    {/* Subtle cracked stone accent line */}
    <rect x="58" y="70" width="304" height="2" fill="#3b476e" />
    <rect x="155" y="70" width="110" height="2" fill="#ffd54f" />
  </svg>
);

export const SpellPixelIcon: React.FC<{ spellId: SpellId; className?: string }> = ({
  spellId,
  className = 'w-6 h-6',
}) => {
  return (
    <svg viewBox="0 0 24 24" className={className} shapeRendering="crispEdges" aria-hidden="true">
      <rect x="1" y="1" width="22" height="22" fill="#090c17" />
      <rect x="2" y="2" width="20" height="20" fill="#171d33" />
      {spellId === 'arcane_bolt' && (
        <>
          <rect x="4" y="11" width="11" height="2" fill="#00b8ff" />
          <rect x="12" y="8" width="6" height="8" fill="#00d4ff" />
          <rect x="14" y="10" width="5" height="4" fill="#ffffff" />
        </>
      )}
      {spellId === 'fireball' && (
        <>
          <rect x="6" y="7" width="12" height="10" fill="#ff3d00" />
          <rect x="8" y="5" width="8" height="14" fill="#ff6d1f" />
          <rect x="10" y="9" width="6" height="6" fill="#ffd54f" />
          <rect x="12" y="11" width="3" height="3" fill="#ffffff" />
        </>
      )}
      {spellId === 'grapple' && (
        <>
          <rect x="5" y="15" width="4" height="4" fill="#94a3b8" />
          <rect x="8" y="12" width="4" height="4" fill="#cbd5e1" />
          <rect x="11" y="9" width="4" height="4" fill="#cbd5e1" />
          <rect x="14" y="5" width="5" height="5" fill="#38bdf8" />
          <rect x="17" y="4" width="3" height="3" fill="#ffffff" />
        </>
      )}
      {spellId === 'black_hole' && (
        <>
          <rect x="5" y="5" width="14" height="14" fill="#7c3aed" />
          <rect x="7" y="7" width="10" height="10" fill="#070312" />
          <rect x="11" y="11" width="2" height="2" fill="#e9d5ff" />
          <rect x="4" y="11" width="2" height="2" fill="#c084fc" />
          <rect x="18" y="11" width="2" height="2" fill="#c084fc" />
        </>
      )}
      {spellId === 'gale_cannon' && (
        <>
          <rect x="4" y="10" width="6" height="4" fill="#2dd4bf" />
          <rect x="9" y="7" width="6" height="10" fill="#5eead4" />
          <rect x="14" y="5" width="6" height="3" fill="#e6fffa" />
          <rect x="15" y="11" width="5" height="2" fill="#ffffff" />
          <rect x="14" y="16" width="6" height="3" fill="#e6fffa" />
        </>
      )}
      {spellId === 'chain_lightning' && (
        <>
          <rect x="11" y="3" width="4" height="5" fill="#38bdf8" />
          <rect x="8" y="7" width="6" height="5" fill="#7dd3fc" />
          <rect x="11" y="11" width="6" height="5" fill="#ffffff" />
          <rect x="9" y="15" width="4" height="6" fill="#38bdf8" />
        </>
      )}
      {spellId === 'frost_ray' && (
        <>
          <rect x="11" y="4" width="2" height="16" fill="#74d3ff" />
          <rect x="4" y="11" width="16" height="2" fill="#74d3ff" />
          <rect x="7" y="7" width="10" height="10" fill="#c7f0ff" />
          <rect x="10" y="10" width="4" height="4" fill="#ffffff" />
        </>
      )}
      {spellId === 'sawblade' && (
        <>
          <rect x="10" y="3" width="4" height="18" fill="#f59e0b" />
          <rect x="3" y="10" width="18" height="4" fill="#f59e0b" />
          <rect x="7" y="7" width="10" height="10" fill="#fde047" />
          <rect x="10" y="10" width="4" height="4" fill="#090c17" />
        </>
      )}
      {spellId === 'blink_swap' && (
        <>
          <rect x="4" y="7" width="11" height="3" fill="#ec4899" />
          <rect x="13" y="5" width="4" height="7" fill="#fbcfe8" />
          <rect x="9" y="14" width="11" height="3" fill="#c084fc" />
          <rect x="7" y="12" width="4" height="7" fill="#ffffff" />
        </>
      )}
      {spellId === 'meteor_apocalypse' && (
        <>
          <rect x="4" y="4" width="6" height="6" fill="#ff3d00" />
          <rect x="8" y="8" width="8" height="8" fill="#ff9100" />
          <rect x="11" y="11" width="8" height="8" fill="#ffd54f" />
          <rect x="14" y="14" width="4" height="4" fill="#ffffff" />
        </>
      )}
    </svg>
  );
};

export const WizardPreviewSvg: React.FC<{
  palette: PaletteColor;
  hatStyle: HatStyle;
  className?: string;
}> = ({ palette, hatStyle, className = 'w-24 h-24' }) => (
  <svg viewBox="0 0 32 32" className={className} shapeRendering="crispEdges" aria-label="Wizard preview">
    {/* Ground shadow */}
    <rect x="9" y="27" width="14" height="2" fill="rgba(0,0,0,0.55)" />
    {/* Flowing cape */}
    <polygon points="12,15 8,25 14,25 16,15" fill={palette.shadow} />
    <polygon points="13,15 10,24 14,24 16,15" fill={palette.primary} />
    <rect x="9" y="24" width="4" height="1" fill={palette.trim} />
    {/* Legs & boots */}
    <rect x="13" y="23" width="2" height="4" fill="#1e2235" />
    <rect x="17" y="23" width="2" height="4" fill="#2b314d" />
    <rect x="12" y="26" width="3" height="2" fill="#0f111c" />
    <rect x="17" y="26" width="3" height="2" fill="#0f111c" />
    {/* Robe torso */}
    <rect x="12" y="15" width="8" height="9" fill={palette.shadow} />
    <rect x="13" y="15" width="6" height="8" fill={palette.primary} />
    <rect x="17" y="15" width="2" height="6" fill={palette.highlight} />
    <rect x="13" y="19" width="6" height="1" fill={palette.trim} />
    {/* Hood & glowing eyes */}
    <rect x="13" y="10" width="6" height="5" fill="#090b14" />
    <rect x="12" y="11" width="1" height="4" fill={palette.shadow} />
    <rect x="19" y="11" width="1" height="4" fill={palette.shadow} />
    <rect x="14" y="12" width="1" height="2" fill={palette.eye} />
    <rect x="17" y="12" width="1" height="2" fill={palette.eye} />
    {/* Staff */}
    <rect x="21" y="13" width="2" height="11" fill="#6d4c41" />
    <rect x="20" y="10" width="4" height="4" fill="#00b8ff" />
    <rect x="21" y="11" width="2" height="2" fill="#ffffff" />
    {/* Hat Style */}
    {hatStyle === 'pointy' && (
      <>
        <rect x="10" y="10" width="12" height="2" fill={palette.shadow} />
        <rect x="11" y="9" width="10" height="2" fill={palette.primary} />
        <rect x="13" y="6" width="6" height="3" fill={palette.primary} />
        <rect x="14" y="4" width="4" height="2" fill={palette.primary} />
        <rect x="13" y="2" width="3" height="2" fill={palette.highlight} />
        <rect x="13" y="8" width="6" height="1" fill={palette.trim} />
      </>
    )}
    {hatStyle === 'crown' && (
      <>
        <rect x="12" y="7" width="8" height="3" fill="#f5b014" />
        <rect x="12" y="5" width="2" height="2" fill="#ffe066" />
        <rect x="15" y="4" width="2" height="3" fill="#ffe066" />
        <rect x="18" y="5" width="2" height="2" fill="#ffe066" />
        <rect x="15" y="8" width="2" height="1" fill={palette.primary} />
      </>
    )}
    {hatStyle === 'mushroom' && (
      <>
        <rect x="10" y="8" width="12" height="2" fill={palette.shadow} />
        <rect x="10" y="6" width="12" height="3" fill={palette.primary} />
        <rect x="12" y="4" width="8" height="2" fill={palette.primary} />
        <rect x="12" y="6" width="2" height="1" fill="#ffffff" />
        <rect x="17" y="5" width="2" height="1" fill="#ffffff" />
        <rect x="19" y="7" width="1" height="1" fill="#ffffff" />
      </>
    )}
    {hatStyle === 'cyber' && (
      <>
        <rect x="12" y="7" width="8" height="4" fill={palette.shadow} />
        <rect x="13" y="6" width="6" height="4" fill={palette.primary} />
        <rect x="13" y="9" width="6" height="1" fill={palette.trim} />
        <rect x="9" y="8" width="3" height="1" fill={palette.trim} />
      </>
    )}
  </svg>
);

export const HeartPipIcon: React.FC<{ state: 'full' | 'half' | 'empty'; color: string }> = ({
  state,
  color,
}) => (
  <svg viewBox="0 0 12 12" className="w-3.5 h-3.5 shrink-0" shapeRendering="crispEdges" aria-hidden="true">
    <path
      d="M2 2h3v1h2V2h3v1h1v4h-1v1H9v1H8v1H7v1H5v-1H4V9H3V8H2V7H1V3h1V2z"
      fill="#070912"
    />
    {state === 'full' && (
      <>
        <path d="M2 3h3v1h2V3h3v3H9v1H8v1H7v1H5V8H4V7H3V6H2V3z" fill={color} />
        <rect x="3" y="4" width="1" height="1" fill="#ffffff" />
      </>
    )}
    {state === 'half' && (
      <>
        <path d="M2 3h3v1h1v5H5V8H4V7H3V6H2V3z" fill={color} />
        <path d="M6 4h1V3h3v3H9v1H8v1H7v1H6V4z" fill="#232a42" />
      </>
    )}
    {state === 'empty' && (
      <path d="M2 3h3v1h2V3h3v3H9v1H8v1H7v1H5V8H4V7H3V6H2V3z" fill="#1e2438" />
    )}
  </svg>
);
