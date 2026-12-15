import React from 'react';
import { formatMoney } from '../game/rng';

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
    <div className="fixed inset-0 z-30 pointer-events-none flex flex-col justify-between p-5 sm:p-10">
      <div className="ui-anim-fade-up pointer-events-auto max-w-md bg-[#fbf8f1] border border-[#d6ccbc] rounded-2xl p-6 sm:p-7 shadow-2xl">
        <div className="mb-4">
          <svg
            viewBox="0 0 280 78"
            className="w-full max-w-[260px] h-auto"
            role="img"
            aria-label="Retail Tycoon storefront emblem"
          >
            <g>
              <path d="M12 10 L268 10 L274 28 L6 28 Z" fill="#1b6b59" />
              <path d="M44 10 L76 10 L74 28 L42 28 Z" fill="#f7f2e7" />
              <path d="M108 10 L140 10 L140 28 L108 28 Z" fill="#f7f2e7" />
              <path d="M172 10 L204 10 L206 28 L174 28 Z" fill="#f7f2e7" />
              <path d="M236 10 L268 10 L274 28 L240 28 Z" fill="#f7f2e7" />
              <rect x="6" y="28" width="268" height="4" fill="#134b3e" />
            </g>
            <rect x="12" y="38" width="256" height="36" rx="4" fill="#183a34" stroke="#d4a853" strokeWidth="2.5" />
            <text
              x="140"
              y="62"
              textAnchor="middle"
              fill="#fbf7ee"
              fontFamily="Fraunces, Georgia, serif"
              fontWeight="700"
              fontSize="22"
              letterSpacing="1.6"
            >
              RETAIL TYCOON
            </text>
          </svg>
        </div>

        <p className="text-sm sm:text-[15px] leading-relaxed text-[#394657] mb-5">
          Design rooms and floor plans in 2.5D, manage 179 products across four wholesale suppliers, stock displays by hand, and direct your staff to grow a flagship market.
        </p>

        {hasSavedStore && savedDay !== undefined && savedCashCents !== undefined && (
          <div className="mb-4 text-xs text-[#556373] font-mono-num">
            Saved Offline · Day {savedDay} · {formatMoney(savedCashCents)}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            data-start="true"
            onClick={() => onStart(false)}
            className="ui-btn focus-ring-light min-h-[46px] px-6 py-2.5 rounded-xl bg-[#183a34] hover:bg-[#132f2a] text-[#fbf8f1] font-semibold text-sm sm:text-base cursor-pointer whitespace-nowrap shrink-0 shadow-sm"
          >
            {hasSavedStore ? 'Continue Store' : 'Open Store'}
          </button>

          {hasSavedStore && (
            <button
              type="button"
              onClick={() => onStart(true)}
              className="ui-btn min-h-[46px] px-4 py-2.5 rounded-xl bg-[#ede6d8] hover:bg-[#e2d8c5] text-[#1c2430] font-medium text-sm cursor-pointer whitespace-nowrap shrink-0"
            >
              New Store
            </button>
          )}
        </div>
      </div>

      <div className="text-center pb-safe">
        <p className="ui-anim-fade-up inline-block px-3.5 py-1.5 rounded-xl bg-[#fbf8f1] border border-[#d6ccbc] shadow-sm text-xs font-medium text-[#2c3846] tracking-tight">
          WASD or Joystick to Walk · Drag to Look · E or Tap to Restock & Ring Up · 1/2/3 Modes
        </p>
      </div>
    </div>
  );
};
