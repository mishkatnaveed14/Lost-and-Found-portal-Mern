import React from 'react';
import { Award, CheckCircle2, Clock, SlidersHorizontal } from 'lucide-react';

export const StatGaugeCard = ({
  resolvedCount,
  totalCount,
  subtitleLabel,
  avgResolutionHours = null,
  slaComplianceRate = null,
  slaTargetHours = 48,
  onAdjust,
}) => {
  const safeTotal = Math.max(totalCount, 1);
  const ratio = Math.min(1, Math.max(0, resolvedCount / safeTotal));
  const percentage = Math.round(ratio * 100);
  const arcLength = 157; // semi-circle radius 50 -> pi * 50
  const dashOffset = arcLength * (1 - ratio);

  return (
    <div className="bg-white rounded-xl border border-[#E8E8E8] p-5 flex flex-col justify-between h-full">
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#F4F5F7]">
        <div>
          <span className="text-2xl font-extrabold text-[#191919] tabular-nums">{percentage}%</span>
          <span className="ml-2 text-xs font-medium text-[#878787]">Resolution Rate</span>
        </div>
        {onAdjust && (
          <button
            type="button"
            onClick={onAdjust}
            aria-label="Manage tickets"
            className="w-8 h-8 rounded-lg bg-[#F4F5F7] hover:bg-[#E8E8E8] flex items-center justify-center text-[#525256] transition-colors cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <div className="grid grid-cols-12 items-center gap-3 pt-4">
        <div className="col-span-6 space-y-3">
          <div className="flex items-start gap-2.5">
            <Award className="w-4 h-4 text-[#299D91] mt-0.5 shrink-0" />
            <div>
              <p className="text-xs text-[#878787]">Resolved Cases</p>
              <p className="text-sm font-bold text-[#191919] tabular-nums">{resolvedCount} items</p>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-[#525256] mt-0.5 shrink-0" />
            <div>
              <p className="text-xs text-[#878787]">{subtitleLabel}</p>
              <p className="text-sm font-bold text-[#191919] tabular-nums">{totalCount} total</p>
            </div>
          </div>
        </div>

        <div className="col-span-6 flex flex-col items-center">
          <svg viewBox="0 0 120 72" className="w-full max-w-[140px]">
            <path
              d="M 10 62 A 50 50 0 0 1 110 62"
              fill="none"
              stroke="#E8E8E8"
              strokeWidth="10"
              strokeLinecap="round"
            />
            <path
                d="M 10 62 A 50 50 0 0 1 110 62"
              fill="none"
              stroke="#299D91"
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={arcLength}
              strokeDashoffset={dashOffset}
              className="transition-all duration-500"
            />
            <text
              x="60"
              y="56"
              textAnchor="middle"
              className="fill-[#191919] text-[15px] font-bold tabular-nums"
            >
              {resolvedCount}/{totalCount}
            </text>
          </svg>
          <span className="text-[11px] font-medium text-[#878787] mt-1">Target vs Resolved</span>
        </div>
      </div>

      <div className="mt-3 pt-2.5 border-t border-[#F4F5F7] flex items-center justify-between gap-2 text-[11px]">
        <span className="inline-flex items-center gap-1.5 text-[#525256] font-medium">
          <Clock className="w-3.5 h-3.5 text-[#299D91]" />
          <span>
            Avg SLA:{' '}
            <strong className="text-[#191919] tabular-nums">
              {avgResolutionHours !== null ? `${avgResolutionHours}h` : '—'}
            </strong>
          </span>
        </span>
        <span className="font-semibold text-[#299D91] tabular-nums">
          {slaComplianceRate !== null ? `${slaComplianceRate}% within ${slaTargetHours}h` : `${slaTargetHours}h target`}
        </span>
      </div>
    </div>
  );
};
