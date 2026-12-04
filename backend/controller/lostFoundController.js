import LostFoundItem from '../model/LostFoundItem.js';
import Notification from '../model/Notification.js';
import User from '../model/User.js';
import { emitDomainUpdate, emitNotificationToUser } from '../config/socket.js';
import { extractKeywords, findKeywordMatches } from '../utils/keywordMatcher.js';
import { recordAuditLog } from '../utils/auditLogger.js';
import { assertEnum, assertSafeString, sanitizeUrl } from '../utils/validators.js';
import { sendTransactionalEmail } from '../utils/emailTemplates.js';

const CATEGORIES = ['Electronics', 'Documents', 'Accessories', 'Books', 'Keys', 'Wallet', 'Other'];
const STATUSES = ['Pending', 'Found', 'Matched', 'Returned'];
const HIGH_VALUE_CATEGORIES = new Set(['Electronics', 'Documents', 'Wallet', 'Keys']);

function sanitizePoster(person, canViewPii) {
  if (!person) return undefined;
  const base = {
    _id: person._id ? person._id.toString() : person.toString(),
    name: person.name || 'Campus Member',
    role: person.role || 'student',
    avatarUrl: person.avatarUrl || '',
  };
  if (canViewPii) {
    if (person.email) base.email = person.email;
    if (person.phone) base.phone = person.phone;
  }
  return base;
}

export function serializeLostFoundItem(rawItem, viewer) {
  const item = typeof rawItem.toObject === 'function' ? rawItem.toObject() : { ...rawItem };
  const viewerId = viewer?._id?.toString() || '';
  const isStaffOrAdmin = viewer?.role === 'staff' || viewer?.role === 'admin';
  const posterId = item.postedBy?._id?.toString() || item.postedBy?.toString() || '';
  const claimantId = item.claimant?._id?.toString() || item.claimant?.toString() || '';
  const isOwner = Boolean(viewerId && posterId === viewerId);
  const isClaimant = Boolean(viewerId && claimantId === viewerId);

  const canSeePosterPii = isStaffOrAdmin || isOwner;
  const canSeeProof = isStaffOrAdmin || isOwner || isClaimant;

  return {
    ...item,
    isHighValue: HIGH_VALUE_CATEGORIES.has(item.category),
    postedBy: sanitizePoster(item.postedBy, canSeePosterPii),
    claimant: item.claimant ? sanitizePoster(item.claimant, isStaffOrAdmin || isClaimant) : null,
    claimProof: canSeeProof ? item.claimProof || '' : '',
  };
}

