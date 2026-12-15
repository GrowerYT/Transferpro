import React from 'react';
import { AlertTriangle, LifeBuoy } from 'lucide-react';
import { RECOVERY_GRANT_AMOUNT_CENTS } from '../game/catalog';
import { canClaimRecoveryGrant } from '../game/simulation';
import { formatMoney } from '../game/rng';
import type { DailyReport, StoreState } from '../game/types';

interface PauseModalProps {
  state: StoreState;
  onResume: () => void;
  onSaveNow: () => void;
  onReturnTitle: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  state,
  onResume,
  onSaveNow,
  onReturnTitle,
}) => {
  return (
    <div
      className="ui-anim-backdrop fixed inset-0 z-50 bg-[#18222d]/55 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Game paused"
      onClick={onResume}
    >
      <div
        className="ui-anim-scale w-full max-w-sm bg-[#fbf8f1] border border-[#d6ccbc] rounded-2xl p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="font-display text-2xl font-bold text-[#1c2430] mb-1">Store Paused</h2>
        <p className="text-xs text-[#556373] mb-5">
          Day {state.day} · {state.storeName}
        </p>

        <div className="grid grid-cols-3 gap-2 mb-5">
          <div className="p-2.5 rounded-xl bg-[#f3ede1] text-center">
            <div className="text-[10px] text-[#627080] uppercase font-semibold">Cash</div>
            <div className="font-mono-num text-sm font-bold text-[#134b3e]">
              {formatMoney(state.cashCents)}
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-[#f3ede1] text-center">
            <div className="text-[10px] text-[#627080] uppercase font-semibold">Served</div>
            <div className="font-mono-num text-sm font-bold text-[#1c2430]">
              {state.totalCustomersServed}
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-[#f3ede1] text-center">
            <div className="text-[10px] text-[#627080] uppercase font-semibold">Rating</div>
            <div className="font-mono-num text-sm font-bold text-[#b45309]">
              {state.storeRating.toFixed(1)}
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="ui-btn focus-ring-light w-full min-h-[46px] rounded-xl bg-[#183a34] hover:bg-[#132f2a] text-[#fbf8f1] font-semibold text-sm cursor-pointer"
          >
            Resume Store
          </button>
          <button
            type="button"
            onClick={onSaveNow}
            className="ui-btn w-full min-h-[44px] rounded-xl bg-[#ede6d8] hover:bg-[#e1d8c6] text-[#1c2430] font-semibold text-sm cursor-pointer"
          >
            Save Offline
          </button>
          <button
            type="button"
            onClick={onReturnTitle}
            className="ui-btn w-full min-h-[44px] rounded-xl bg-transparent hover:bg-[#ede6d8] text-[#556373] font-medium text-sm cursor-pointer"
          >
            Return to Title
          </button>
        </div>
      </div>
    </div>
  );
};

interface DayReportModalProps {
  state: StoreState;
  report: DailyReport;
  onStartNextDay: () => void;
  onClaimGrant: () => void;
}

export const DayReportModal: React.FC<DayReportModalProps> = ({
  state,
  report,
  onStartNextDay,
  onClaimGrant,
}) => {
  const grantEligible = canClaimRecoveryGrant(state);

  return (
    <div
      className="ui-anim-backdrop fixed inset-0 z-50 bg-[#18222d]/55 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Day ${report.day} summary`}
    >
      <div className="ui-anim-scale w-full max-w-md bg-[#fbf8f1] border border-[#d6ccbc] rounded-2xl p-6 shadow-2xl max-h-[90vh] overflow-y-auto drawer-scroll">
        <h2 className="font-display text-2xl font-bold text-[#1c2430]">
          Day {report.day} Closing Ledger
        </h2>
        <p className="text-xs text-[#556373] mt-0.5 mb-4">
          {report.customersServed} shoppers served · {report.itemsSold} items sold
          {report.customersAbandoned > 0 ? ` · ${report.customersAbandoned} left` : ''}
        </p>

        <div className="space-y-2 text-sm border-y border-[#e4dccb] py-3 mb-4 font-mono-num">
          <div className="flex justify-between">
            <span className="font-sans text-[#475569]">Gross Sales</span>
            <span className="font-semibold text-[#134b3e]">+{formatMoney(report.revenueCents)}</span>
          </div>
          <div className="flex justify-between">
            <span className="font-sans text-[#475569]">Cost of Goods Sold</span>
            <span className="text-[#475569]">-{formatMoney(report.cogsCents)}</span>
          </div>
          <div className="flex justify-between">
            <span className="font-sans text-[#475569]">Gross Profit</span>
            <span className="font-semibold text-[#183a34]">{formatMoney(report.grossProfitCents)}</span>
          </div>
          <div className="flex justify-between">
            <span className="font-sans text-[#475569]">Wholesale Orders</span>
            <span className="text-[#475569]">-{formatMoney(report.wholesaleSpentCents)}</span>
          </div>
          <div className="flex justify-between">
            <span className="font-sans text-[#475569]">Staff Wages</span>
            <span className="text-[#475569]">-{formatMoney(report.wagesPaidCents)}</span>
          </div>
          <div className="flex justify-between">
            <span className="font-sans text-[#475569]">Store Rent</span>
            <span className="text-[#475569]">-{formatMoney(report.rentPaidCents)}</span>
          </div>
          {report.recoveryGrantCents > 0 && (
            <div className="flex justify-between">
              <span className="font-sans text-[#92400e]">Recovery Grant</span>
              <span className="font-semibold text-[#b45309]">
                +{formatMoney(report.recoveryGrantCents)}
              </span>
            </div>
          )}
          <div className="flex justify-between pt-2 border-t border-[#e4dccb] font-bold text-base">
            <span className="font-sans text-[#1c2430]">Net Cash Flow</span>
            <span className={report.netProfitCents >= 0 ? 'text-[#134b3e]' : 'text-[#b91c1c]'}>
              {report.netProfitCents >= 0 ? '+' : ''}
              {formatMoney(report.netProfitCents)}
            </span>
          </div>
        </div>

        {grantEligible && (
          <div className="mb-4 p-3 rounded-xl bg-[#fef3c7] border border-[#f59e0b]/40">
            <div className="text-xs font-bold text-[#92400e] mb-1">
              Cash Low — Small Business Recovery Ready
            </div>
            <p className="text-xs text-[#78350f] mb-2">
              Financial shortfalls never end your store. Claim a local recovery grant to restock and continue.
            </p>
            <button
              type="button"
              onClick={onClaimGrant}
              className="w-full min-h-[42px] rounded-lg bg-[#b45309] hover:bg-[#92400e] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <LifeBuoy className="w-4 h-4" />
              Claim Recovery Grant (+{formatMoney(RECOVERY_GRANT_AMOUNT_CENTS)})
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={onStartNextDay}
          className="ui-btn focus-ring-light w-full min-h-[46px] rounded-xl bg-[#183a34] hover:bg-[#132f2a] text-[#fbf8f1] font-semibold text-sm cursor-pointer"
        >
          Open Day {report.day + 1}
        </button>
      </div>
    </div>
  );
};

interface CorruptSaveModalProps {
  message: string;
  hasV1Backup: boolean;
  onStartFresh: () => void;
  onRetryV1Migration: () => void;
}

export const CorruptSaveModal: React.FC<CorruptSaveModalProps> = ({
  message,
  hasV1Backup,
  onStartFresh,
  onRetryV1Migration,
}) => {
  return (
    <div
      className="ui-anim-backdrop fixed inset-0 z-50 bg-[#18222d]/65 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Save recovery required"
    >
      <div className="ui-anim-scale w-full max-w-md bg-[#fbf8f1] border border-[#d6ccbc] rounded-2xl p-6 shadow-2xl space-y-4">
        <div className="flex items-start gap-3">
          <AlertTriangle className="w-6 h-6 text-[#b45309] shrink-0 mt-0.5" />
          <div>
            <h2 className="font-display text-xl font-bold text-[#1c2430]">
              Saved Store Recovery
            </h2>
            <p className="text-xs text-[#556373] mt-1">{message}</p>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          {hasV1Backup && (
            <button
              type="button"
              onClick={onRetryV1Migration}
              className="ui-btn focus-ring-light w-full min-h-[44px] rounded-xl bg-[#183a34] hover:bg-[#132f2a] text-[#fbf8f1] font-semibold text-sm cursor-pointer"
            >
              Retry Legacy v1 Migration
            </button>
          )}
          <button
            type="button"
            onClick={onStartFresh}
            className="ui-btn w-full min-h-[44px] rounded-xl bg-[#ede6d8] hover:bg-[#e1d8c6] text-[#1c2430] font-semibold text-sm cursor-pointer"
          >
            Start Fresh Store
          </button>
        </div>
      </div>
    </div>
  );
};
