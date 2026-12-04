import React from 'react';
import { CheckCircle2, Clock, FilePlus2, MessageSquareText } from 'lucide-react';
import { formatDateTime } from '../utils/formatters';

function resolveTimelineMeta(entry) {
  if (entry.action === 'CREATED') {
    return {
      label: 'Ticket Submitted',
      Icon: FilePlus2,
      dotClass: 'bg-[#F4F5F7] text-[#525256] border-[#D0D5DD]',
    };
  }
  if (entry.action === 'NOTE_ADDED') {
    return {
      label: 'Coordinator Note',
      Icon: MessageSquareText,
      dotClass: 'bg-[#0057A8]/10 text-[#0057A8] border-[#0057A8]/30',
    };
  }
  if (entry.status === 'Resolved') {
    return {
      label: 'Marked Resolved',
      Icon: CheckCircle2,
      dotClass: 'bg-[#299D91]/15 text-[#1E7E74] border-[#299D91]/40',
    };
  }
  if (entry.status === 'In Progress') {
    return {
      label: 'Moved to In Progress',
      Icon: Clock,
      dotClass: 'bg-[#F59E0B]/15 text-[#B45309] border-[#F59E0B]/40',
    };
  }
  return {
    label: `Updated to ${entry.status || 'Submitted'}`,
    Icon: Clock,
    dotClass: 'bg-[#F4F5F7] text-[#525256] border-[#D0D5DD]',
  };
}

export const ComplaintTimeline = ({ complaint }) => {
  if (!complaint) return null;

  const rawEntries =
    Array.isArray(complaint.timeline) && complaint.timeline.length > 0
      ? complaint.timeline
      : [
          {
            _id: 'fallback-created',
            action: 'CREATED',
            status: 'Submitted',
            note: `Ticket submitted (${complaint.priority || 'Medium'} priority) in ${complaint.location || 'Campus'}.`,
            actorName: complaint.submittedBy?.name || 'Member',
            actorRole: complaint.submittedBy?.role || 'student',
            createdAt: complaint.createdAt,
          },
          ...(complaint.status && complaint.status !== 'Submitted'
            ? [
                {
                  _id: 'fallback-current',
                  action: 'STATUS_UPDATED',
                  status: complaint.status,
                  note: complaint.adminNotes || `Status updated to ${complaint.status}.`,
                  actorName: complaint.assignedTo?.name || 'Coordinator',
                  actorRole: 'admin',
                  createdAt: complaint.resolvedAt || complaint.updatedAt || complaint.createdAt,
                },
              ]
            : []),
        ];

  const entries = [...rawEntries].sort(
    (a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime()
  );

  return (
    <div className="pt-3 border-t border-[#E8E8E8]">
      <div className="flex items-center justify-between mb-3">
        <p className="text-xs font-bold text-[#191919]">Activity Timeline</p>
        <span className="text-[11px] font-medium text-[#878787] tabular-nums">
          {entries.length} {entries.length === 1 ? 'event' : 'events'}
        </span>
      </div>

      <ol className="relative space-y-3.5 pl-1">
        {entries.map((entry, idx) => {
          const { label, Icon, dotClass } = resolveTimelineMeta(entry);
          const isLast = idx === entries.length - 1;
          const roleLabel = entry.actorRole === 'admin' ? 'Coordinator' : entry.actorRole || 'member';

          return (
            <li key={entry._id || `${entry.action}-${idx}`} className="relative flex gap-3">
              {!isLast && (
                <span
                  aria-hidden="true"
                  className="absolute left-[13px] top-7 bottom-[-14px] w-px bg-[#E8E8E8]"
                />
              )}
              <div
                className={`relative z-10 w-7 h-7 rounded-full border flex items-center justify-center shrink-0 ${dotClass}`}
              >
                <Icon className="w-3.5 h-3.5" />
              </div>
              <div className="flex-1 min-w-0 pb-0.5">
                <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                  <span className="text-xs font-semibold text-[#191919]">{label}</span>
                  <span className="text-[11px] text-[#878787] tabular-nums">
                    {formatDateTime(entry.createdAt)}
                  </span>
                </div>
                {entry.note && (
                  <p className="text-xs text-[#525256] mt-0.5 leading-relaxed break-words">
                    {entry.note}
                  </p>
                )}
                <p className="text-[11px] text-[#878787] mt-1">
                  by <span className="font-medium text-[#525256]">{entry.actorName || 'System'}</span>{' '}
                  <span className="capitalize">({roleLabel})</span>
                </p>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
};