export async function createLostFoundItem(req, res, next) {
  try {
    if (req.user.role === 'student') {
      const now = Date.now();
      const [recentMin, recentDay] = await Promise.all([
        LostFoundItem.countDocuments({
          postedBy: req.user._id,
          createdAt: { $gte: new Date(now - 60 * 1000) },
        }),
        LostFoundItem.countDocuments({
          postedBy: req.user._id,
          createdAt: { $gte: new Date(now - 24 * 60 * 60 * 1000) },
        }),
      ]);
      if (recentMin >= 2 || recentDay >= 5) {
        return res.status(429).json({
          message: 'Posting quota reached (max 2 posts per minute and 5 per day for students).',
        });
      }
    }

    const type = assertEnum(req.body.type, ['lost', 'found'], 'Type');
    const title = assertSafeString(req.body.title, 'Title', { required: true, maxLength: 140 });
    const description = assertSafeString(req.body.description, 'Description', { required: true, maxLength: 1500 });
    const category = req.body.category ? assertEnum(req.body.category, CATEGORIES, 'Category') : 'Other';
    const location = assertSafeString(req.body.location, 'Location', { maxLength: 140 }) || 'Main Campus';
    const imageUrl = sanitizeUrl(req.body.imageUrl);
    const imagePublicId = assertSafeString(req.body.imagePublicId, 'Image Public ID', { maxLength: 160 });
    const attachmentType = req.body.attachmentType
      ? assertEnum(req.body.attachmentType, ['image', 'pdf', 'none'], 'Attachment Type')
      : imageUrl
        ? 'image'
        : 'none';

    const keywords = extractKeywords(title, description, category, location);
    const oppositeType = type === 'lost' ? 'found' : 'lost';

    const candidates = await LostFoundItem.find({
      type: oppositeType,
      status: { $in: ['Pending', 'Matched'] },
    })
      .populate('postedBy', 'name email')
      .lean();

    const matches = findKeywordMatches(keywords, candidates);
    const matchedIds = matches.map((m) => m.candidate._id);

    const item = await LostFoundItem.create({
      type,
      title,
      description,
      category,
      location,
      itemDate: req.body.itemDate ? new Date(req.body.itemDate) : new Date(),
      keywords,
      imageUrl,
      imagePublicId,
      attachmentType,
      status: matchedIds.length > 0 ? 'Matched' : 'Pending',
      postedBy: req.user._id,
      matchedWith: matchedIds,
    });

    if (matchedIds.length > 0) {
      await LostFoundItem.updateMany(
        { _id: { $in: matchedIds } },
        { $addToSet: { matchedWith: item._id }, $set: { status: 'Matched' } }
      );

      for (const match of matches) {
        const ownerId = match.candidate.postedBy?._id || match.candidate.postedBy;
        if (ownerId && ownerId.toString() !== req.user._id.toString()) {
          const notif = await Notification.create({
            recipient: ownerId,
            title: 'Potential Lost & Found Match',
            message: `A newly posted ${type} item "${title}" matched keywords (${match.matchedKeywords.slice(0, 3).join(', ')}) with your post "${match.candidate.title}".`,
            type: 'lost_found_match',
            relatedModel: 'LostFoundItem',
            relatedId: item._id,
          });
          emitNotificationToUser(ownerId, notif);

          if (match.candidate.postedBy?.email) {
            void sendTransactionalEmail({
              to: match.candidate.postedBy.email,
              subject: `Potential Match Found: ${match.candidate.title}`,
              heading: 'Lost & Found Keyword Match',
              bodyLines: [
                `A ${type} item titled "${title}" at ${location} matches keywords from your post "${match.candidate.title}".`,
                'Sign in to CampusGrid to review the item details and coordinate via live chat.',
              ],
            }).catch(() => {});
          }
        }
      }
    }

    const populated = await LostFoundItem.findById(item._id)
      .populate('postedBy', 'name email phone role avatarUrl')
      .populate('matchedWith', 'title type status location');

    emitDomainUpdate('lostfound:created', { id: item._id.toString() });

    return res.status(201).json({
      item: serializeLostFoundItem(populated, req.user),
      matchesFound: matchedIds.length,
    });
  } catch (err) {
    return next(err);
  }
}

