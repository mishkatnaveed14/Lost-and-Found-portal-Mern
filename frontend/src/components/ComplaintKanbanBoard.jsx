import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Clock,
  GripVertical,
  MapPin,
  Paperclip,
  Trash2,
} from 'lucide-react';
import { formatDisplayDate } from '../utils/formatters';

const COLUMNS = [
  {
    key: 'Submitted',
    label: 'Submitted',
    dotClass: 'bg-[#878787]',
    badgeClass: 'bg-[#F4F5F7] text-[#525256] border border-[#E8E8E8]',
    activeBorder: 'ring-2 ring-[#878787]/35 bg-[#F4F5F7]',
  },
  {
    key: 'In Progress',
    label: 'In Progress',
    dotClass: 'bg-[#F59E0B]',
    badgeClass: 'bg-[#F59E0B]/12 text-[#B45309]',
    activeBorder: 'ring-2 ring-[#F59E0B]/40 bg-[#F59E0B]/[0.04]',
  },
  {
    key: 'Resolved',
    label: 'Resolved',
    dotClass: 'bg-[#299D91]',
    badgeClass: 'bg-[#299D91]/12 text-[#1E7E74]',
    activeBorder: 'ring-2 ring-[#299D91]/40 bg-[#299D91]/[0.04]',
  },
];

const PRIORITY_BADGE = {
  High: 'text-[#DC2626] bg-[#DC2626]/10',
  Medium: 'text-[#B45309] bg-[#F59E0B]/12',
  Low: 'text-[#525256] bg-[#F4F5F7]',
};

