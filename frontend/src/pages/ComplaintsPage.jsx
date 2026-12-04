import React, { useCallback, useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Columns3, Download, FileText, List, MapPin, Plus, Trash2 } from 'lucide-react';
import { complaintsApi } from '../services/endpoints';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { extractErrorMessage } from '../services/api';
import { usePageEntrance } from '../hooks/useGsapAnimation';
import { Modal } from '../components/Modal';
import { StatusBadge } from '../components/StatusBadge';
import { FileUploadField } from '../components/FileUploadField';
import { ComplaintKanbanBoard } from '../components/ComplaintKanbanBoard';
import { ComplaintTimeline } from '../components/ComplaintTimeline';
import { formatDisplayDate, isSafeHttpUrl } from '../utils/formatters';
import { exportToCsv } from '../utils/csvExport';

const CATEGORIES = ['Internet', 'Electricity', 'Water', 'Maintenance', 'Cleanliness', 'Security', 'Other'];

export const ComplaintsPage = () => {
  const { user } = useAuth();
  const { lastDomainEvent } = useSocket();
  const { searchQuery = '' } = useOutletContext() || {};

  const [complaints, setComplaints] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('All');
  const [viewMode, setViewMode] = useState('table');
  const [updatingId, setUpdatingId] = useState('');
  const [boardError, setBoardError] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedComplaint, setSelectedComplaint] = useState(null);

  // Create form
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Internet');
  const [priority, setPriority] = useState('Medium');
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [media, setMedia] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Admin status modal state
  const [nextStatus, setNextStatus] = useState('In Progress');
  const [adminNotes, setAdminNotes] = useState('');

  const containerRef = usePageEntrance(complaints.length);

  const loadComplaints = useCallback(async () => {
    try {
      const params = {};
      if (viewMode === 'table' && statusFilter !== 'All') {
        params.status = statusFilter;
      }
      if (searchQuery.trim()) params.search = searchQuery.trim();
      const { data } = await complaintsApi.list(params);
      setComplaints(data.complaints);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [statusFilter, searchQuery, viewMode]);

  useEffect(() => {
    loadComplaints();
  }, [loadComplaints, lastDomainEvent]);

  function openComplaintDetail(complaint) {
    setSelectedComplaint(complaint);
    setNextStatus(complaint.status);
    setAdminNotes(complaint.adminNotes || '');
    setError('');
  }

  async function handleCreate(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await complaintsApi.create({
        title,
        category,
        priority,
        location,
        description,
        attachmentUrl: media?.url,
        attachmentPublicId: media?.publicId,
        attachmentType: media?.attachmentType || 'none',
      });
      setCreateOpen(false);
      setTitle('');
      setLocation('');
      setDescription('');
      setMedia(null);
      loadComplaints();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAdminUpdate(e) {
    e.preventDefault();
    if (!selectedComplaint) return;
    setError('');
    setSubmitting(true);
    try {
      const { data } = await complaintsApi.updateStatus(selectedComplaint._id, nextStatus, adminNotes);
      setSelectedComplaint(data.complaint);
      loadComplaints();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleQuickStatusMove(ticket, targetStatus) {
    if (user?.role !== 'admin' || ticket.status === targetStatus) return;
    setBoardError('');
    setUpdatingId(ticket._id);
    const previousComplaints = complaints;
    setComplaints((prev) =>
      prev.map((item) => (item._id === ticket._id ? { ...item, status: targetStatus } : item))
    );
    try {
      const { data } = await complaintsApi.updateStatus(ticket._id, targetStatus);
      setComplaints((prev) =>
        prev.map((item) => (item._id === ticket._id ? data.complaint : item))
      );
      if (selectedComplaint?._id === ticket._id) {
        setSelectedComplaint(data.complaint);
      }
    } catch (err) {
      setComplaints(previousComplaints);
      setBoardError(extractErrorMessage(err));
    } finally {
      setUpdatingId('');
    }
  }

  async function handleDelete(id) {
    try {
      await complaintsApi.remove(id);
      setComplaints((prev) => prev.filter((c) => c._id !== id));
      if (selectedComplaint?._id === id) {
        setSelectedComplaint(null);
      }
    } catch (err) {
      setBoardError(extractErrorMessage(err));
    }
  }

  return (
    <div ref={containerRef} className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-[#191919]">Campus Complaints</h2>
          <p className="text-xs text-[#878787] mt-0.5">
            Submit facility issues (Internet, Electricity, Water, Maintenance) and track resolution in real time.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {complaints.length > 0 && (
            <button
              type="button"
              onClick={() =>
                exportToCsv(
                  'campusgrid-complaints',
                  [
                    { label: 'Title', key: 'title' },
                    { label: 'Category', key: 'category' },
                    { label: 'Priority', key: 'priority' },
                    { label: 'Location', key: 'location' },
                    { label: 'Status', key: 'status' },
                    { label: 'Submitted By', getValue: (c) => c.submittedBy?.name || 'Member' },
                    { label: 'Created Date', getValue: (c) => formatDisplayDate(c.createdAt) },
                    { label: 'Resolved Date', getValue: (c) => (c.resolvedAt ? formatDisplayDate(c.resolvedAt) : '') },
                    { label: 'Coordinator Notes', key: 'adminNotes' },
                  ],
                  complaints
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-[#E8E8E8] bg-white hover:border-[#299D91] text-[#191919] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-[#299D91]" />
              <span>Export CSV</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#299D91] hover:bg-[#22857B] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Submit Complaint</span>
          </button>
        </div>
      </div>

      {/* Filter bar & View Switcher */}
      <div className="bg-white rounded-xl border border-[#E8E8E8] overflow-hidden">
        <div className="px-6 py-4 border-b border-[#F4F5F7] flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-6">
            {['All', 'Submitted', 'In Progress', 'Resolved'].map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={`text-xs font-semibold pb-2 -mb-[17px] border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                  statusFilter === tab
                    ? 'text-[#299D91] border-[#299D91]'
                    : 'text-[#878787] border-transparent hover:text-[#191919]'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3">
            <span className="text-xs text-[#878787] tabular-nums">
              {complaints.length} {complaints.length === 1 ? 'ticket' : 'tickets'}
            </span>
            <div
              role="group"
              aria-label="Complaints view mode"
              className="inline-flex items-center rounded-lg border border-[#E8E8E8] bg-[#F4F5F7] p-0.5"
            >
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  viewMode === 'table'
                    ? 'bg-white text-[#191919] shadow-2xs'
                    : 'text-[#878787] hover:text-[#191919]'
                }`}
              >
                <List className="w-3.5 h-3.5" />
                <span>Table</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('kanban')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  viewMode === 'kanban'
                    ? 'bg-white text-[#191919] shadow-2xs'
                    : 'text-[#878787] hover:text-[#191919]'
                }`}
              >
                <Columns3 className="w-3.5 h-3.5" />
                <span>Kanban</span>
              </button>
            </div>
          </div>
        </div>

        {boardError && (
          <div className="mx-6 mt-4 p-3 rounded-lg bg-[#DC2626]/8 border border-[#DC2626]/20 text-xs font-medium text-[#DC2626]">
            {boardError}
          </div>
        )}

        {loading ? (
          <div className="p-8 space-y-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-12 bg-[#F4F5F7] rounded-lg animate-pulse" />
            ))}
          </div>
        ) : complaints.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-bold text-[#191919]">No complaints recorded</p>
            <p className="text-xs text-[#878787] mt-1">
              Submit a facility or IT complaint to notify the campus maintenance team.
            </p>
          </div>
        ) : viewMode === 'kanban' ? (
          <ComplaintKanbanBoard
            complaints={complaints}
            currentUser={user}
            highlightedStatus={statusFilter}
            updatingId={updatingId}
            onSelectComplaint={openComplaintDetail}
            onMoveStatus={handleQuickStatusMove}
            onDeleteComplaint={handleDelete}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E8E8E8] text-xs font-semibold text-[#878787]">
                  <th className="py-3.5 px-6">Issue</th>
                  <th className="py-3.5 px-4">Category</th>
                  <th className="py-3.5 px-4">Location</th>
                  <th className="py-3.5 px-4">Priority</th>
                  <th className="py-3.5 px-4">Date</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F4F5F7] text-sm">
                {complaints.map((c) => {
                  const canDelete = user?.role === 'admin' || c.submittedBy?._id === user?.id;
                  return (
                    <tr key={c._id} className="hover:bg-[#F4F5F7]/60 transition-colors">
                      <td className="py-3.5 px-6 max-w-[280px]">
                        <p className="font-semibold text-[#191919] truncate">{c.title}</p>
                        <p className="text-xs text-[#878787] truncate">{c.description}</p>
                      </td>
                      <td className="py-3.5 px-4 text-xs font-medium text-[#525256] whitespace-nowrap">
                        {c.category}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#525256] whitespace-nowrap">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-[#878787]" />
                          {c.location}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-xs font-semibold whitespace-nowrap">
                        <span
                          className={
                            c.priority === 'High'
                              ? 'text-[#DC2626]'
                              : c.priority === 'Medium'
                                ? 'text-[#B45309]'
                                : 'text-[#525256]'
                          }
                        >
                          {c.priority}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#878787] tabular-nums whitespace-nowrap">
                        {formatDisplayDate(c.createdAt)}
                      </td>
                      <td className="py-3.5 px-4">
                        <StatusBadge status={c.status} />
                      </td>
                      <td className="py-3.5 px-6 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openComplaintDetail(c)}
                            className="px-3 py-1.5 rounded-md border border-[#E8E8E8] hover:border-[#299D91] text-xs font-semibold text-[#191919] cursor-pointer"
                          >
                            {user?.role === 'admin' ? 'Manage' : 'Details'}
                          </button>
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => handleDelete(c._id)}
                              aria-label="Delete complaint"
                              className="p-1.5 rounded-md text-[#878787] hover:text-[#DC2626] hover:bg-[#DC2626]/10 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create Complaint Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Submit Campus Complaint"
        subtitle="Select the category and describe the issue so maintenance can respond promptly."
      >
        <form onSubmit={handleCreate} className="space-y-4">
          {error && (
            <div className="p-3 rounded-lg bg-[#DC2626]/8 border border-[#DC2626]/20 text-xs font-medium text-[#DC2626]">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-[#191919] mb-1.5">Complaint Title</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Wi-Fi outage in Lab 4"
              className="w-full h-10 px-3.5 rounded-lg border border-[#D0D5DD] text-sm focus:outline-none focus:border-[#299D91]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#191919] mb-1.5">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-[#D0D5DD] bg-white text-sm focus:outline-none focus:border-[#299D91]"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#191919] mb-1.5">Priority</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-[#D0D5DD] bg-white text-sm focus:outline-none focus:border-[#299D91]"
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#191919] mb-1.5">Location / Room</label>
            <input
              type="text"
              required
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="e.g., Block B, 2nd Floor"
              className="w-full h-10 px-3.5 rounded-lg border border-[#D0D5DD] text-sm focus:outline-none focus:border-[#299D91]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#191919] mb-1.5">Description</label>
            <textarea
              required
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Provide details about the issue..."
              className="w-full p-3 rounded-lg border border-[#D0D5DD] text-sm focus:outline-none focus:border-[#299D91]"
            />
          </div>

          <FileUploadField
            label="Supporting Photo or PDF (Optional · Private & EXIF-Stripped)"
            purpose="complaint"
            value={media}
            onChange={setMedia}
          />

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
              disabled={submitting}
              className="px-5 py-2 rounded-lg bg-[#299D91] hover:bg-[#22857B] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              {submitting ? 'Submitting...' : 'Submit Complaint'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Detail / Admin Status Modal */}
      <Modal
        open={Boolean(selectedComplaint)}
        onClose={() => setSelectedComplaint(null)}
        title={selectedComplaint?.title || 'Complaint Details'}
        subtitle={
          selectedComplaint
            ? `${selectedComplaint.category} · ${selectedComplaint.location} · ${formatDisplayDate(selectedComplaint.createdAt)}`
            : ''
        }
      >
        {selectedComplaint && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <StatusBadge status={selectedComplaint.status} />
              <span className="text-xs text-[#878787]">
                Submitted by {selectedComplaint.submittedBy?.name || 'Member'}
              </span>
            </div>

            <p className="text-sm text-[#525256] leading-relaxed bg-[#F4F5F7] p-3.5 rounded-lg">
              {selectedComplaint.description}
            </p>

            {isSafeHttpUrl(selectedComplaint.attachmentUrl) &&
              selectedComplaint.attachmentType === 'image' && (
                <img
                  src={selectedComplaint.attachmentUrl}
                  alt={selectedComplaint.title}
                  referrerPolicy="no-referrer"
                  className="w-full max-h-56 object-cover rounded-lg border border-[#E8E8E8]"
                />
              )}

            {isSafeHttpUrl(selectedComplaint.attachmentUrl) &&
              selectedComplaint.attachmentType === 'pdf' && (
                <a
                  href={selectedComplaint.attachmentUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 text-xs font-semibold text-[#299D91] hover:underline"
                >
                  <FileText className="w-4 h-4" />
                  <span>Open Attached PDF Document</span>
                </a>
              )}

            <ComplaintTimeline complaint={selectedComplaint} />

            {user?.role === 'admin' ? (
              <form onSubmit={handleAdminUpdate} className="space-y-3 pt-3 border-t border-[#E8E8E8]">
                {error && (
                  <div className="p-2.5 rounded-lg bg-[#DC2626]/8 border border-[#DC2626]/20 text-xs font-medium text-[#DC2626]">
                    {error}
                  </div>
                )}
                <div>
                  <label className="block text-xs font-semibold text-[#191919] mb-1.5">
                    Update Status
                  </label>
                  <select
                    value={nextStatus}
                    onChange={(e) => setNextStatus(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-[#D0D5DD] bg-white text-sm focus:outline-none focus:border-[#299D91]"
                  >
                    <option value="Submitted">Submitted</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Resolved">Resolved</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#191919] mb-1.5">
                    Coordinator Notes
                  </label>
                  <textarea
                    rows={2}
                    value={adminNotes}
                    onChange={(e) => setAdminNotes(e.target.value)}
                    placeholder="Add status update details for the submitter..."
                    className="w-full p-3 rounded-lg border border-[#D0D5DD] text-sm focus:outline-none focus:border-[#299D91]"
                  />
                </div>
                <div className="flex justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setSelectedComplaint(null)}
                    className="px-4 py-2 rounded-lg border border-[#E8E8E8] text-xs font-semibold text-[#525256] cursor-pointer"
                  >
                    Close
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-4 py-2 rounded-lg bg-[#299D91] hover:bg-[#22857B] text-white text-xs font-semibold cursor-pointer"
                  >
                    {submitting ? 'Saving...' : 'Save Status'}
                  </button>
                </div>
              </form>
            ) : (
              selectedComplaint.adminNotes && (
                <div className="p-3 rounded-lg border border-[#299D91]/25 bg-[#299D91]/[0.04]">
                  <p className="text-xs font-bold text-[#1E7E74]">Latest Coordinator Note</p>
                  <p className="text-xs text-[#525256] mt-1">{selectedComplaint.adminNotes}</p>
                </div>
              )
            )}
          </div>
        )}
      </Modal>
    </div>
  );
};