export async function getLostFoundItems(req, res, next) {
  try {
    const query = {};
    if (req.query.type && ['lost', 'found'].includes(req.query.type)) {
      query.type = req.query.type;
    }
    if (req.query.status && STATUSES.includes(req.query.status)) {
      query.status = req.query.status;
    }
    if (req.query.category && CATEGORIES.includes(req.query.category)) {
      query.category = req.query.category;
    }
    if (req.query.mine === 'true') {
      query.postedBy = req.user._id;
    }
    if (typeof req.query.search === 'string' && req.query.search.trim()) {
      const regex = new RegExp(req.query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      query.$or = [{ title: regex }, { description: regex }, { location: regex }];
    }

    const items = await LostFoundItem.find(query)
      .populate('postedBy', 'name email phone role avatarUrl')
      .populate('claimant', 'name email role avatarUrl')
      .populate('matchedWith', 'title type status location')
      .sort({ createdAt: -1 })
      .lean();

    return res.json({
      items: items.map((item) => serializeLostFoundItem(item, req.user)),
    });
  } catch (err) {
    return next(err);
  }
}

export async function requestLostFoundClaim(req, res, next) {
  try {
    const item = await LostFoundItem.findById(req.params.id).populate('postedBy', 'name email role');
    if (!item) {
      return res.status(404).json({ message: 'Lost & Found item not found.' });
    }
    if (item.status === 'Returned' || item.claimStatus === 'verified') {
      return res.status(400).json({ message: 'This item has already been verified and returned.' });
    }
    if (item.postedBy?._id?.toString() === req.user._id.toString()) {
      return res.status(400).json({ message: 'You cannot submit a third-party claim on your own post.' });
    }
    if (item.claimStatus === 'pending_verification' && item.claimant?.toString() !== req.user._id.toString()) {
      return res.status(409).json({
        message: 'A claim verification request is already pending staff review for this item.',
      });
    }

    const proof = assertSafeString(req.body.proof, 'Ownership Proof', { required: true, maxLength: 1000 });
    if (proof.length < 8) {
      return res.status(400).json({
        message: 'Please provide specific ownership details (serial number, marks, or contents; at least 8 characters).',
      });
    }

    item.claimStatus = 'pending_verification';
    item.claimant = req.user._id;
    item.claimProof = proof;
    item.claimRequestedAt = new Date();
    await item.save();

    const reviewers = await User.find({
      role: { $in: ['staff', 'admin'] },
      isActive: { $ne: false },
    }).select('_id');

    const notifyTargets = new Set(reviewers.map((r) => r._id.toString()));
    if (item.postedBy?._id) notifyTargets.add(item.postedBy._id.toString());

    for (const targetId of notifyTargets) {
      const notif = await Notification.create({
        recipient: targetId,
        title: 'Lost & Found Claim Submitted',
        message: `${req.user.name} submitted ownership proof to claim "${item.title}". Staff/Admin review required.`,
        type: 'lost_found_status',
        relatedModel: 'LostFoundItem',
        relatedId: item._id,
      });
      emitNotificationToUser(targetId, notif);
    }

    const populated = await LostFoundItem.findById(item._id)
      .populate('postedBy', 'name email phone role avatarUrl')
      .populate('claimant', 'name email role avatarUrl')
      .populate('matchedWith', 'title type status location');

    emitDomainUpdate('lostfound:updated', { id: item._id.toString() });

    return res.json({
      message: 'Claim submitted. Awaiting Staff or Admin verification of your ownership proof.',
      item: serializeLostFoundItem(populated, req.user),
    });
  } catch (err) {
    return next(err);
  }
}

export async function verifyLostFoundClaim(req, res, next) {
  try {
    const decision = assertEnum(req.body.decision, ['approved', 'rejected'], 'Claim Decision');
    const resolvedNote = assertSafeString(req.body.resolvedNote, 'Verification Note', { maxLength: 500 });

    const item = await LostFoundItem.findById(req.params.id)
      .populate('postedBy', 'name email role')
      .populate('claimant', 'name email role');
    if (!item) {
      return res.status(404).json({ message: 'Lost & Found item not found.' });
    }

    if (decision === 'approved') {
      item.claimStatus = 'verified';
      item.status = 'Returned';
      item.claimedByStaff = req.user._id;
      item.claimVerifiedAt = new Date();
      if (resolvedNote) item.resolvedNote = resolvedNote;
    } else {
      item.claimStatus = 'rejected';
      if (resolvedNote) item.resolvedNote = resolvedNote;
    }
    await item.save();

    const notifyUsers = [item.postedBy?._id, item.claimant?._id].filter(Boolean);
    for (const uid of notifyUsers) {
      const notif = await Notification.create({
        recipient: uid,
        title: decision === 'approved' ? 'Claim Verified & Item Returned' : 'Claim Verification Rejected',
        message:
          decision === 'approved'
            ? `${req.user.name} verified ownership for "${item.title}" and marked it Returned.`
            : `Claim verification for "${item.title}" was declined. ${resolvedNote || ''}`.trim(),
        type: 'lost_found_status',
        relatedModel: 'LostFoundItem',
        relatedId: item._id,
      });
      emitNotificationToUser(uid, notif);
    }

    await recordAuditLog({
      req,
      action: 'LOSTFOUND_CLAIM_VERIFIED',
      targetType: 'LostFoundItem',
      targetId: item._id,
      targetLabel: item.title,
      details: `Claim ${decision} by ${req.user.role} (${req.user.name}).`,
    });

    const populated = await LostFoundItem.findById(item._id)
      .populate('postedBy', 'name email phone role avatarUrl')
      .populate('claimant', 'name email role avatarUrl')
      .populate('matchedWith', 'title type status location');

    emitDomainUpdate('lostfound:updated', { id: item._id.toString() });

    return res.json({
      message:
        decision === 'approved'
          ? 'Claim verified and item marked as Returned.'
          : 'Claim request rejected.',
      item: serializeLostFoundItem(populated, req.user),
    });
  } catch (err) {
    return next(err);
  }
}

export async function updateLostFoundStatus(req, res, next) {
  try {
    const item = await LostFoundItem.findById(req.params.id).populate('postedBy', 'name email role');
    if (!item) {
      return res.status(404).json({ message: 'Lost & Found item not found.' });
    }

    const isOwner = item.postedBy?._id?.toString() === req.user._id.toString();
    const isStaffOrAdmin = req.user.role === 'staff' || req.user.role === 'admin';
    if (!isOwner && !isStaffOrAdmin) {
      return res.status(403).json({ message: 'Only the post owner, staff, or an admin can update this item status.' });
    }

    const status = assertEnum(req.body.status, STATUSES, 'Status');
    const resolvedNote = assertSafeString(req.body.resolvedNote, 'Resolution Note', { maxLength: 500 });

    if (
      status === 'Returned' &&
      !isStaffOrAdmin &&
      (HIGH_VALUE_CATEGORIES.has(item.category) || item.type === 'found')
    ) {
      return res.status(403).json({
        message: 'High-value and found item claims require Staff or Admin verification with ownership proof.',
      });
    }

    item.status = status;
    if (resolvedNote !== undefined) item.resolvedNote = resolvedNote;
    if (status === 'Returned' && isStaffOrAdmin) {
      item.claimStatus = 'verified';
      item.claimedByStaff = req.user._id;
      item.claimVerifiedAt = new Date();
    }
    await item.save();

    if (!isOwner && item.postedBy?._id) {
      const notif = await Notification.create({
        recipient: item.postedBy._id,
        title: 'Lost & Found Status Updated',
        message: `Your item "${item.title}" is now marked as ${status}.`,
        type: 'lost_found_status',
        relatedModel: 'LostFoundItem',
        relatedId: item._id,
      });
      emitNotificationToUser(item.postedBy._id, notif);
    }

    if (isStaffOrAdmin) {
      await recordAuditLog({
        req,
        action: 'LOSTFOUND_STATUS_UPDATED',
        targetType: 'LostFoundItem',
        targetId: item._id,
        targetLabel: item.title,
        details: `Item status updated to ${status}.`,
      });
    }

    const populated = await LostFoundItem.findById(item._id)
      .populate('postedBy', 'name email phone role avatarUrl')
      .populate('claimant', 'name email role avatarUrl')
      .populate('matchedWith', 'title type status location');

    emitDomainUpdate('lostfound:updated', { id: item._id.toString() });

    return res.json({ item: serializeLostFoundItem(populated, req.user) });
  } catch (err) {
    return next(err);
  }
}

export async function deleteLostFoundItem(req, res, next) {
  try {
    const item = await LostFoundItem.findById(req.params.id);
    if (!item) {
      return res.status(404).json({ message: 'Lost & Found item not found.' });
    }

    const isOwner = item.postedBy.toString() === req.user._id.toString();
    if (!isOwner && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Not authorized to delete this item.' });
    }

    const title = item.title;
    await item.deleteOne();
    emitDomainUpdate('lostfound:deleted', { id: req.params.id });

    if (req.user.role === 'admin') {
      await recordAuditLog({
        req,
        action: 'LOSTFOUND_DELETED',
        targetType: 'LostFoundItem',
        targetId: req.params.id,
        targetLabel: title,
        details: 'Lost & Found post removed by administrator.',
      });
    }

    return res.json({ message: 'Item deleted successfully.' });
  } catch (err) {
    return next(err);
  }
}
