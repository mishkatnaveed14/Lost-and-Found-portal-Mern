import React, { useCallback, useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Check, FileText, MapPin, Plus, ShieldCheck, Sparkles, Trash2, X } from 'lucide-react';
import { lostFoundApi } from '../services/endpoints';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { extractErrorMessage } from '../services/api';
import { usePageEntrance } from '../hooks/useGsapAnimation';
import { Modal } from '../components/Modal';
import { StatusBadge } from '../components/StatusBadge';
import { FileUploadField } from '../components/FileUploadField';
import { formatDisplayDate, isSafeHttpUrl } from '../utils/formatters';

const CATEGORIES = ['Electronics', 'Documents', 'Accessories', 'Books', 'Keys', 'Wallet', 'Other'];

export const LostFoundPage = () => {
  const { user } = useAuth();
  const { lastDomainEvent } = useSocket();
  const { searchQuery = '' } = useOutletContext() || {};

  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterTab, setFilterTab] = useState('all');
  const [createOpen, setCreateOpen] = useState(false);
  const [matchBanner, setMatchBanner] = useState('');
  const [actionError, setActionError] = useState('');

  // Claim modal state
  const [claimItem, setClaimItem] = useState(null);
  const [claimProof, setClaimProof] = useState('');
  const [claimBusy, setClaimBusy] = useState(false);
  const [claimError, setClaimError] = useState('');

  // Form state
  const [type, setType] = useState('lost');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Electronics');
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [media, setMedia] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const isStaffOrAdmin = user?.role === 'staff' || user?.role === 'admin';
  const containerRef = usePageEntrance(items.length);

  const loadItems = useCallback(async () => {
    try {
      const params = {};
      if (filterTab === 'lost' || filterTab === 'found') params.type = filterTab;
      if (filterTab === 'mine') params.mine = true;
      if (searchQuery.trim()) params.search = searchQuery.trim();

      const { data } = await lostFoundApi.list(params);
      setItems(data.items);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [filterTab, searchQuery]);

  useEffect(() => {
    loadItems();
  }, [loadItems, lastDomainEvent]);

  async function handleCreate(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const { data } = await lostFoundApi.create({
        type,
        title,
        category,
        location,
        description,
        imageUrl: media?.url,
        imagePublicId: media?.publicId,
        attachmentType: media?.attachmentType || 'none',
      });
      setCreateOpen(false);
      setTitle('');
      setLocation('');
      setDescription('');
      setMedia(null);
      if (data.matchesFound > 0) {
        setMatchBanner(
          `Keyword matcher found ${data.matchesFound} potential opposite-type match(es) and notified the owner.`
        );
      }
      loadItems();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStatusUpdate(id, status) {
    setActionError('');
    try {
      await lostFoundApi.updateStatus(id, status);
      loadItems();
    } catch (err) {
      setActionError(extractErrorMessage(err));
    }
  }

  async function handleDelete(id) {
    setActionError('');
    try {
      await lostFoundApi.remove(id);
      setItems((prev) => prev.filter((item) => item._id !== id));
    } catch (err) {
      setActionError(extractErrorMessage(err));
    }
  }

  async function handleClaimSubmit(e) {
    e.preventDefault();
    if (!claimItem) return;
    setClaimError('');
    setClaimBusy(true);
    try {
      const { data } = await lostFoundApi.requestClaim(claimItem._id, claimProof.trim());
      setMatchBanner(data.message);
      setClaimItem(null);
      setClaimProof('');
      loadItems();
    } catch (err) {
      setClaimError(extractErrorMessage(err));
    } finally {
      setClaimBusy(false);
    }
  }

  async function handleVerifyClaim(id, decision) {
    setActionError('');
    try {
      const { data } = await lostFoundApi.verifyClaim(id, decision);
      setMatchBanner(data.message);
      loadItems();
    } catch (err) {
      setActionError(extractErrorMessage(err));
    }
  }

  return (
    <div ref={containerRef} className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-[#191919]">Lost &amp; Found Hub</h2>
          <p className="text-xs text-[#878787] mt-0.5">
            Report lost or found campus belongings. High-value and found item claims require Staff/Admin ownership proof verification.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#299D91] hover:bg-[#22857B] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>Post Lost / Found Item</span>
        </button>
      </div>

      {actionError && (
        <div className="p-3 rounded-lg bg-[#DC2626]/8 border border-[#DC2626]/20 text-xs font-medium text-[#DC2626]">
          {actionError}
        </div>
      )}

      {matchBanner && (
        <div className="bg-white border border-[#299D91]/40 rounded-xl px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs font-medium text-[#1E7E74]">
            <Sparkles className="w-4 h-4 shrink-0" />
            <span>{matchBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setMatchBanner('')}
            className="text-xs font-semibold text-[#878787] hover:text-[#191919] cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Filter Tabs */}
      <div className="bg-white rounded-xl border border-[#E8E8E8] px-5 py-3 flex flex-wrap items-center gap-4">
        {[
          { key: 'all', label: 'All Posts' },
          { key: 'lost', label: 'Lost Items' },
          { key: 'found', label: 'Found Items' },
          { key: 'mine', label: 'My Posts' },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setFilterTab(tab.key)}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              filterTab === tab.key
                ? 'bg-[#299D91] text-white'
                : 'text-[#525256] hover:bg-[#F4F5F7]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Items Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-56 bg-white rounded-xl border border-[#E8E8E8] animate-pulse" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="bg-white rounded-xl border border-[#E8E8E8] p-12 text-center">
          <p className="text-sm font-bold text-[#191919]">No lost or found items found</p>
          <p className="text-xs text-[#878787] mt-1">
            Post a lost or found report to notify campus members and trigger keyword matching.
          </p>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="mt-4 px-4 py-2 rounded-lg bg-[#299D91] text-white text-xs font-semibold cursor-pointer"
          >
            Post First Item
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {items.map((item) => {
            const isOwner = item.postedBy?._id === user?.id;
            const canManage = user?.role === 'admin' || isOwner;
            const canDirectReturn = isStaffOrAdmin || (!item.isHighValue && item.type !== 'found');
            const isClaimPending = item.claimStatus === 'pending_verification';
            const canRequestClaim =
              !isOwner &&
              item.status !== 'Returned' &&
              item.claimStatus !== 'verified' &&
              (!isClaimPending || item.claimant?._id === user?.id);

            return (
              <div
                key={item._id}
                data-animate="card"
                className="bg-white rounded-xl border border-[#E8E8E8] p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2 pb-3 border-b border-[#F4F5F7]">
                    <div>
                      <span className="text-xs font-bold uppercase tracking-wider text-[#299D91]">
                        {item.type === 'lost' ? 'Lost Item' : 'Found Item'} · {item.category}
                      </span>
                      <h3 className="text-base font-bold text-[#191919] mt-0.5">{item.title}</h3>
                    </div>
                    <StatusBadge status={item.status} />
                  </div>

                  {isSafeHttpUrl(item.imageUrl) && item.attachmentType === 'image' && (
                    <img
                      src={item.imageUrl}
                      alt={item.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-36 object-cover rounded-lg border border-[#E8E8E8]"
                    />
                  )}

                  {isSafeHttpUrl(item.imageUrl) && item.attachmentType === 'pdf' && (
                    <a
                      href={item.imageUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-2 p-2.5 rounded-lg bg-[#F4F5F7] text-xs font-semibold text-[#191919] hover:text-[#299D91]"
                    >
                      <FileText className="w-4 h-4 text-[#299D91]" />
                      <span>View Attached Document (PDF)</span>
                    </a>
                  )}

                  <p className="text-xs text-[#525256] leading-relaxed line-clamp-3">
                    {item.description}
                  </p>

                  <div className="flex flex-wrap items-center gap-3 text-xs text-[#878787]">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5" />
                      <span>{item.location}</span>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{formatDisplayDate(item.itemDate || item.createdAt)}</span>
                  </div>

                  {item.matchedWith && item.matchedWith.length > 0 && (
                    <div className="p-2.5 rounded-lg bg-[#0057A8]/[0.05] border border-[#0057A8]/15 text-xs text-[#0057A8]">
                      Matched with: <span className="font-semibold">{item.matchedWith[0].title}</span>
                    </div>
                  )}

                  {isClaimPending && (
                    <div className="p-3 rounded-lg bg-[#F59E0B]/10 border border-[#F59E0B]/25 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold uppercase tracking-wide text-[#B45309]">
                          Claim Verification Pending
                        </span>
                        {item.claimant?.name && (
                          <span className="text-[11px] text-[#525256]">By {item.claimant.name}</span>
                        )}
                      </div>
                      {item.claimProof && (
                        <p className="text-xs text-[#191919] bg-white/80 p-2 rounded border border-[#F59E0B]/20">
                          Proof: {item.claimProof}
                        </p>
                      )}
                      {isStaffOrAdmin && (
                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => handleVerifyClaim(item._id, 'approved')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#299D91] hover:bg-[#22857B] text-white text-[11px] font-semibold cursor-pointer"
                          >
                            <Check className="w-3 h-3" />
                            <span>Verify &amp; Return</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleVerifyClaim(item._id, 'rejected')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#DC2626]/30 text-[#DC2626] hover:bg-[#DC2626]/10 text-[11px] font-semibold cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                            <span>Reject</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {item.claimStatus === 'verified' && (
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#1E7E74]">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Ownership verified by Staff/Admin</span>
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-[#F4F5F7] flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs text-[#878787] truncate">
                      By {item.postedBy?.name || 'Member'}
                    </p>
                    {isStaffOrAdmin && item.postedBy?.email && (
                      <p className="text-[11px] text-[#878787] truncate">{item.postedBy.email}</p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {canRequestClaim && (
                      <button
                        type="button"
                        onClick={() => {
                          setClaimItem(item);
                          setClaimProof(item.claimant?._id === user?.id ? item.claimProof || '' : '');
                          setClaimError('');
                        }}
                        className="px-3 py-1.5 rounded-md border border-[#299D91] text-[#1E7E74] hover:bg-[#299D91]/10 text-xs font-semibold cursor-pointer"
                      >
                        {item.claimant?._id === user?.id ? 'Update Claim' : 'Request Claim'}
                      </button>
                    )}

                    {canManage && (
                      <>
                        {item.status !== 'Found' && item.status !== 'Returned' && (
                          <button
                            type="button"
                            onClick={() => handleStatusUpdate(item._id, 'Found')}
                            className="px-3 py-1.5 rounded-md bg-[#299D91] hover:bg-[#22857B] text-white text-xs font-semibold cursor-pointer"
                          >
                            Mark Found
                          </button>
                        )}
                        {item.status === 'Found' && canDirectReturn && (
                          <button
                            type="button"
                            onClick={() => handleStatusUpdate(item._id, 'Returned')}
                            className="px-3 py-1.5 rounded-md border border-[#E8E8E8] hover:border-[#299D91] text-[#191919] text-xs font-semibold cursor-pointer"
                          >
                            Mark Returned
                          </button>
                        )}
                        {(user?.role === 'admin' || isOwner) && (
                          <button
                            type="button"
                            onClick={() => handleDelete(item._id)}
                            aria-label="Delete item"
                            className="p-1.5 rounded-md text-[#878787] hover:text-[#DC2626] hover:bg-[#DC2626]/10 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Claim Verification Modal */}
      <Modal
        open={Boolean(claimItem)}
        onClose={() => setClaimItem(null)}
        title="Submit Ownership Proof"
        subtitle={
          claimItem
            ? `Describe private identifying details for "${claimItem.title}" so Staff or Admin can verify your claim.`
            : ''
        }
      >
        <form onSubmit={handleClaimSubmit} className="space-y-4">
          {claimError && (
            <div className="p-3 rounded-lg bg-[#DC2626]/8 border border-[#DC2626]/20 text-xs font-medium text-[#DC2626]">
              {claimError}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-[#191919] mb-1.5">
              Private Ownership Proof (Visible only to you, poster, and Staff/Admin)
            </label>
            <textarea
              required
              minLength={8}
              maxLength={1000}
              rows={4}
              value={claimProof}
              onChange={(e) => setClaimProof(e.target.value)}
              placeholder="Include serial number, lock-screen description, unique stickers, or exact contents..."
              className="w-full p-3 rounded-lg border border-[#D0D5DD] text-sm focus:outline-none focus:border-[#299D91]"
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setClaimItem(null)}
              className="px-4 py-2 rounded-lg border border-[#E8E8E8] text-xs font-semibold text-[#525256] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={claimBusy || claimProof.trim().length < 8}
              className="px-5 py-2 rounded-lg bg-[#299D91] hover:bg-[#22857B] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              {claimBusy ? 'Submitting...' : 'Submit Claim for Review'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Create Lost / Found Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Post Lost or Found Item"
        subtitle="Provide clear details so our keyword matcher can alert matching owners."
      >
        <form onSubmit={handleCreate} className="space-y-4">
          {error && (
            <div className="p-3 rounded-lg bg-[#DC2626]/8 border border-[#DC2626]/20 text-xs font-medium text-[#DC2626]">
              {error}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 p-1 bg-[#F4F5F7] rounded-lg">
            {['lost', 'found'].map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setType(t)}
                className={`py-2 rounded-md text-xs font-bold capitalize transition-colors cursor-pointer ${
                  type === t ? 'bg-[#299D91] text-white' : 'text-[#525256]'
                }`}
              >
                {t} Item
              </button>
            ))}
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#191919] mb-1.5">Item Title</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Black Dell Laptop Charger or Student ID Card"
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
              <label className="block text-xs font-semibold text-[#191919] mb-1.5">Campus Location</label>
              <input
                type="text"
                required
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Lab 3, Block A"
                className="w-full h-10 px-3.5 rounded-lg border border-[#D0D5DD] text-sm focus:outline-none focus:border-[#299D91]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#191919] mb-1.5">Description</label>
            <textarea
              required
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe identifying marks, brand, color, and time noticed..."
              className="w-full p-3 rounded-lg border border-[#D0D5DD] text-sm focus:outline-none focus:border-[#299D91]"
            />
          </div>

          <FileUploadField value={media} onChange={setMedia} />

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
              {submitting ? 'Submitting...' : 'Save Post'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
