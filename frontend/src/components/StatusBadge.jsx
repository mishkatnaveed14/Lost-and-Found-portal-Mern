import React from 'react';
import { CheckCircle2, Clock, Sparkles, AlertCircle, XCircle } from 'lucide-react';

export const StatusBadge = ({ status }) => {
  const normalized = status.toLowerCase();

  if (['resolved', 'found', 'returned', 'approved', 'completed'].includes(normalized)) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1E7E74] bg-[#299D91]/10 px-2.5 py-1 rounded-md whitespace-nowrap shrink-0">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>{status}</span>
      </span>
    );
  }

  if (['matched'].includes(normalized)) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0057A8] bg-[#0057A8]/10 px-2.5 py-1 rounded-md whitespace-nowrap shrink-0">
        <Sparkles className="w-3.5 h-3.5 shrink-0" />
        <span>{status}</span>
      </span>
    );
  }

  if (['in progress'].includes(normalized)) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B45309] bg-[#F59E0B]/12 px-2.5 py-1 rounded-md whitespace-nowrap shrink-0">
        <Clock className="w-3.5 h-3.5 shrink-0" />
        <span>{status}</span>
      </span>
    );
  }

  if (['declined'].includes(normalized)) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#DC2626] bg-[#DC2626]/10 px-2.5 py-1 rounded-md whitespace-nowrap shrink-0">
        <XCircle className="w-3.5 h-3.5 shrink-0" />
        <span>{status}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#525256] bg-[#F4F5F7] border border-[#E8E8E8] px-2.5 py-1 rounded-md whitespace-nowrap shrink-0">
      <AlertCircle className="w-3.5 h-3.5 shrink-0 text-[#878787]" />
      <span>{status}</span>
    </span>
  );
};