export const ComplaintKanbanBoard = ({
  complaints,
  currentUser,
  highlightedStatus = 'All',
  updatingId = '',
  onSelectComplaint,
  onMoveStatus,
  onDeleteComplaint,
}) => {
  const isAdmin = currentUser?.role === 'admin';
  const [draggingId, setDraggingId] = useState(null);
  const [dragOverCol, setDragOverCol] = useState(null);

  function handleDragStart(e, complaintId) {
    if (!isAdmin) return;
    setDraggingId(complaintId);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', complaintId);
  }

  function handleDragEnd() {
    setDraggingId(null);
    setDragOverCol(null);
  }

  function handleDragOver(e, colKey) {
    if (!isAdmin) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverCol !== colKey) {
      setDragOverCol(colKey);
    }
  }

  function handleDrop(e, colKey) {
    if (!isAdmin) return;
    e.preventDefault();
    const ticketId = e.dataTransfer.getData('text/plain') || draggingId;
    setDraggingId(null);
    setDragOverCol(null);
    if (!ticketId) return;
    const ticket = complaints.find((item) => item._id === ticketId);
    if (ticket && ticket.status !== colKey) {
      onMoveStatus(ticket, colKey);
    }
  }

  return (
    <div className="p-4 sm:p-5 bg-[#F9FAFB]">
      {isAdmin && (
        <p className="text-[11px] text-[#878787] mb-3.5">
          Drag cards between columns or use the quick arrow buttons to update status and record timeline history.
        </p>
      )}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
        {COLUMNS.map((col, colIndex) => {
          const items = complaints.filter((c) => c.status === col.key);
          const isDropTarget = dragOverCol === col.key;
          const isDimmed = highlightedStatus !== 'All' && highlightedStatus !== col.key;
          const prevCol = colIndex > 0 ? COLUMNS[colIndex - 1] : null;
          const nextCol = colIndex < COLUMNS.length - 1 ? COLUMNS[colIndex + 1] : null;

          return (
            <div
              key={col.key}
              onDragOver={(e) => handleDragOver(e, col.key)}
              onDragLeave={() => {
                if (dragOverCol === col.key) setDragOverCol(null);
              }}
              onDrop={(e) => handleDrop(e, col.key)}
              className={`rounded-xl border border-[#E8E8E8] bg-white transition-all min-h-[320px] flex flex-col ${
                isDropTarget ? col.activeBorder : ''
              } ${isDimmed ? 'opacity-50' : ''}`}
            >
              <div className="px-4 py-3 border-b border-[#F4F5F7] flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className={`w-2 h-2 rounded-full ${col.dotClass}`} />
                  <h3 className="text-xs font-bold text-[#191919]">{col.label}</h3>
                </div>
                <span className={`text-[11px] font-bold px-2 py-0.5 rounded-md tabular-nums ${col.badgeClass}`}>
                  {items.length}
                </span>
              </div>

              <div className="p-3 space-y-3 flex-1">
                {items.length === 0 ? (
                  <div className="border border-dashed border-[#E8E8E8] rounded-lg py-10 px-4 text-center">
                    <p className="text-xs font-medium text-[#878787]">
                      {isAdmin ? `Drop tickets into ${col.label}` : `No ${col.label.toLowerCase()} tickets`}
                    </p>
                  </div>
                ) : (
                  items.map((c) => {
                    const canDelete = isAdmin || c.submittedBy?._id === currentUser?.id;
                    const isDragging = draggingId === c._id;
                    const isUpdating = updatingId === c._id;
                    const timelineCount = Array.isArray(c.timeline) ? c.timeline.length : 1;

                    return (
                      <div
                        key={c._id}
                        draggable={isAdmin && !isUpdating}
                        onDragStart={(e) => handleDragStart(e, c._id)}
                        onDragEnd={handleDragEnd}
                        className={`group rounded-lg border border-[#E8E8E8] bg-white p-3.5 transition-all hover:border-[#299D91]/60 hover:shadow-xs ${
                          isAdmin ? 'cursor-grab active:cursor-grabbing' : ''
                        } ${isDragging ? 'opacity-45 scale-[0.98]' : ''} ${
                          isUpdating ? 'opacity-70 pointer-events-none' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                                PRIORITY_BADGE[c.priority] || PRIORITY_BADGE.Medium
                              }`}
                            >
                              {c.priority}
                            </span>
                            <span className="text-[11px] font-medium text-[#525256] bg-[#F4F5F7] px-2 py-0.5 rounded truncate">
                              {c.category}
                            </span>
                          </div>
                          {isAdmin && (
                            <GripVertical className="w-3.5 h-3.5 text-[#D0D5DD] group-hover:text-[#878787] shrink-0" />
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => onSelectComplaint(c)}
                          className="block w-full text-left cursor-pointer"
                        >
                          <p className="text-xs font-bold text-[#191919] group-hover:text-[#299D91] transition-colors line-clamp-2">
                            {c.title}
                          </p>
                          <p className="text-[11px] text-[#878787] mt-1 line-clamp-2 leading-relaxed">
                            {c.description}
                          </p>
                        </button>

                        <div className="mt-3 pt-2.5 border-t border-[#F4F5F7] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#878787]">
                          <span className="inline-flex items-center gap-1 truncate max-w-[140px]">
                            <MapPin className="w-3 h-3 shrink-0" />
                            <span className="truncate">{c.location}</span>
                          </span>
                          <div className="inline-flex items-center gap-2 shrink-0">
                            {c.attachmentType && c.attachmentType !== 'none' && (
                              <span
                                title="Has attachment"
                                className="inline-flex items-center gap-0.5 text-[#525256]"
                              >
                                <Paperclip className="w-3 h-3" />
                              </span>
                            )}
                            <span className="inline-flex items-center gap-1 tabular-nums">
                              <Clock className="w-3 h-3" />
                              {timelineCount}
                            </span>
                            <span className="tabular-nums">{formatDisplayDate(c.createdAt)}</span>
                          </div>
                        </div>

                        <div className="mt-2.5 flex items-center justify-between gap-2">
                          <span className="text-[11px] font-medium text-[#525256] truncate">
                            {c.submittedBy?.name || 'Member'}
                          </span>
                          <div className="flex items-center gap-1 shrink-0">
                            {isAdmin && prevCol && (
                              <button
                                type="button"
                                onClick={() => onMoveStatus(c, prevCol.key)}
                                title={`Move to ${prevCol.label}`}
                                aria-label={`Move ${c.title} to ${prevCol.label}`}
                                className="p-1 rounded border border-[#E8E8E8] text-[#525256] hover:border-[#299D91] hover:text-[#299D91] cursor-pointer"
                              >
                                <ArrowLeft className="w-3 h-3" />
                              </button>
                            )}
                            {isAdmin && nextCol && (
                              <button
                                type="button"
                                onClick={() => onMoveStatus(c, nextCol.key)}
                                title={`Move to ${nextCol.label}`}
                                aria-label={`Move ${c.title} to ${nextCol.label}`}
                                className="p-1 rounded border border-[#E8E8E8] text-[#525256] hover:border-[#299D91] hover:text-[#299D91] cursor-pointer"
                              >
                                <ArrowRight className="w-3 h-3" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onSelectComplaint(c)}
                              className="px-2 py-1 rounded border border-[#E8E8E8] hover:border-[#299D91] text-[11px] font-semibold text-[#191919] cursor-pointer"
                            >
                              {isAdmin ? 'Manage' : 'Timeline'}
                            </button>
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => onDeleteComplaint(c._id)}
                                aria-label="Delete complaint"
                                className="p-1 rounded text-[#878787] hover:text-[#DC2626] hover:bg-[#DC2626]/10 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};