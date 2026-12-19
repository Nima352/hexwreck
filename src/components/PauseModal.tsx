import React from 'react';
import type { AudioSettings } from '../game/types';

interface PauseModalProps {
  audio: AudioSettings;
  onResume: () => void;
  onRestartRound: () => void;
  onOpenGuide: () => void;
  onToggleMute: () => void;
  onToggleMusic: () => void;
  onToggleCrt: () => void;
  onQuitToTitle: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  audio,
  onResume,
  onRestartRound,
  onOpenGuide,
  onToggleMute,
  onToggleMusic,
  onToggleCrt,
  onQuitToTitle,
}) => {
  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(7, 9, 18, 0.82)' }}
    >
      <div className="pixel-panel w-full max-w-sm p-6 flex flex-col gap-4">
        <div className="text-center pb-3 border-b border-[#2b3454]">
          <h2 className="font-pixel text-2xl text-[#ffffff] tracking-wider">PAUSED</h2>
          <p className="text-xs text-[#94a3b8] mt-1">Press Esc or P to resume battle</p>
        </div>

        {/* Settings toggles */}
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={onToggleMute}
            className={`py-2 px-2 text-xs font-mono-num font-bold border cursor-pointer ${
              audio.muted
                ? 'bg-[#2c151b] border-[#7f1d1d] text-[#fca5a5]'
                : 'bg-[#17213b] border-[#3d4d7d] text-[#e2e8f0]'
            }`}
          >
            {audio.muted ? 'SFX OFF' : 'SFX ON'}
          </button>
          <button
            type="button"
            onClick={onToggleMusic}
            className={`py-2 px-2 text-xs font-mono-num font-bold border cursor-pointer ${
              audio.musicEnabled
                ? 'bg-[#1e2c52] border-[#ffd54f] text-[#ffd54f]'
                : 'bg-[#111629] border-[#2e3859] text-[#94a3b8]'
            }`}
          >
            {audio.musicEnabled ? 'BGM ON' : 'BGM OFF'}
          </button>
          <button
            type="button"
            onClick={onToggleCrt}
            className={`py-2 px-2 text-xs font-mono-num font-bold border cursor-pointer ${
              audio.crtEnabled
                ? 'bg-[#1e2c52] border-[#00d4ff] text-[#00d4ff]'
                : 'bg-[#111629] border-[#2e3859] text-[#94a3b8]'
            }`}
          >
            {audio.crtEnabled ? 'CRT ON' : 'CRT OFF'}
          </button>
        </div>

        <div className="flex flex-col gap-2.5 mt-1">
          <button
            type="button"
            onClick={onResume}
            className="pixel-btn font-pixel text-sm py-3 bg-[#ff6d1f] hover:bg-[#ff8542] text-[#090b14] font-bold cursor-pointer"
          >
            RESUME
          </button>
          <button
            type="button"
            onClick={onRestartRound}
            className="pixel-btn font-pixel text-xs py-2.5 bg-[#1e2847] hover:bg-[#2a3863] text-[#ffffff] cursor-pointer"
          >
            RESTART ROUND
          </button>
          <button
            type="button"
            onClick={onOpenGuide}
            className="pixel-btn font-pixel text-xs py-2.5 bg-[#1e2847] hover:bg-[#2a3863] text-[#7dd3fc] cursor-pointer"
          >
            SPELLS & CONTROLS
          </button>
          <button
            type="button"
            onClick={onQuitToTitle}
            className="pixel-btn font-pixel text-xs py-2.5 bg-[#141a2e] hover:bg-[#222b47] text-[#cbd5e1] cursor-pointer"
          >
            QUIT TO TITLE
          </button>
        </div>
      </div>
    </div>
  );
};
