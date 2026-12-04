import React, { useEffect, useRef, useState } from 'react';
import { Bell, Check, CheckCheck } from 'lucide-react';
import { useSocket } from '../context/SocketContext';
import { formatRelativeTime } from '../utils/formatters';

export const NotificationCenter = () => {
  const { notifications, unreadCount, markRead, markAllRead } = useSocket();
  const [open, setOpen] = useState(false);
  const panelRef = useRef(null);

  useEffect(() => {
    function handleOutside(e) {
      if (panelRef.current && !panelRef.current.contains(e.target)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  return (
    <div className="relative" ref={panelRef}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label="Open notifications"
        className="relative w-10 h-10 rounded-lg flex items-center justify-center text-[#525256] hover:bg-[#F4F5F7] hover:text-[#191919] transition-colors cursor-pointer"
      >
        <Bell className="w-5 h-5" />
        {unreadCount > 0 && (
          <span className="absolute top-1.5 right-1.5 min-w-[17px] h-[17px] px-1 rounded-full bg-[#299D91] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white border border-[#E8E8E8] rounded-xl shadow-[0_12px_36px_rgba(0,0,0,0.08)] z-50 overflow-hidden">
          <div className="px-4 py-3 border-b border-[#E8E8E8] flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-[#191919]">Notifications</h3>
              <p className="text-xs text-[#878787] tabular-nums">{unreadCount} unread updates</p>
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#299D91] hover:text-[#22857B] cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Mark all read</span>
              </button>
            )}
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-[#F4F5F7]">
            {notifications.length === 0 ? (
              <div className="px-4 py-8 text-center">
                <p className="text-sm font-medium text-[#525256]">No notifications yet</p>
                <p className="text-xs text-[#878787] mt-1">
                  Updates on complaints, matches, and volunteers will appear here in real time.
                </p>
              </div>
            ) : (
              notifications.slice(0, 15).map((item) => (
                <div
                  key={item._id}
                  className={`px-4 py-3 flex items-start justify-between gap-3 transition-colors ${
                    item.isRead ? 'bg-white' : 'bg-[#299D91]/[0.04]'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="text-xs font-bold text-[#191919] truncate">{item.title}</p>
                      <span className="text-[11px] text-[#878787] whitespace-nowrap">
                        {formatRelativeTime(item.createdAt)}
                      </span>
                    </div>
                    <p className="text-xs text-[#525256] mt-0.5 leading-relaxed">{item.message}</p>
                  </div>
                  {!item.isRead && (
                    <button
                      type="button"
                      onClick={() => markRead(item._id)}
                      title="Mark as read"
                      className="p-1 rounded text-[#299D91] hover:bg-[#299D91]/10 cursor-pointer shrink-0"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
