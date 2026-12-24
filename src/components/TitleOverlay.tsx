import React from 'react';
import { formatMoney } from '../game/rng';
import { MarketEmblem } from './EditorialIcons';

interface TitleOverlayProps {
  hasSavedStore: boolean;
  savedDay?: number;
  savedCashCents?: number;
  onStart: (fresh: boolean) => void;
}

export const TitleOverlay: React.FC<TitleOverlayProps> = ({
  hasSavedStore,
  savedDay,
  savedCashCents,
  onStart,
}) => {
  return (
    <div className="fixed inset-0 z-30 pointer-events-none flex items-end sm:items-center p-6 sm:p-14">
      {/* Subtle warm editorial scrim exclusively on the reading edge — zero boxed card */}
      <div
        className="pointer-events-none fixed inset-y-0 left-0 w-full sm:w-[54%] max-w-2xl"
        style={{
          background:
            'linear-gradient(90deg, rgba(246, 242, 234, 0.90) 0%, rgba(246, 242, 234, 0.62) 56%, rgba(246, 242, 234, 0) 100%)',
        }}
        aria-hidden="true"
      />

      <div className="ui-anim-fade-up relative z-10 pointer-events-auto max-w-md pb-safe">
        <div className="flex items-center gap-3 mb-3.5">
          <MarketEmblem className="w-10 h-10 shrink-0 shadow-sm" />
          <span className="font-mono-num text-[11px] font-semibold uppercase tracking-[0.18em] text-[#183C34]">
            Architectural Market Sim
          </span>
        </div>

        <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-[#182026] leading-[1.04] mb-3">
          Retail Tycoon
        </h1>

        <p className="text-sm sm:text-[15px] leading-relaxed text-[#44525E] mb-5 max-w-sm">
          Draft multi-floor layouts, stock 179 goods across four suppliers, and cultivate a sunlit neighborhood market at your own pace.
        </p>

        {hasSavedStore && savedDay !== undefined && savedCashCents !== undefined && (
          <div className="mb-4 px-3 py-1.5 rounded-lg bg-[#EFECE4] border border-[#DDD7CB] text-xs text-[#44525E] font-mono-num inline-flex items-center">
            Local Save · Day {savedDay} · {formatMoney(savedCashCents)}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            data-start="true"
            onClick={() => onStart(false)}
            className="ui-btn focus-ring-light min-h-[48px] px-7 rounded-lg bg-[#183C34] hover:bg-[#122E28] text-[#FDFBF6] font-semibold text-sm sm:text-base cursor-pointer whitespace-nowrap shrink-0 shadow-md"
          >
            {hasSavedStore ? 'Continue Store' : 'Open Store'}
          </button>

          {hasSavedStore && (
            <button
              type="button"
              onClick={() => onStart(true)}
              className="ui-btn min-h-[48px] px-4 rounded-lg bg-[#FDFBF6]/90 hover:bg-[#ECE5D7] border border-[rgba(24,32,38,0.14)] text-[#182026] font-medium text-sm cursor-pointer whitespace-nowrap shrink-0"
            >
              New Store
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
