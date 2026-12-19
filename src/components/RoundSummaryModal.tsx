import React from 'react';
import {
  MATCH_WIN_TARGET,
  RoundSummaryData,
  WIZARD_PALETTES,
} from '../game/types';

interface RoundSummaryModalProps {
  summary: RoundSummaryData;
  onNextRound: (rotateMap: boolean) => void;
  onPlayAgain: () => void;
  onQuitToTitle: () => void;
}

export const RoundSummaryModal: React.FC<RoundSummaryModalProps> = ({
  summary,
  onNextRound,
  onPlayAgain,
  onQuitToTitle,
}) => {
  const getPaletteColor = (id: string) =>
    WIZARD_PALETTES.find((p) => p.id === id)?.primary || '#00d4ff';

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(7, 9, 18, 0.84)' }}
    >
      <div className="pixel-panel w-full max-w-3xl max-h-[92vh] overflow-y-auto p-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#2b3454]">
          <div>
            <div className="text-xs font-mono-num text-[#ffd54f] uppercase tracking-wider">
              {summary.isMatchOver
                ? 'Match Crown Claimed'
                : `Round ${summary.roundNumber} Complete`}
            </div>
            <h2 className="font-pixel text-2xl sm:text-3xl text-[#ffffff] mt-1">
              {summary.isMatchOver
                ? `${summary.matchWinnerName} TAKES THE CROWN!`
                : `${summary.winnerName} WINS ROUND ${summary.roundNumber}`}
            </h2>
          </div>

          <div className="text-right font-mono-num text-xs text-[#94a3b8]">
            First to {MATCH_WIN_TARGET} round wins
          </div>
        </div>

        {/* Comedy Awards Grid */}
        {summary.awards.length > 0 && (
          <div className="mt-5">
            <h3 className="text-xs font-mono-num uppercase text-[#94a3b8] mb-2.5">
              Round Comedy Awards
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {summary.awards.map((award) => (
                <div
                  key={award.title}
                  className="p-3 bg-[#0b0f1e] border border-[#2f3b61] flex items-start justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="font-pixel text-xs text-[#ffd54f]">{award.title}</div>
                    <div className="text-[11px] text-[#94a3b8] mt-0.5">{award.subtitle}</div>
                    <div className="mt-2 flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 shrink-0 border border-[#090b14]"
                        style={{ backgroundColor: getPaletteColor(award.paletteId) }}
                      />
                      <span className="text-xs font-bold text-[#f8fafc] truncate">
                        {award.winnerName}
                      </span>
                    </div>
                  </div>
                  <div className="font-mono-num text-[11px] text-[#7dd3fc] text-right shrink-0">
                    {award.statText}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Session Leaderboard Table */}
        <div className="mt-5">
          <h3 className="text-xs font-mono-num uppercase text-[#94a3b8] mb-2">
            Session Standings
          </h3>
          <div className="overflow-x-auto border border-[#2b3454] bg-[#0b0f1e]">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#252e4d] text-[11px] font-mono-num text-[#94a3b8] uppercase">
                  <th className="py-2 px-3">Wizard</th>
                  <th className="py-2 px-3">Wins</th>
                  <th className="py-2 px-3 text-right">Kills</th>
                  <th className="py-2 px-3 text-right">Damage</th>
                  <th className="py-2 px-3 text-right">Parries</th>
                </tr>
              </thead>
              <tbody>
                {summary.standings.map((row, idx) => (
                  <tr
                    key={row.id}
                    className={`border-b border-[#1c233d] last:border-b-0 ${
                      idx === 0 ? 'bg-[#18213d]/70' : ''
                    }`}
                  >
                    <td className="py-2 px-3 font-semibold text-[#f8fafc]">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 shrink-0 border border-[#090b14]"
                          style={{ backgroundColor: getPaletteColor(row.paletteId) }}
                        />
                        <span>{row.name}</span>
                      </div>
                    </td>
                    <td className="py-2 px-3">
                      <div className="flex items-center gap-1">
                        {Array.from({ length: MATCH_WIN_TARGET }).map((_, p) => (
                          <span
                            key={p}
                            className={`w-2.5 h-2.5 border border-[#090b14] ${
                              p < row.roundWins ? 'bg-[#ffd54f]' : 'bg-[#1f263e]'
                            }`}
                          />
                        ))}
                      </div>
                    </td>
                    <td className="py-2 px-3 text-right font-mono-num text-[#e2e8f0]">
                      {row.kills}
                    </td>
                    <td className="py-2 px-3 text-right font-mono-num text-[#94a3b8]">
                      {Math.round(row.damageDealt)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono-num text-[#7dd3fc]">
                      {row.parries}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onQuitToTitle}
            className="pixel-btn font-pixel text-xs px-4 py-2.5 bg-[#1b2238] hover:bg-[#26304f] text-[#cbd5e1] cursor-pointer whitespace-nowrap shrink-0"
          >
            TITLE MENU
          </button>

          <div className="flex flex-wrap items-center gap-3">
            {summary.isMatchOver ? (
              <button
                type="button"
                data-start="true"
                onClick={onPlayAgain}
                className="pixel-btn font-pixel text-xs sm:text-sm px-6 py-2.5 bg-[#ff6d1f] hover:bg-[#ff8542] text-[#090b14] font-bold cursor-pointer whitespace-nowrap shrink-0"
              >
                PLAY NEW MATCH
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onNextRound(true)}
                  className="pixel-btn font-pixel text-xs px-4 py-2.5 bg-[#223057] hover:bg-[#2d4073] text-[#ffffff] cursor-pointer whitespace-nowrap shrink-0"
                >
                  NEXT ARENA
                </button>
                <button
                  type="button"
                  data-start="true"
                  onClick={() => onNextRound(false)}
                  className="pixel-btn font-pixel text-xs sm:text-sm px-6 py-2.5 bg-[#ff6d1f] hover:bg-[#ff8542] text-[#090b14] font-bold cursor-pointer whitespace-nowrap shrink-0"
                >
                  NEXT ROUND
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
