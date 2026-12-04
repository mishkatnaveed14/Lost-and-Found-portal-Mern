import React, { useCallback, useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Calendar, Check, Handshake, MapPin, Plus, Trash2, Users } from 'lucide-react';
import { volunteersApi } from '../services/endpoints';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { extractErrorMessage } from '../services/api';
import { usePageEntrance } from '../hooks/useGsapAnimation';
import { Modal } from '../components/Modal';
import { StatusBadge } from '../components/StatusBadge';
import { formatDisplayDate, formatShortDayMonth } from '../utils/formatters';

const AVAILABILITIES = [
  'Weekdays Morning',
  'Weekdays Afternoon',
  'Weekends',
  'Full Day',
  'Flexible',
];

export const VolunteersPage = () => {
  const { user } = useAuth();
  const { lastDomainEvent } = useSocket();
  const { searchQuery = '' } = useOutletContext() || {};

  const [volunteers, setVolunteers] = useState([]);
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [driveModalOpen, setDriveModalOpen] = useState(false);

  const [fullName, setFullName] = useState(user?.name || '');
  const [email, setEmail] = useState(user?.email || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [event, setEvent] = useState('');
  const [availability, setAvailability] = useState(AVAILABILITIES[0]);
  const [skills, setSkills] = useState('');
  const [notes, setNotes] = useState('');

  const [driveTitle, setDriveTitle] = useState('');
  const [driveOrganizer, setDriveOrganizer] = useState('Campus Desk');
  const [driveLocation, setDriveLocation] = useState('');
  const [driveDate, setDriveDate] = useState('');
  const [driveSlots, setDriveSlots] = useState(15);
  const [driveDescription, setDriveDescription] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [driveError, setDriveError] = useState('');

  const canCreateDrives = user?.role === 'admin' || user?.role === 'staff';
  const containerRef = usePageEntrance(volunteers.length + events.length);

  const loadData = useCallback(async () => {
    try {
      const params = {};
      if (searchQuery.trim()) params.search = searchQuery.trim();
      const [volRes, evRes] = await Promise.all([
        volunteersApi.list(params),
        volunteersApi.listEvents(),
      ]);
      setVolunteers(volRes.data.volunteers);
      const loadedEvents = evRes.data.events || [];
      setEvents(loadedEvents);
      setEvent((prev) => {
        if (prev && loadedEvents.some((ev) => ev.title === prev)) return prev;
        const firstOpen = loadedEvents.find((ev) => !ev.isFull) || loadedEvents[0];
        return firstOpen ? firstOpen.title : '';
      });
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [searchQuery]);

  useEffect(() => {
    loadData();
  }, [loadData, lastDomainEvent]);

  function openSignupModal(preselectedEventTitle = '') {
    setFullName(user?.name || '');
    setEmail(user?.email || '');
    setPhone(user?.phone || '');
    setError('');
    if (preselectedEventTitle) {
      setEvent(preselectedEventTitle);
    }
    setCreateOpen(true);
  }

  async function handleRegister(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await volunteersApi.register({
        fullName,
        email,
        phone,
        event,
        availability,
        skills,
        notes,
      });
      setCreateOpen(false);
      setSkills('');
      setNotes('');
      loadData();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateDrive(e) {
    e.preventDefault();
    setDriveError('');
    setSubmitting(true);
    try {
      await volunteersApi.createEvent({
        title: driveTitle,
        organizer: driveOrganizer,
        location: driveLocation,
        eventDate: driveDate,
        totalSlots: Number(driveSlots) || 15,
        description: driveDescription,
      });
      setDriveModalOpen(false);
      setDriveTitle('');
      setDriveLocation('');
      setDriveDate('');
      setDriveSlots(15);
      setDriveDescription('');
      loadData();
    } catch (err) {
      setDriveError(extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteDrive(id) {
    try {
      await volunteersApi.deleteEvent(id);
      loadData();
    } catch {
      // ignore
    }
  }

  async function handleStatusChange(id, status) {
    try {
      await volunteersApi.updateStatus(id, status);
      loadData();
    } catch {
      // ignore
    }
  }

  async function handleDelete(id) {
    try {
      await volunteersApi.remove(id);
      setVolunteers((prev) => prev.filter((v) => v._id !== id));
      loadData();
    } catch {
      // ignore
    }
  }

  return (
    <div ref={containerRef} className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-[#191919]">Volunteer Drives &amp; Roster</h2>
          <p className="text-xs text-[#878787] mt-0.5">
            Explore live campus drives with real-time slot counts and track your volunteer shift approvals.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {canCreateDrives && (
            <button
              type="button"
              onClick={() => {
                setDriveError('');
                setDriveModalOpen(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-[#E8E8E8] bg-white hover:border-[#299D91] text-[#191919] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4 text-[#299D91]" />
              <span>New Drive</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => openSignupModal()}
            disabled={events.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#299D91] hover:bg-[#22857B] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
          >
            <Plus className="w-4 h-4" />
            <span>Register as Volunteer</span>
          </button>
        </div>
      </div>

      <div>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-bold text-[#191919]">Upcoming Campus Drives</h3>
          <span className="text-xs text-[#878787] tabular-nums">{events.length} active</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {events.map((ev) => {
            const { month, day } = formatShortDayMonth(ev.eventDate);
            const fillPct = Math.min(100, Math.round((ev.registeredCount / Math.max(1, ev.totalSlots)) * 100));
            return (
              <div
                key={ev._id}
                className="bg-white rounded-xl border border-[#E8E8E8] p-5 flex flex-col justify-between gap-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-12 h-14 rounded-lg bg-[#F4F5F7] flex flex-col items-center justify-center shrink-0">
                      <span className="text-[11px] font-medium text-[#878787]">{month}</span>
                      <span className="text-base font-extrabold text-[#191919] tabular-nums leading-tight">
                        {day}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold text-[#299D91]">{ev.organizer}</p>
                      <h4 className="text-sm font-bold text-[#191919] truncate">{ev.title}</h4>
                      <p className="text-xs text-[#878787] inline-flex items-center gap-1 mt-0.5 truncate">
                        <MapPin className="w-3 h-3 shrink-0" />
                        <span className="truncate">{ev.location}</span>
                      </p>
                    </div>
                  </div>
                  {user?.role === 'admin' && (
                    <button
                      type="button"
                      onClick={() => handleDeleteDrive(ev._id)}
                      aria-label={`Remove ${ev.title}`}
                      className="p-1.5 rounded-md text-[#878787] hover:text-[#DC2626] hover:bg-[#DC2626]/10 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {ev.description && (
                  <p className="text-xs text-[#525256] line-clamp-2 leading-relaxed">{ev.description}</p>
                )}

                <div className="space-y-2.5 pt-2 border-t border-[#F4F5F7]">
                  <div className="flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-1.5 text-[#525256] font-medium">
                      <Users className="w-3.5 h-3.5 text-[#299D91]" />
                      <span>
                        <strong className="text-[#191919] tabular-nums">{ev.remainingSlots}</strong> of{' '}
                        {ev.totalSlots} slots open
                      </span>
                    </span>
                    <span className="text-[11px] text-[#878787] tabular-nums">{fillPct}% filled</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-[#F4F5F7] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#299D91] transition-all duration-300"
                      style={{ width: `${fillPct}%` }}
                    />
                  </div>
                  <button
                    type="button"
                    disabled={ev.isFull}
                    onClick={() => openSignupModal(ev.title)}
                    className="w-full h-9 rounded-lg border border-[#E8E8E8] hover:border-[#299D91] hover:bg-[#299D91]/5 text-xs font-semibold text-[#191919] transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {ev.isFull ? 'Drive Full' : 'Join This Drive'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="bg-white rounded-xl border border-[#E8E8E8] overflow-hidden">
        <div className="px-6 py-4 border-b border-[#F4F5F7] flex items-center justify-between">
          <h3 className="text-sm font-bold text-[#191919]">
            {user?.role === 'admin' ? 'Campus Volunteer Roster' : 'My Volunteer Registrations'}
          </h3>
          <span className="text-xs text-[#878787] tabular-nums">
            {volunteers.length} {volunteers.length === 1 ? 'registration' : 'registrations'}
          </span>
        </div>

        {loading ? (
          <div className="p-8 space-y-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-14 bg-[#F4F5F7] rounded-lg animate-pulse" />
            ))}
          </div>
        ) : volunteers.length === 0 ? (
          <div className="p-12 text-center">
            <div className="w-11 h-11 rounded-xl bg-[#299D91]/10 text-[#299D91] flex items-center justify-center mx-auto mb-3">
              <Handshake className="w-5 h-5" />
            </div>
            <p className="text-sm font-bold text-[#191919]">No volunteer shifts registered yet</p>
            <p className="text-xs text-[#878787] mt-1">
              Join one of the upcoming campus drives above to reserve your slot.
            </p>
            <button
              type="button"
              onClick={() => openSignupModal()}
              className="mt-4 px-4 py-2 rounded-lg bg-[#299D91] text-white text-xs font-semibold cursor-pointer"
            >
              Sign Up for an Event
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E8E8E8] text-xs font-semibold text-[#878787]">
                  <th className="py-3.5 px-6">Volunteer</th>
                  <th className="py-3.5 px-4">Campus Event</th>
                  <th className="py-3.5 px-4">Availability</th>
                  <th className="py-3.5 px-4">Skills</th>
                  <th className="py-3.5 px-4">Registered</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F4F5F7] text-sm">
                {volunteers.map((vol) => (
                  <tr key={vol._id} className="hover:bg-[#F4F5F7]/60 transition-colors">
                    <td className="py-3.5 px-6">
                      <p className="font-semibold text-[#191919]">{vol.fullName}</p>
                      <p className="text-xs text-[#878787]">{vol.email}</p>
                    </td>
                    <td className="py-3.5 px-4">
                      <p className="text-xs font-semibold text-[#191919]">{vol.event}</p>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#525256] whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-[#299D91]" />
                        {vol.availability}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#525256] max-w-[180px] truncate">
                      {vol.skills || 'General Support'}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#878787] tabular-nums whitespace-nowrap">
                      {formatDisplayDate(vol.createdAt)}
                    </td>
                    <td className="py-3.5 px-4">
                      <StatusBadge status={vol.status} />
                    </td>
                    <td className="py-3.5 px-6 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        {user?.role === 'admin' && vol.status === 'Registered' && (
                          <button
                            type="button"
                            onClick={() => handleStatusChange(vol._id, 'Approved')}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-[#299D91] hover:bg-[#22857B] text-white text-xs font-semibold cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Approve</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDelete(vol._id)}
                          aria-label="Remove registration"
                          className="p-1.5 rounded-md text-[#878787] hover:text-[#DC2626] hover:bg-[#DC2626]/10 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Volunteer Sign-Up"
        subtitle="Select an active campus drive and share your preferred schedule."
      >
        <form onSubmit={handleRegister} className="space-y-4">
          {error && (
            <div className="p-3 rounded-lg bg-[#DC2626]/8 border border-[#DC2626]/20 text-xs font-medium text-[#DC2626]">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#191919] mb-1.5">Full Name</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full h-10 px-3.5 rounded-lg border border-[#D0D5DD] text-sm focus:outline-none focus:border-[#299D91]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#191919] mb-1.5">Phone Number</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+92 300 0000000"
                className="w-full h-10 px-3.5 rounded-lg border border-[#D0D5DD] text-sm focus:outline-none focus:border-[#299D91]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#191919] mb-1.5">Email Address</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full h-10 px-3.5 rounded-lg border border-[#D0D5DD] text-sm focus:outline-none focus:border-[#299D91]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#191919] mb-1.5">Drive</label>
              <select
                value={event}
                onChange={(e) => setEvent(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-[#D0D5DD] bg-white text-sm focus:outline-none focus:border-[#299D91]"
              >
                {events.map((ev) => (
                  <option key={ev._id} value={ev.title} disabled={ev.isFull}>
                    {ev.title} ({ev.remainingSlots} open)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#191919] mb-1.5">Availability</label>
              <select
                value={availability}
                onChange={(e) => setAvailability(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-[#D0D5DD] bg-white text-sm focus:outline-none focus:border-[#299D91]"
              >
                {AVAILABILITIES.map((av) => (
                  <option key={av} value={av}>
                    {av}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#191919] mb-1.5">
              Skills / Preferred Role (Optional)
            </label>
            <input
              type="text"
              value={skills}
              onChange={(e) => setSkills(e.target.value)}
              placeholder="Registration desk, Logistics, Media, Technical support"
              className="w-full h-10 px-3.5 rounded-lg border border-[#D0D5DD] text-sm focus:outline-none focus:border-[#299D91]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#191919] mb-1.5">Notes (Optional)</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Any scheduling preferences..."
              className="w-full p-3 rounded-lg border border-[#D0D5DD] text-sm focus:outline-none focus:border-[#299D91]"
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="px-4 py-2 rounded-lg border border-[#E8E8E8] text-xs font-semibold text-[#525256] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !event}
              className="px-5 py-2 rounded-lg bg-[#299D91] hover:bg-[#22857B] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              {submitting ? 'Submitting...' : 'Confirm Registration'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={driveModalOpen}
        onClose={() => setDriveModalOpen(false)}
        title="Create Volunteer Drive"
        subtitle="Publish a new campus drive with live slot tracking across the dashboard."
      >
        <form onSubmit={handleCreateDrive} className="space-y-4">
          {driveError && (
            <div className="p-3 rounded-lg bg-[#DC2626]/8 border border-[#DC2626]/20 text-xs font-medium text-[#DC2626]">
              {driveError}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-[#191919] mb-1.5">Drive Title</label>
            <input
              type="text"
              required
              value={driveTitle}
              onChange={(e) => setDriveTitle(e.target.value)}
              placeholder="e.g., Spring Career Fair Logistics"
              className="w-full h-10 px-3.5 rounded-lg border border-[#D0D5DD] text-sm focus:outline-none focus:border-[#299D91]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#191919] mb-1.5">Organizer / Club</label>
              <input
                type="text"
                value={driveOrganizer}
                onChange={(e) => setDriveOrganizer(e.target.value)}
                placeholder="Tech Club"
                className="w-full h-10 px-3.5 rounded-lg border border-[#D0D5DD] text-sm focus:outline-none focus:border-[#299D91]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#191919] mb-1.5">Location</label>
              <input
                type="text"
                required
                value={driveLocation}
                onChange={(e) => setDriveLocation(e.target.value)}
                placeholder="Block B Auditorium"
                className="w-full h-10 px-3.5 rounded-lg border border-[#D0D5DD] text-sm focus:outline-none focus:border-[#299D91]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#191919] mb-1.5">Event Date</label>
              <input
                type="date"
                required
                value={driveDate}
                onChange={(e) => setDriveDate(e.target.value)}
                className="w-full h-10 px-3.5 rounded-lg border border-[#D0D5DD] text-sm focus:outline-none focus:border-[#299D91]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#191919] mb-1.5">Total Volunteer Slots</label>
              <input
                type="number"
                min={1}
                max={500}
                required
                value={driveSlots}
                onChange={(e) => setDriveSlots(e.target.value)}
                className="w-full h-10 px-3.5 rounded-lg border border-[#D0D5DD] text-sm focus:outline-none focus:border-[#299D91]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#191919] mb-1.5">Description</label>
            <textarea
              rows={2}
              value={driveDescription}
              onChange={(e) => setDriveDescription(e.target.value)}
              placeholder="Briefly describe volunteer duties..."
              className="w-full p-3 rounded-lg border border-[#D0D5DD] text-sm focus:outline-none focus:border-[#299D91]"
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setDriveModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-[#E8E8E8] text-xs font-semibold text-[#525256] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-lg bg-[#299D91] hover:bg-[#22857B] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              {submitting ? 'Creating...' : 'Publish Drive'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};