import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CornerDownLeft,
  Handshake,
  LayoutGrid,
  MessageSquare,
  Moon,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  User,
} from 'lucide-react';
import { complaintsApi, lostFoundApi, usersApi, volunteersApi } from '../services/endpoints';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

export const CommandPalette = ({ open, onOpenChange }) => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { isDark, toggleTheme } = useTheme();

  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [loadingRecords, setLoadingRecords] = useState(false);
  const [records, setRecords] = useState({
    complaints: [],
    lostFound: [],
    events: [],
    members: [],
  });

  const inputRef = useRef(null);

  // Global Cmd/Ctrl + K shortcut
  useEffect(() => {
    function handleGlobalKeyDown(e) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onOpenChange(!open);
      } else if (open && e.key === 'Escape') {
        e.preventDefault();
        onOpenChange(false);
      }
    }
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [open, onOpenChange]);

  // Fetch live searchable records when opened
  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    setTimeout(() => inputRef.current?.focus(), 10);

    let cancelled = false;
    setLoadingRecords(true);
    Promise.allSettled([
      complaintsApi.list(),
      lostFoundApi.list(),
      volunteersApi.listEvents(),
      usersApi.directory(),
    ])
      .then(([compRes, lfRes, evRes, dirRes]) => {
        if (cancelled) return;
        setRecords({
          complaints: compRes.status === 'fulfilled' ? compRes.value.data?.complaints || [] : [],
          lostFound: lfRes.status === 'fulfilled' ? lfRes.value.data?.items || [] : [],
          events: evRes.status === 'fulfilled' ? evRes.value.data?.events || [] : [],
          members: dirRes.status === 'fulfilled' ? dirRes.value.data?.users || [] : [],
        });
      })
      .finally(() => {
        if (!cancelled) setLoadingRecords(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open]);

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();

    const navActions = [
      {
        id: 'nav-overview',
        group: 'Navigation',
        title: 'Overview Dashboard',
        subtitle: 'KPIs, SLA health, and recent campus operations',
        icon: LayoutGrid,
        run: () => navigate('/overview'),
      },
      {
        id: 'nav-lost-found',
        group: 'Navigation',
        title: 'Lost & Found Portal',
        subtitle: 'Browse reported items, claims, and campus matches',
        icon: Search,
        run: () => navigate('/lost-found'),
      },
      {
        id: 'nav-complaints',
        group: 'Navigation',
        title: 'Campus Complaints',
        subtitle: 'Table & Kanban board for facility and IT issues',
        icon: AlertTriangle,
        run: () => navigate('/complaints'),
      },
      {
        id: 'nav-volunteers',
        group: 'Navigation',
        title: 'Volunteer Drives',
        subtitle: 'Upcoming campus drives and slot registrations',
        icon: Handshake,
        run: () => navigate('/volunteers'),
      },
      {
        id: 'nav-messages',
        group: 'Navigation',
        title: 'Real-Time Chat & Directory',
        subtitle: 'Campus channels and peer messaging',
        icon: MessageSquare,
        run: () => navigate('/messages'),
      },
      ...(user?.role === 'admin'
        ? [
            {
              id: 'nav-admin',
              group: 'Navigation',
              title: 'Admin Console & Audit Logs',
              subtitle: 'Manage roles, staff approvals, and audit trails',
              icon: ShieldCheck,
              run: () => navigate('/admin'),
            },
          ]
        : []),
      {
        id: 'nav-settings',
        group: 'Navigation',
        title: 'Account Settings & 2FA',
        subtitle: 'Profile, password security, and authenticator setup',
        icon: Settings,
        run: () => navigate('/settings'),
      },
      {
        id: 'action-theme',
        group: 'Quick Actions',
        title: isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode',
        subtitle: 'Toggle CampusGrid appearance theme',
        icon: isDark ? Sun : Moon,
        run: () => toggleTheme(),
      },
    ];

    const complaintResults = records.complaints.slice(0, 30).map((c) => ({
      id: `complaint-${c._id}`,
      group: 'Complaints',
      title: c.title,
      subtitle: `${c.category} · ${c.location} · ${c.status}`,
      badge: c.status,
      icon: AlertTriangle,
      run: () => navigate(`/complaints?q=${encodeURIComponent(c.title)}`),
    }));

    const lostFoundResults = records.lostFound.slice(0, 30).map((item) => ({
      id: `lf-${item._id}`,
      group: 'Lost & Found',
      title: item.title,
      subtitle: `${item.type} · ${item.location || 'Campus'} · ${item.status}`,
      badge: item.type,
      icon: Search,
      run: () => navigate(`/lost-found?q=${encodeURIComponent(item.title)}`),
    }));

    const driveResults = records.events.slice(0, 15).map((ev) => ({
      id: `drive-${ev._id}`,
      group: 'Volunteer Drives',
      title: ev.title,
      subtitle: `${ev.organizer} · ${ev.location} · ${ev.remainingSlots}/${ev.totalSlots} slots`,
      icon: Calendar,
      run: () => navigate('/volunteers'),
    }));

    const memberResults = records.members.slice(0, 20).map((m) => ({
      id: `member-${m._id}`,
      group: 'Campus Directory',
      title: m.name,
      subtitle: `${m.role}${m.department ? ` · ${m.department}` : ''}`,
      icon: User,
      run: () => navigate('/messages'),
    }));

    const allItems = q
      ? [...navActions, ...complaintResults, ...lostFoundResults, ...driveResults, ...memberResults].filter(
          (entry) =>
            entry.title.toLowerCase().includes(q) ||
            entry.subtitle.toLowerCase().includes(q) ||
            entry.group.toLowerCase().includes(q)
        )
      : [
          ...navActions,
          ...complaintResults.slice(0, 3),
          ...lostFoundResults.slice(0, 3),
          ...driveResults.slice(0, 2),
        ];

    return allItems.slice(0, 18);
  }, [query, records, user?.role, isDark, toggleTheme, navigate]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  function executeItem(item) {
    if (!item) return;
    item.run();
    onOpenChange(false);
  }

  function handleInputKeyDown(e) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (items.length ? (prev + 1) % items.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (items.length ? (prev - 1 + items.length) % items.length : 0));
    } else if (e.key === 'Enter' && items[activeIndex]) {
      e.preventDefault();
      executeItem(items[activeIndex]);
    }
  }

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-[#191919]/50 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onOpenChange(false);
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
    >
      <div className="w-full max-w-xl bg-white rounded-xl border border-[#E8E8E8] shadow-[0_24px_60px_rgba(0,0,0,0.22)] overflow-hidden">
        <div className="px-4 py-3 border-b border-[#E8E8E8] flex items-center gap-3">
          <Search className="w-4 h-4 text-[#299D91] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder="Jump to pages, tickets, lost items, drives, or toggle theme..."
            className="command-palette-input flex-1 bg-transparent text-sm text-[#191919] placeholder:text-[#878787] focus:outline-none"
          />
          <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded border border-[#E8E8E8] bg-[#F4F5F7] text-[10px] font-semibold text-[#878787]">
            ESC
          </kbd>
        </div>

        <div className="max-h-[380px] overflow-y-auto p-2 space-y-1">
          {items.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-xs font-semibold text-[#191919]">No matching commands or records</p>
              <p className="text-[11px] text-[#878787] mt-1">
                Try searching for &quot;Complaints&quot;, &quot;Dark Mode&quot;, or a ticket title.
              </p>
            </div>
          ) : (
            items.map((item, idx) => {
              const Icon = item.icon;
              const isSelected = idx === activeIndex;
              const showGroupHeader = idx === 0 || items[idx - 1].group !== item.group;

              return (
                <React.Fragment key={item.id}>
                  {showGroupHeader && (
                    <p className="px-2.5 pt-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-[#878787]">
                      {item.group}
                    </p>
                  )}
                  <button
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => executeItem(item)}
                    className={`w-full px-3 py-2.5 rounded-lg flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                      isSelected ? 'bg-[#299D91]/12 text-[#191919]' : 'hover:bg-[#F4F5F7]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                          isSelected
                            ? 'bg-[#299D91] text-white'
                            : 'bg-[#F4F5F7] text-[#525256]'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#191919] truncate">{item.title}</p>
                        <p className="text-[11px] text-[#878787] truncate">{item.subtitle}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {item.badge && (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-[#F4F5F7] text-[#525256]">
                          {item.badge}
                        </span>
                      )}
                      {isSelected && <ArrowRight className="w-3.5 h-3.5 text-[#299D91]" />}
                    </div>
                  </button>
                </React.Fragment>
              );
            })
          )}
        </div>

        <div className="px-4 py-2.5 border-t border-[#E8E8E8] bg-[#F9FAFB] flex items-center justify-between text-[11px] text-[#878787]">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 rounded border border-[#E8E8E8] bg-white font-mono-data text-[10px]">
                ↑↓
              </kbd>
              <span>Navigate</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="inline-flex items-center px-1.5 py-0.5 rounded border border-[#E8E8E8] bg-white text-[10px]">
                <CornerDownLeft className="w-2.5 h-2.5" />
              </kbd>
              <span>Open</span>
            </span>
          </div>
          <span>{loadingRecords ? 'Syncing campus records...' : `${items.length} results`}</span>
        </div>
      </div>
    </div>
  );
};