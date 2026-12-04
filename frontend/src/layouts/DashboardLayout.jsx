import React, { useState } from 'react';
import { NavLink, Outlet, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ChevronsRight,
  Command,
  Handshake,
  LayoutGrid,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  MoreVertical,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  X,
} from 'lucide-react';
import { LogoMark } from '../assets/LogoMark';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { useTheme } from '../context/ThemeContext';
import { NotificationCenter } from '../components/NotificationCenter';
import { CommandPalette } from '../components/CommandPalette';
import { formatDisplayDate, getInitials, isSafeHttpUrl } from '../utils/formatters';

export const DashboardLayout = () => {
  const { user, logout } = useAuth();
  const { connected } = useSocket();
  const { isDark, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);

  const searchQuery = searchParams.get('q') || '';
  const firstName = user?.name?.split(' ')[0] || 'Member';
  const todayFormatted = formatDisplayDate(new Date());

  const navItems = [
    { to: '/overview', label: 'Overview', icon: LayoutGrid },
    { to: '/lost-found', label: 'Lost & Found', icon: Search },
    { to: '/complaints', label: 'Complaints', icon: AlertTriangle },
    { to: '/volunteers', label: 'Volunteers', icon: Handshake },
    { to: '/messages', label: 'Messages', icon: MessageSquare },
    ...(user?.role === 'admin'
      ? [{ to: '/admin', label: 'Admin Panel', icon: ShieldCheck }]
      : []),
    { to: '/settings', label: 'Settings', icon: Settings },
  ];

  async function handleLogout() {
    await logout();
    navigate('/login');
  }

  function handleSearchChange(val) {
    const next = new URLSearchParams(searchParams);
    if (val) {
      next.set('q', val);
    } else {
      next.delete('q');
    }
    setSearchParams(next, { replace: true });
  }

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#191919] text-white w-[248px]">
      <div className="px-7 pt-8 pb-7 flex items-center justify-between">
        <LogoMark variant="dark" size="md" />
        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          className="lg:hidden p-1.5 rounded-md text-[#9F9F9F] hover:text-white cursor-pointer"
          aria-label="Close navigation"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 px-4 space-y-1.5 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setMobileNavOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 px-4 py-3 rounded-md text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-[#299D91] text-white font-semibold'
                    : 'text-[#BABABA] hover:bg-white/[0.06] hover:text-white'
                }`
              }
            >
              <Icon className="w-[18px] h-[18px] shrink-0" />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <div className="p-4 space-y-4">
        <button
          type="button"
          onClick={handleLogout}
          className="w-full flex items-center gap-3 px-4 py-3 rounded-md bg-[#262626] hover:bg-[#303030] text-[#E4E4E7] text-sm font-medium transition-colors cursor-pointer"
        >
          <LogOut className="w-[18px] h-[18px] shrink-0" />
          <span>Logout</span>
        </button>

        <div className="pt-4 border-t border-white/10 flex items-center justify-between gap-2.5 px-1">
          <div className="flex items-center gap-3 min-w-0">
            {isSafeHttpUrl(user?.avatarUrl) ? (
              <img
                src={user?.avatarUrl}
                alt={user?.name}
                referrerPolicy="no-referrer"
                className="w-9 h-9 rounded-full object-cover border border-white/15 shrink-0"
              />
            ) : (
              <div className="w-9 h-9 rounded-full bg-[#299D91] text-white text-xs font-bold flex items-center justify-center shrink-0">
                {getInitials(user?.name)}
              </div>
            )}
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white truncate">{user?.name}</p>
              <p className="text-[11px] text-[#9F9F9F] capitalize truncate">
                {user?.role} · {connected ? 'Live' : 'Connecting'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setMobileNavOpen(false);
              navigate('/settings');
            }}
            aria-label="Open profile settings"
            className="p-1.5 rounded-md text-[#9F9F9F] hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
          >
            <MoreVertical className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F4F5F7]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block shrink-0 sticky top-0 h-screen dark:border-r dark:border-[#24324A]">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setMobileNavOpen(false)}
          />
          <div className="relative z-10 h-full">{sidebarContent}</div>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white border-b border-[#E8E8E8] px-4 sm:px-8 py-4 sticky top-0 z-30">
          <div className="max-w-[1320px] mx-auto flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                aria-label="Open menu"
                className="lg:hidden p-2 rounded-lg border border-[#E8E8E8] text-[#191919] hover:bg-[#F4F5F7] cursor-pointer"
              >
                <Menu className="w-5 h-5" />
              </button>

              <div className="flex flex-wrap items-center gap-2 sm:gap-3 min-w-0">
                <h1 className="text-lg sm:text-xl font-bold text-[#191919] tracking-tight truncate">
                  Hello {firstName}
                </h1>
                <span className="hidden sm:inline-flex items-center gap-1 text-xs font-medium text-[#878787]">
                  <ChevronsRight className="w-3.5 h-3.5" />
                  <span>{todayFormatted}</span>
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 sm:gap-2.5 ml-auto">
              <button
                type="button"
                onClick={() => setCommandOpen(true)}
                aria-label="Open command palette"
                title="Quick Command Palette (Ctrl/Cmd + K)"
                className="inline-flex items-center gap-2 h-10 px-3 rounded-lg border border-[#E8E8E8] bg-white hover:border-[#299D91] text-xs font-medium text-[#525256] transition-colors cursor-pointer"
              >
                <Command className="w-3.5 h-3.5 text-[#299D91]" />
                <span className="hidden md:inline">Quick Jump</span>
                <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded bg-[#F4F5F7] border border-[#E8E8E8] text-[10px] font-semibold text-[#878787]">
                  ⌘K
                </kbd>
              </button>

              <button
                type="button"
                onClick={toggleTheme}
                aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
                title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                className="w-10 h-10 rounded-lg border border-[#E8E8E8] bg-white hover:border-[#299D91] flex items-center justify-center text-[#525256] hover:text-[#191919] transition-colors cursor-pointer"
              >
                {isDark ? <Sun className="w-4 h-4 text-[#F59E0B]" /> : <Moon className="w-4 h-4" />}
              </button>

              <NotificationCenter />

              <div className="relative w-40 sm:w-56">
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => handleSearchChange(e.target.value)}
                  placeholder="Search here"
                  aria-label="Search campus records"
                  className="w-full h-10 pl-3.5 pr-9 rounded-lg border border-[#E8E8E8] bg-white text-sm text-[#191919] placeholder:text-[#9F9F9F] focus:outline-none focus:border-[#299D91]"
                />
                <Search className="w-4 h-4 text-[#878787] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-8 py-6">
          <div className="max-w-[1320px] mx-auto">
            <Outlet context={{ searchQuery }} />
          </div>
        </main>
      </div>

      <CommandPalette open={commandOpen} onOpenChange={setCommandOpen} />
    </div>
  );
};
