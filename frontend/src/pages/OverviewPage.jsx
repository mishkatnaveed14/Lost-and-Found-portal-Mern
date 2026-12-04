import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useOutletContext } from 'react-router-dom';
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Download,
  Droplets,
  Hammer,
  Search,
  Shield,
  Sparkles,
  Wifi,
  Zap,
} from 'lucide-react';
import { dashboardApi } from '../services/endpoints';
import { useSocket } from '../context/SocketContext';
import { usePageEntrance } from '../hooks/useGsapAnimation';
import { StatGaugeCard } from '../components/StatGaugeCard';
import { WeeklyStatsChart } from '../components/WeeklyStatsChart';
import { StatusBadge } from '../components/StatusBadge';
import { formatDisplayDate, formatShortDayMonth } from '../utils/formatters';
import { exportToCsv } from '../utils/csvExport';

const CATEGORY_ICONS = {
  Internet: Wifi,
  Electricity: Zap,
  Water: Droplets,
  Maintenance: Hammer,
  Cleanliness: Sparkles,
  Security: Shield,
};

export const OverviewPage = () => {
  const navigate = useNavigate();
  const { searchQuery = '' } = useOutletContext() || {};
  const { lastDomainEvent } = useSocket();

  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [cardIndex, setCardIndex] = useState(0);
  const [recentTab, setRecentTab] = useState('All');

  const containerRef = usePageEntrance(summary ? 'loaded' : 'loading');

  const fetchSummary = useCallback(async () => {
    try {
      const { data } = await dashboardApi.getSummary();
      setSummary(data);
    } catch {
      // handled gracefully in UI
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSummary();
  }, [fetchSummary, lastDomainEvent]);

  if (loading || !summary) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {Array.from({ length: 6 }).map((_, idx) => (
          <div key={idx} className="h-44 bg-white rounded-xl border border-[#E8E8E8] animate-pulse" />
        ))}
      </div>
    );
  }

  const featured = summary.featuredItems;
  const activeFeatured = featured[cardIndex] || null;

  const filteredRecent = summary.unifiedRecords
    .filter((rec) => {
      if (recentTab !== 'All' && rec.module !== recentTab) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          rec.title.toLowerCase().includes(q) ||
          rec.subtitle.toLowerCase().includes(q) ||
          rec.owner.toLowerCase().includes(q) ||
          rec.category.toLowerCase().includes(q)
        );
      }
      return true;
    })
    .slice(0, 6);

  const totalActions =
    summary.stats.totalLostFound + summary.stats.totalComplaints + summary.stats.totalVolunteers;
  const totalResolved = summary.stats.resolvedLostFound + summary.stats.resolvedComplaints;
  const totalTracked = summary.stats.totalLostFound + summary.stats.totalComplaints;

  return (
    <div ref={containerRef} className="space-y-6">
      {/* Row 1: 3-Column Executive Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-12 gap-5 items-stretch">
        {/* Card 1: Total Campus Activity & Featured Lost/Found Card */}
        <div data-animate="card" className="xl:col-span-4 flex flex-col">
          <h2 className="text-sm font-medium text-[#878787] mb-2.5">Campus Activity</h2>
          <div className="bg-white rounded-xl border border-[#E8E8E8] p-5 flex-1 flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#F4F5F7]">
              <span className="text-2xl font-extrabold text-[#191919] tabular-nums">
                {totalActions} Reports
              </span>
              <span className="text-xs font-medium text-[#878787]">All Modules</span>
            </div>

            <div className="my-3.5 rounded-xl bg-[#299D91] text-white p-4 flex flex-col justify-between min-h-[104px]">
              {activeFeatured ? (
                <>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-[11px] uppercase tracking-wider text-white/80 font-medium">
                        {activeFeatured.type === 'lost' ? 'Lost Item Alert' : 'Found Item Alert'}
                      </p>
                      <p className="text-sm font-bold mt-0.5 line-clamp-1">{activeFeatured.title}</p>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-white/15 text-[11px] font-semibold">
                      {activeFeatured.status}
                    </span>
                  </div>
                  <div className="flex items-center justify-between mt-4 text-xs">
                    <span className="text-white/85 truncate">{activeFeatured.location}</span>
                    <Link
                      to="/lost-found"
                      className="inline-flex items-center gap-1 font-bold text-white hover:underline whitespace-nowrap"
                    >
                      <span>View</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </>
              ) : (
                <div className="flex items-center justify-between h-full">
                  <div>
                    <p className="text-xs text-white/80">Lost &amp; Found Desk</p>
                    <p className="text-sm font-bold mt-1">No active alerts yet</p>
                  </div>
                  <Link
                    to="/lost-found"
                    className="px-3 py-1.5 rounded-md bg-white text-[#299D91] text-xs font-bold"
                  >
                    Post Item
                  </Link>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                disabled={featured.length <= 1}
                onClick={() => setCardIndex((i) => (i - 1 + featured.length) % Math.max(1, featured.length))}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#878787] hover:text-[#191919] disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Previous</span>
              </button>

              <div className="flex items-center gap-1.5">
                {(featured.length ? featured : [0]).map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    aria-label={`Slide ${idx + 1}`}
                    onClick={() => setCardIndex(idx)}
                    className={`w-1.5 h-1.5 rounded-full transition-colors cursor-pointer ${
                      idx === cardIndex ? 'bg-[#299D91]' : 'bg-[#D4D4D8]'
                    }`}
                  />
                ))}
              </div>

              <button
                type="button"
                disabled={featured.length <= 1}
                onClick={() => setCardIndex((i) => (i + 1) % Math.max(1, featured.length))}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#191919] hover:text-[#299D91] disabled:opacity-40 cursor-pointer"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Card 2: Resolution Progress Gauge */}
        <div data-animate="card" className="xl:col-span-4 flex flex-col">
          <h2 className="text-sm font-medium text-[#878787] mb-2.5">Resolution Goals</h2>
          <div className="flex-1">
            <StatGaugeCard
              resolvedCount={totalResolved}
              totalCount={totalTracked}
              subtitleLabel="Active & Tracked"
              avgResolutionHours={summary.stats.avgResolutionHours ?? null}
              slaComplianceRate={summary.stats.slaComplianceRate ?? null}
              slaTargetHours={summary.stats.slaTargetHours ?? 48}
              onAdjust={() => navigate('/complaints')}
            />
          </div>
        </div>

        {/* Card 3: Upcoming Volunteer Events */}
        <div data-animate="card" className="md:col-span-2 xl:col-span-4 flex flex-col">
          <div className="flex items-center justify-between mb-2.5">
            <h2 className="text-sm font-medium text-[#878787]">Upcoming Drives</h2>
            <Link
              to="/volunteers"
              className="text-xs font-medium text-[#878787] hover:text-[#191919] inline-flex items-center gap-0.5"
            >
              <span>View All</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <div className="bg-white rounded-xl border border-[#E8E8E8] p-5 flex-1 flex flex-col justify-between divide-y divide-[#F4F5F7]">
            {(summary.upcomingEvents || []).length === 0 ? (
              <div className="py-8 text-center text-xs text-[#878787]">
                No upcoming volunteer drives scheduled yet.
              </div>
            ) : (
              (summary.upcomingEvents || []).slice(0, 2).map((ev) => {
                const { month, day } = formatShortDayMonth(ev.eventDate);
                return (
                  <div key={ev._id || ev.title} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-12 h-14 rounded-lg bg-[#F4F5F7] flex flex-col items-center justify-center shrink-0">
                        <span className="text-[11px] font-medium text-[#878787]">{month}</span>
                        <span className="text-base font-extrabold text-[#191919] tabular-nums leading-tight">
                          {day}
                        </span>
                      </div>
                      <div className="min-w-0">
                        <p className="text-[11px] font-semibold text-[#299D91]">{ev.organizer}</p>
                        <p className="text-sm font-bold text-[#191919] truncate">{ev.title}</p>
                        <p className="text-[11px] text-[#878787] truncate">{ev.location}</p>
                      </div>
                    </div>
                    <Link
                      to="/volunteers"
                      className={`px-3 py-1.5 rounded-lg border text-xs font-bold whitespace-nowrap shrink-0 tabular-nums transition-colors ${
                        ev.isFull
                          ? 'border-[#E8E8E8] text-[#878787] bg-[#F4F5F7]'
                          : 'border-[#E8E8E8] hover:border-[#299D91] text-[#191919]'
                      }`}
                    >
                      {ev.isFull ? 'Full' : `${ev.remainingSlots}/${ev.totalSlots} Slots`}
                    </Link>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Row 2: Recent Submissions + Weekly Statistics + Category Breakdown */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left Column: Recent Submissions */}
        <div data-animate="card" className="xl:col-span-5 flex flex-col">
          <div className="flex items-center justify-between mb-2.5">
            <h2 className="text-sm font-medium text-[#878787]">Recent Activity</h2>
            <Link
              to="/complaints"
              className="text-xs font-medium text-[#878787] hover:text-[#191919] inline-flex items-center gap-0.5"
            >
              <span>View All</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="bg-white rounded-xl border border-[#E8E8E8] p-5">
            <div className="flex items-center gap-5 border-b border-[#F4F5F7] pb-3 mb-3">
              {['All', 'Lost & Found', 'Complaint'].map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setRecentTab(tab)}
                  className={`text-xs font-semibold pb-2 -mb-[13px] border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                    recentTab === tab
                      ? 'text-[#299D91] border-[#299D91]'
                      : 'text-[#878787] border-transparent hover:text-[#191919]'
                  }`}
                >
                  {tab === 'Complaint' ? 'Complaints' : tab}
                </button>
              ))}
            </div>

            <div className="divide-y divide-[#F4F5F7]">
              {filteredRecent.length === 0 ? (
                <div className="py-10 text-center text-xs text-[#878787]">
                  No recent campus records match your filter.
                </div>
              ) : (
                filteredRecent.map((rec) => (
                  <div key={`${rec.module}-${rec.id}`} className="py-3.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-lg bg-[#F4F5F7] text-[#525256] flex items-center justify-center shrink-0">
                        <Search className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#191919] truncate">{rec.title}</p>
                        <p className="text-xs text-[#878787] truncate">
                          {rec.module} · {rec.owner}
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <StatusBadge status={rec.status} />
                      <p className="text-[11px] text-[#878787] mt-1 tabular-nums">
                        {formatDisplayDate(rec.createdAt)}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Right Column: Statistics + Category Breakdown */}
        <div className="xl:col-span-7 space-y-5">
          <div data-animate="card">
            <h2 className="text-sm font-medium text-[#878787] mb-2.5">Statistics</h2>
            <WeeklyStatsChart data={summary.weeklySeries} title="Weekly Submissions Comparison" />
          </div>

          <div data-animate="card">
            <div className="flex items-center justify-between mb-2.5">
              <h2 className="text-sm font-medium text-[#878787]">Complaints Breakdown</h2>
              <span className="text-xs text-[#878787]">Active vs Resolved</span>
            </div>
            <div className="bg-white rounded-xl border border-[#E8E8E8] p-5 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              {summary.categoryBreakdown.map((item) => {
                const Icon = CATEGORY_ICONS[item.category] || Hammer;
                return (
                  <div
                    key={item.category}
                    className="p-3.5 rounded-lg border border-[#F4F5F7] bg-[#F4F5F7]/50 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-lg bg-white border border-[#E8E8E8] text-[#525256] flex items-center justify-center shrink-0">
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs text-[#878787] truncate">{item.category}</p>
                        <p className="text-sm font-bold text-[#191919] tabular-nums">
                          {item.count} {item.count === 1 ? 'case' : 'cases'}
                        </p>
                        <p className="text-[11px] text-[#299D91] font-medium tabular-nums">
                          {item.resolved} resolved
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Row 3: Unified Live Dashboard Table */}
      <div data-animate="card">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-2.5">
          <h2 className="text-sm font-medium text-[#878787]">Live Campus Operations Table</h2>
          <div className="flex items-center gap-3">
            <span className="text-xs text-[#878787] tabular-nums">
              Showing {summary.unifiedRecords.length} recent records
            </span>
            {summary.unifiedRecords.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  exportToCsv(
                    'campusgrid-operations-summary',
                    [
                      { label: 'Title', key: 'title' },
                      { label: 'Details', key: 'subtitle' },
                      { label: 'Module', key: 'module' },
                      { label: 'Category', key: 'category' },
                      { label: 'Submitted By', key: 'owner' },
                      { label: 'Date', getValue: (r) => formatDisplayDate(r.createdAt) },
                      { label: 'Status', key: 'status' },
                    ],
                    summary.unifiedRecords
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E8E8E8] bg-white hover:border-[#299D91] text-xs font-semibold text-[#191919] transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-[#299D91]" />
                <span>Export CSV</span>
              </button>
            )}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-[#E8E8E8] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E8E8E8] text-xs font-semibold text-[#878787]">
                  <th className="py-3.5 px-5">Title</th>
                  <th className="py-3.5 px-4">Module</th>
                  <th className="py-3.5 px-4">Category</th>
                  <th className="py-3.5 px-4">Submitted By</th>
                  <th className="py-3.5 px-4">Date</th>
                  <th className="py-3.5 px-5 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F4F5F7] text-sm">
                {summary.unifiedRecords
                  .filter((r) => {
                    if (!searchQuery.trim()) return true;
                    const q = searchQuery.toLowerCase();
                    return (
                      r.title.toLowerCase().includes(q) ||
                      r.module.toLowerCase().includes(q) ||
                      r.owner.toLowerCase().includes(q)
                    );
                  })
                  .slice(0, 10)
                  .map((row) => (
                    <tr key={`${row.module}-${row.id}`} className="hover:bg-[#F4F5F7]/60 transition-colors">
                      <td className="py-3.5 px-5">
                        <p className="font-semibold text-[#191919]">{row.title}</p>
                        <p className="text-xs text-[#878787]">{row.subtitle}</p>
                      </td>
                      <td className="py-3.5 px-4 text-xs font-medium text-[#525256] whitespace-nowrap">
                        {row.module}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#525256] whitespace-nowrap">
                        {row.category}
                      </td>
                      <td className="py-3.5 px-4 text-xs font-medium text-[#191919] whitespace-nowrap">
                        {row.owner}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#878787] tabular-nums whitespace-nowrap">
                        {formatDisplayDate(row.createdAt)}
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        <StatusBadge status={row.status} />
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
