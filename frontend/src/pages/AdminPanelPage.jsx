import React, { useCallback, useEffect, useState } from 'react';
import { Ban, Check, Download, PauseCircle, PlayCircle, Search, Trash2, Volume2, VolumeX, X } from 'lucide-react';
import {
  complaintsApi,
  lostFoundApi,
  usersApi,
  volunteersApi,
} from '../services/endpoints';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { extractErrorMessage } from '../services/api';
import { Modal } from '../components/Modal';
import { StatusBadge } from '../components/StatusBadge';
import { formatDisplayDate, formatRelativeTime } from '../utils/formatters';
import { exportToCsv } from '../utils/csvExport';

export const AdminPanelPage = () => {
  const { user: currentUser } = useAuth();
  const { lastDomainEvent } = useSocket();
  const [tab, setTab] = useState('complaints');
  const [complaints, setComplaints] = useState([]);
  const [items, setItems] = useState([]);
  const [volunteers, setVolunteers] = useState([]);
  const [users, setUsers] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [auditSearch, setAuditSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [userToDelete, setUserToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [actionError, setActionError] = useState('');
  const [actionFeedback, setActionFeedback] = useState('');

  const loadAll = useCallback(async () => {
    if (currentUser?.role !== 'admin') return;
    try {
      const [cRes, lfRes, vRes, uRes, auditRes] = await Promise.all([
        complaintsApi.list(),
        lostFoundApi.list(),
        volunteersApi.list(),
        usersApi.listAll(),
        usersApi.auditLogs(auditSearch.trim() ? { search: auditSearch.trim() } : undefined),
      ]);
      setComplaints(cRes.data.complaints);
      setItems(lfRes.data.items);
      setVolunteers(vRes.data.volunteers);
      setUsers(uRes.data.users);
      setAuditLogs(auditRes.data.logs);
    } catch (err) {
      setActionError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [auditSearch]);

  useEffect(() => {
    loadAll();
  }, [loadAll, lastDomainEvent]);

  async function handleConfirmDeleteUser() {
    if (!userToDelete) return;
    setActionError('');
    setActionFeedback('');
    setDeleting(true);
    try {
      const { data } = await usersApi.remove(userToDelete.id);
      setUsers((prev) => prev.filter((u) => u.id !== userToDelete.id));
      setActionFeedback(data.message);
      setUserToDelete(null);
      loadAll();
    } catch (err) {
      setActionError(extractErrorMessage(err));
    } finally {
      setDeleting(false);
    }
  }

  async function handleToggleSuspend(target) {
    setActionError('');
    setActionFeedback('');
    try {
      const nextSuspended = !Boolean(target.isSuspended);
      const { data } = await usersApi.suspend(
        target.id,
        nextSuspended,
        nextSuspended ? 'Suspended by administrator (history preserved).' : ''
      );
      setActionFeedback(data.message);
      loadAll();
    } catch (err) {
      setActionError(extractErrorMessage(err));
    }
  }

  async function handleChatModeration(target, mode) {
    setActionError('');
    setActionFeedback('');
    try {
      const { data } = await usersApi.moderateChat(target.id, {
        mode,
        durationMinutes: mode === 'mute' ? 60 : undefined,
      });
      setActionFeedback(data.message);
      loadAll();
    } catch (err) {
      setActionError(extractErrorMessage(err));
    }
  }

  async function handleVerifyClaim(id, decision) {
    setActionError('');
    setActionFeedback('');
    try {
      const { data } = await lostFoundApi.verifyClaim(id, decision);
      setActionFeedback(data.message);
      loadAll();
    } catch (err) {
      setActionError(extractErrorMessage(err));
    }
  }

  if (currentUser?.role !== 'admin') {
    return null;
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-[#191919]">Administrator Control Panel</h2>
        <p className="text-xs text-[#878787] mt-0.5">
          Manage campus complaints, Lost &amp; Found claims, volunteers, member accounts, chat moderation, and audit logs.
        </p>
      </div>

      {actionError && (
        <div className="p-3 rounded-lg bg-[#DC2626]/8 border border-[#DC2626]/20 text-xs font-medium text-[#DC2626]">
          {actionError}
        </div>
      )}
      {actionFeedback && (
        <div className="p-3 rounded-lg bg-[#299D91]/10 border border-[#299D91]/25 text-xs font-medium text-[#1E7E74]">
          {actionFeedback}
        </div>
      )}

      <div className="bg-white rounded-xl border border-[#E8E8E8] overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E8E8E8] flex flex-wrap items-center gap-6">
          {[
            { key: 'complaints', label: `Complaints (${complaints.length})` },
            { key: 'lostfound', label: `Lost & Found (${items.length})` },
            { key: 'volunteers', label: `Volunteers (${volunteers.length})` },
            { key: 'users', label: `Users & Roles (${users.length})` },
            { key: 'auditlogs', label: `Audit Logs (${auditLogs.length})` },
          ].map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`text-xs font-semibold pb-2 -mb-[17px] border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                tab === t.key
                  ? 'text-[#299D91] border-[#299D91]'
                  : 'text-[#878787] border-transparent hover:text-[#191919]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="p-8 space-y-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-12 bg-[#F4F5F7] rounded-lg animate-pulse" />
            ))}
          </div>
        ) : (
          <div className="overflow-x-auto">
            {tab === 'complaints' && (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E8E8E8] text-xs font-semibold text-[#878787]">
                    <th className="py-3.5 px-6">Complaint</th>
                    <th className="py-3.5 px-4">Submitted By</th>
                    <th className="py-3.5 px-4">Category</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-6 text-right">Update Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F4F5F7] text-sm">
                  {complaints.map((c) => (
                    <tr key={c._id} className="hover:bg-[#F4F5F7]/50">
                      <td className="py-3.5 px-6">
                        <p className="font-semibold text-[#191919]">{c.title}</p>
                        <p className="text-xs text-[#878787]">{c.location}</p>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#525256]">{c.submittedBy?.name}</td>
                      <td className="py-3.5 px-4 text-xs text-[#525256]">{c.category}</td>
                      <td className="py-3.5 px-4">
                        <StatusBadge status={c.status} />
                      </td>
                      <td className="py-3.5 px-6 text-right">
                        <select
                          value={c.status}
                          onChange={async (e) => {
                            await complaintsApi.updateStatus(c._id, e.target.value, c.adminNotes);
                            loadAll();
                          }}
                          className="h-9 px-2.5 rounded-md border border-[#D0D5DD] bg-white text-xs font-semibold text-[#191919] cursor-pointer"
                        >
                          <option value="Submitted">Submitted</option>
                          <option value="In Progress">In Progress</option>
                          <option value="Resolved">Resolved</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {tab === 'lostfound' && (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E8E8E8] text-xs font-semibold text-[#878787]">
                    <th className="py-3.5 px-6">Item &amp; Claim Proof</th>
                    <th className="py-3.5 px-4">Type</th>
                    <th className="py-3.5 px-4">Posted By</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-6 text-right">Update / Verify</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F4F5F7] text-sm">
                  {items.map((item) => (
                    <tr key={item._id} className="hover:bg-[#F4F5F7]/50 align-top">
                      <td className="py-3.5 px-6 max-w-sm">
                        <p className="font-semibold text-[#191919]">{item.title}</p>
                        <p className="text-xs text-[#878787]">{item.location} · {item.category}</p>
                        {item.claimStatus === 'pending_verification' && (
                          <div className="mt-2 p-2.5 rounded-lg bg-[#F59E0B]/10 border border-[#F59E0B]/25 text-xs space-y-1">
                            <p className="font-bold text-[#B45309]">
                              Claimant: {item.claimant?.name || 'Student'}
                            </p>
                            {item.claimProof && (
                              <p className="text-[#191919]">{item.claimProof}</p>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-xs font-semibold uppercase text-[#299D91]">
                        {item.type}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#525256]">
                        <p>{item.postedBy?.name}</p>
                        {item.postedBy?.email && (
                          <p className="text-[11px] text-[#878787]">{item.postedBy.email}</p>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <StatusBadge status={item.status} />
                      </td>
                      <td className="py-3.5 px-6 text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-2">
                          {item.claimStatus === 'pending_verification' && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleVerifyClaim(item._id, 'approved')}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#299D91] hover:bg-[#22857B] text-white text-xs font-semibold cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>Verify &amp; Return</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleVerifyClaim(item._id, 'rejected')}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[#DC2626]/30 text-[#DC2626] hover:bg-[#DC2626]/10 text-xs font-semibold cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                                <span>Reject</span>
                              </button>
                            </>
                          )}
                          <select
                            value={item.status}
                            onChange={async (e) => {
                              await lostFoundApi.updateStatus(item._id, e.target.value);
                              loadAll();
                            }}
                            className="h-9 px-2.5 rounded-md border border-[#D0D5DD] bg-white text-xs font-semibold text-[#191919] cursor-pointer"
                          >
                            <option value="Pending">Pending</option>
                            <option value="Matched">Matched</option>
                            <option value="Found">Found</option>
                            <option value="Returned">Returned</option>
                          </select>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {tab === 'volunteers' && (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E8E8E8] text-xs font-semibold text-[#878787]">
                    <th className="py-3.5 px-6">Volunteer</th>
                    <th className="py-3.5 px-4">Event</th>
                    <th className="py-3.5 px-4">Availability</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-6 text-right">Review</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F4F5F7] text-sm">
                  {volunteers.map((v) => (
                    <tr key={v._id} className="hover:bg-[#F4F5F7]/50">
                      <td className="py-3.5 px-6">
                        <p className="font-semibold text-[#191919]">{v.fullName}</p>
                        <p className="text-xs text-[#878787]">{v.email}</p>
                      </td>
                      <td className="py-3.5 px-4 text-xs font-medium text-[#191919]">{v.event}</td>
                      <td className="py-3.5 px-4 text-xs text-[#525256]">{v.availability}</td>
                      <td className="py-3.5 px-4">
                        <StatusBadge status={v.status} />
                      </td>
                      <td className="py-3.5 px-6 text-right">
                        <select
                          value={v.status}
                          onChange={async (e) => {
                            await volunteersApi.updateStatus(v._id, e.target.value);
                            loadAll();
                          }}
                          className="h-9 px-2.5 rounded-md border border-[#D0D5DD] bg-white text-xs font-semibold text-[#191919] cursor-pointer"
                        >
                          <option value="Registered">Registered</option>
                          <option value="Approved">Approved</option>
                          <option value="Completed">Completed</option>
                          <option value="Declined">Declined</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {tab === 'users' && (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E8E8E8] text-xs font-semibold text-[#878787]">
                    <th className="py-3.5 px-6">Member</th>
                    <th className="py-3.5 px-4">Account Status</th>
                    <th className="py-3.5 px-4">Joined</th>
                    <th className="py-3.5 px-4">Role</th>
                    <th className="py-3.5 px-6 text-right">Actions &amp; Moderation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F4F5F7] text-sm">
                  {users.map((u) => {
                    const isSelf = u.id === currentUser?.id;
                    const hasPendingStaff = u.staffRequestStatus === 'pending' && u.role !== 'staff';
                    const isMuted =
                      Boolean(u.chatMutedUntil) && new Date(u.chatMutedUntil).getTime() > Date.now();
                    return (
                      <tr key={u.id} className="hover:bg-[#F4F5F7]/50">
                        <td className="py-3.5 px-6">
                          <p className="font-semibold text-[#191919]">{u.name}</p>
                          <p className="text-xs text-[#878787]">{u.email} · {u.department}</p>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="space-y-1">
                            {u.isVerified === false ? (
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-semibold text-[#D97706]">Unverified</span>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await usersApi.verifyUser(u.id);
                                    loadAll();
                                  }}
                                  className="text-[11px] font-semibold text-[#299D91] hover:underline cursor-pointer"
                                >
                                  Verify
                                </button>
                              </div>
                            ) : (
                              <span className="text-xs font-semibold text-[#299D91]">Verified</span>
                            )}
                            {u.isSuspended && (
                              <p className="text-[11px] font-bold text-[#DC2626]">
                                Suspended (History Preserved)
                              </p>
                            )}
                            {(u.chatBanned || isMuted) && (
                              <p className="text-[11px] font-semibold text-[#B45309]">
                                {u.chatBanned ? 'Banned from Campus Chat' : 'Chat Muted'}
                              </p>
                            )}
                            {hasPendingStaff && (
                              <p className="text-[11px] font-semibold text-[#D97706]">
                                Staff Access Requested
                              </p>
                            )}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-[#878787] tabular-nums whitespace-nowrap">
                          {formatDisplayDate(u.createdAt)}
                        </td>
                        <td className="py-3.5 px-4">
                          <select
                            value={u.role}
                            disabled={isSelf}
                            onChange={async (e) => {
                              await usersApi.updateRole(u.id, e.target.value);
                              loadAll();
                            }}
                            className="h-9 px-2.5 rounded-md border border-[#D0D5DD] bg-white text-xs font-semibold text-[#191919] capitalize cursor-pointer disabled:opacity-60"
                          >
                            <option value="student">student</option>
                            <option value="staff">staff</option>
                            <option value="admin">admin</option>
                          </select>
                        </td>
                        <td className="py-3.5 px-6 text-right">
                          {isSelf ? (
                            <span className="text-xs text-[#878787]">Current Admin</span>
                          ) : (
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              {hasPendingStaff && (
                                <>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await usersApi.reviewStaffRequest(u.id, 'approved');
                                      loadAll();
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#299D91] hover:bg-[#22857B] text-white text-xs font-semibold transition-colors cursor-pointer"
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                    <span>Approve Staff</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await usersApi.reviewStaffRequest(u.id, 'declined');
                                      loadAll();
                                    }}
                                    aria-label={`Decline staff request for ${u.name}`}
                                    className="inline-flex items-center gap-1 px-2 py-1.5 rounded-md border border-[#E8E8E8] hover:border-[#D97706] text-xs font-semibold text-[#525256] hover:text-[#D97706] transition-colors cursor-pointer"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}

                              {u.role !== 'admin' && (
                                <>
                                  {u.chatBanned || isMuted ? (
                                    <button
                                      type="button"
                                      onClick={() => handleChatModeration(u, 'active')}
                                      title="Restore campus chat access"
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[#299D91]/40 text-xs font-semibold text-[#1E7E74] hover:bg-[#299D91]/10 cursor-pointer"
                                    >
                                      <Volume2 className="w-3.5 h-3.5" />
                                      <span>Unmute Chat</span>
                                    </button>
                                  ) : (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => handleChatModeration(u, 'mute')}
                                        title="Mute from campus-wide chat for 1 hour"
                                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[#E8E8E8] hover:border-[#D97706] text-xs font-semibold text-[#525256] hover:text-[#D97706] cursor-pointer"
                                      >
                                        <VolumeX className="w-3.5 h-3.5" />
                                        <span>Mute 1h</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleChatModeration(u, 'ban')}
                                        title="Ban from campus-wide chat channels"
                                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[#E8E8E8] hover:border-[#DC2626] text-xs font-semibold text-[#525256] hover:text-[#DC2626] cursor-pointer"
                                      >
                                        <Ban className="w-3.5 h-3.5" />
                                        <span>Chat Ban</span>
                                      </button>
                                    </>
                                  )}
                                </>
                              )}

                              <button
                                type="button"
                                onClick={() => handleToggleSuspend(u)}
                                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border text-xs font-semibold transition-colors cursor-pointer ${
                                  u.isSuspended
                                    ? 'border-[#299D91] text-[#1E7E74] hover:bg-[#299D91]/10'
                                    : 'border-[#E8E8E8] text-[#525256] hover:border-[#D97706] hover:text-[#D97706]'
                                }`}
                              >
                                {u.isSuspended ? (
                                  <>
                                    <PlayCircle className="w-3.5 h-3.5" />
                                    <span>Reactivate</span>
                                  </>
                                ) : (
                                  <>
                                    <PauseCircle className="w-3.5 h-3.5" />
                                    <span>Suspend</span>
                                  </>
                                )}
                              </button>

                              <button
                                type="button"
                                onClick={() => setUserToDelete(u)}
                                aria-label={`Delete ${u.name}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[#E8E8E8] hover:border-[#DC2626] text-xs font-semibold text-[#525256] hover:text-[#DC2626] transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Delete</span>
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}

            {tab === 'auditlogs' && (
              <div>
                <div className="p-4 border-b border-[#F4F5F7] flex items-center justify-between gap-4">
                  <div className="relative w-full max-w-xs">
                    <Search className="w-4 h-4 text-[#878787] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={auditSearch}
                      onChange={(e) => setAuditSearch(e.target.value)}
                      placeholder="Filter by admin, action, or target..."
                      className="w-full h-9 pl-9 pr-3 rounded-lg border border-[#D0D5DD] text-xs focus:outline-none focus:border-[#299D91]"
                    />
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-xs text-[#878787] tabular-nums">
                      Latest {auditLogs.length} action(s)
                    </span>
                    {auditLogs.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          exportToCsv(
                            'campusgrid-audit-logs',
                            [
                              { label: 'Timestamp', key: 'createdAt' },
                              { label: 'Actor Name', key: 'actorName' },
                              { label: 'Actor Role', key: 'actorRole' },
                              { label: 'Action', key: 'action' },
                              { label: 'Target', getValue: (l) => l.targetLabel || l.targetType },
                              { label: 'Details', key: 'details' },
                            ],
                            auditLogs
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

                {auditLogs.length === 0 ? (
                  <div className="p-10 text-center text-xs text-[#878787]">
                    No audit trail entries recorded yet.
                  </div>
                ) : (
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#E8E8E8] text-xs font-semibold text-[#878787]">
                        <th className="py-3.5 px-6">When</th>
                        <th className="py-3.5 px-4">Actor</th>
                        <th className="py-3.5 px-4">Action</th>
                        <th className="py-3.5 px-4">Target</th>
                        <th className="py-3.5 px-6">Details</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F4F5F7] text-xs">
                      {auditLogs.map((log) => (
                        <tr key={log.id} className="hover:bg-[#F4F5F7]/50">
                          <td className="py-3 px-6 text-[#878787] whitespace-nowrap">
                            {formatRelativeTime(log.createdAt)}
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-semibold text-[#191919]">{log.actorName}</p>
                            <p className="text-[11px] text-[#878787] capitalize">{log.actorRole}</p>
                          </td>
                          <td className="py-3 px-4 font-mono-data font-semibold text-[#299D91] whitespace-nowrap">
                            {log.action}
                          </td>
                          <td className="py-3 px-4 font-medium text-[#191919]">
                            {log.targetLabel || log.targetType}
                          </td>
                          <td className="py-3 px-6 text-[#525256]">{log.details}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      <Modal
        open={Boolean(userToDelete)}
        onClose={() => setUserToDelete(null)}
        title="Delete Member Account"
        subtitle="This permanently deletes the account and all linked complaints, posts, and messages. Use Suspend instead to preserve history."
      >
        {userToDelete && (
          <div className="space-y-4">
            <p className="text-sm text-[#525256] leading-relaxed">
              Are you sure you want to permanently delete <span className="font-bold text-[#191919]">{userToDelete.name}</span> ({userToDelete.email} · {userToDelete.role})?
            </p>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setUserToDelete(null)}
                className="px-4 py-2 rounded-lg border border-[#E8E8E8] text-xs font-semibold text-[#525256] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDeleteUser}
                className="px-4 py-2 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {deleting ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
