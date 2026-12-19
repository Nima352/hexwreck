import React from 'react';
import { SPELL_DEFS, SpellId } from '../game/types';
import { SpellPixelIcon } from './PixelIcons';

interface ControlsGuideModalProps {
  onClose: () => void;
}

const ALL_SPELLS: SpellId[] = [
  'arcane_bolt',
  'fireball',
  'grapple',
  'black_hole',
  'gale_cannon',
  'chain_lightning',
  'frost_ray',
  'sawblade',
  'blink_swap',
  'meteor_apocalypse',
];

export const ControlsGuideModal: React.FC<ControlsGuideModalProps> = ({ onClose }) => {
  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(7, 9, 18, 0.86)' }}
    >
      <div className="pixel-panel w-full max-w-4xl max-h-[90vh] overflow-y-auto p-6">
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#2b3454]">
          <div>
            <h2 className="font-pixel text-xl text-[#ffffff]">GRIMOIRE & CONTROLS</h2>
            <p className="text-xs text-[#94a3b8] mt-1">
              Dash into incoming spells during the first 115ms to trigger a golden PARRY reflection!
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="pixel-btn font-pixel text-xs px-4 py-2 bg-[#ff6d1f] text-[#090b14] font-bold cursor-pointer whitespace-nowrap shrink-0"
          >
            CLOSE
          </button>
        </div>

        {/* Controls Summary */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
          <div className="p-3.5 bg-[#0b0f1e] border border-[#2a3559]">
            <h3 className="font-pixel text-xs text-[#00d4ff] mb-2">SOLO / PLAYER 1 CONTROLS</h3>
            <div className="space-y-1 text-xs text-[#cbd5e1] font-mono-num">
              <div><span className="text-[#ffd54f]">A / D</span> — Move (coyote jump & crater climbing)</div>
              <div><span className="text-[#ffd54f]">W / Space</span> — Jump (release early for short hop)</div>
              <div><span className="text-[#ffd54f]">Mouse + Left Click</span> — 360° Aim & Cast Spell</div>
              <div><span className="text-[#ffd54f]">Shift / Right Click</span> — 8-Way Dash & Parry</div>
              <div><span className="text-[#ffd54f]">Q / Scroll</span> — Switch Starter / Pickup Spell</div>
              <div><span className="text-[#ffd54f]">1 / 2 / 3 / 4</span> — Emotes (Coffee, Skull, ?, Laugh)</div>
            </div>
          </div>

          <div className="p-3.5 bg-[#0b0f1e] border border-[#2a3559]">
            <h3 className="font-pixel text-xs text-[#ff7961] mb-2">2P SHARED KEYBOARD DUEL</h3>
            <div className="space-y-1 text-xs text-[#cbd5e1] font-mono-num">
              <div><span className="text-[#ffd54f]">P1</span>: WASD Move/Aim · F Cast · G Switch · Left Shift Dash</div>
              <div><span className="text-[#ffd54f]">P2</span>: Arrows Move/Aim · K Cast · L Switch · Right Shift Dash</div>
              <div className="pt-1 text-[#94a3b8]">
                Catch parachuting Arcane Crates to load devastating limited-charge spells into Slot 2.
              </div>
            </div>
          </div>
        </div>

        {/* All 10 Physics Spells */}
        <h3 className="font-pixel text-xs text-[#ffd54f] mt-5 mb-2.5">THE 10 CHAOTIC PHYSICS SPELLS</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {ALL_SPELLS.map((id) => {
            const def = SPELL_DEFS[id];
            return (
              <div
                key={id}
                className="p-3 bg-[#0b0f1e] border border-[#263052] flex items-start gap-3"
              >
                <SpellPixelIcon spellId={id} className="w-8 h-8 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-pixel text-xs" style={{ color: def.color }}>
                      {def.name}
                    </span>
                    <span className="text-[11px] font-mono-num text-[#94a3b8]">
                      {def.charges < 0
                        ? 'Infinite'
                        : `${def.charges} ${def.charges === 1 ? 'charge' : 'charges'}`}{' '}
                      · {def.role}
                    </span>
                  </div>
                  <p className="text-xs text-[#cbd5e1] mt-1 leading-relaxed">{def.description}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
