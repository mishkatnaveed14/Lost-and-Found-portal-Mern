import User from '../model/User.js';
import Notification from '../model/Notification.js';
import Volunteer from '../model/Volunteer.js';
import Complaint from '../model/Complaint.js';
import LostFoundItem from '../model/LostFoundItem.js';
import Message from '../model/Message.js';
import AuditLog from '../model/AuditLog.js';
import { emitDomainUpdate, emitNotificationToUser, revokeUserSession } from '../config/socket.js';
import { sendTransactionalEmail } from '../utils/emailTemplates.js';
import { recordAuditLog } from '../utils/auditLogger.js';
import { assertEnum, assertSafeString } from '../utils/validators.js';

function formatAdminUser(u) {
  return {
    id: u._id.toString(),
    name: u.name,
    username: u.username,
    email: u.email,
    phone: u.phone || '',
    department: u.department || 'Mass IT Campus',
    role: u.role,
    staffRequestStatus: u.staffRequestStatus || 'none',
    isVerified: Boolean(u.isVerified),
    isSuspended: Boolean(u.isSuspended),
    suspendedAt: u.suspendedAt || null,
    suspendedReason: u.suspendedReason || '',
    chatBanned: Boolean(u.chatBanned),
    chatMutedUntil: u.chatMutedUntil || null,
    chatModerationReason: u.chatModerationReason || '',
    avatarUrl: u.avatarUrl || '',
    lastSeen: u.lastSeen,
    createdAt: u.createdAt,
  };
}

export async function listUsers(req, res, next) {
  try {
    const users = await User.find({ isActive: { $ne: false } })
      .select(
        '_id name username email phone department role staffRequestStatus isVerified isSuspended suspendedAt suspendedReason chatBanned chatMutedUntil chatModerationReason avatarUrl lastSeen createdAt'
      )
      .sort({ createdAt: -1 })
      .lean();

    return res.json({
      users: users.map(formatAdminUser),
    });
  } catch (err) {
    return next(err);
  }
}

export async function listChatDirectory(req, res, next) {
  try {
    const users = await User.find({
      _id: { $ne: req.user._id },
      isActive: { $ne: false },
      isSuspended: { $ne: true },
      isVerified: { $ne: false },
    })
      .select('_id name username role department avatarUrl lastSeen chatBanned chatMutedUntil')
      .sort({ name: 1 })
      .lean();

    return res.json({
      users: users.map((u) => ({
        id: u._id.toString(),
        name: u.name,
        username: u.username,
        role: u.role,
        department: u.department || 'Mass IT Campus',
        avatarUrl: u.avatarUrl || '',
        lastSeen: u.lastSeen,
        ...(req.user.role === 'admin' || req.user.role === 'staff'
          ? {
              chatBanned: Boolean(u.chatBanned),
              chatMutedUntil: u.chatMutedUntil || null,
            }
          : {}),
      })),
    });
  } catch (err) {
    return next(err);
  }
}

export async function updateUserRole(req, res, next) {
  try {
    if (req.params.id === req.user._id.toString()) {
      return res.status(400).json({ message: 'You cannot change your own administrator role.' });
    }
    const role = assertEnum(req.body.role, ['student', 'staff', 'admin'], 'Role');
    const target = await User.findById(req.params.id).select('+refreshTokenHashes');
    if (!target || target.isActive === false) {
      return res.status(404).json({ message: 'User not found.' });
    }

    const previousRole = target.role;
    target.role = role;
    if (role === 'staff' && target.staffRequestStatus === 'pending') {
      target.staffRequestStatus = 'approved';
    }
    target.tokenVersion = (target.tokenVersion || 0) + 1;
    target.refreshTokenHashes = [];
    await target.save();

    if (previousRole !== role) {
      revokeUserSession(
        target._id.toString(),
        `Your account role changed to ${role}. Please sign in again.`
      );
    }
    emitDomainUpdate('user:updated', { id: target._id.toString() });

    await recordAuditLog({
      req,
      action: 'USER_ROLE_CHANGED',
      targetType: 'User',
      targetId: target._id,
      targetLabel: `${target.name} (${target.email})`,
      details: `Role changed from ${previousRole} to ${role}; older tokens invalidated.`,
    });

    return res.json({
      message: `Updated ${target.name}'s role to ${role} and invalidated older sessions.`,
      user: formatAdminUser(target),
    });
  } catch (err) {
    return next(err);
  }
}

export async function reviewStaffRequest(req, res, next) {
  try {
    const decision = assertEnum(req.body.decision, ['approved', 'declined'], 'Decision');
    const target = await User.findById(req.params.id).select('+refreshTokenHashes');
    if (!target || target.isActive === false) {
      return res.status(404).json({ message: 'User not found.' });
    }

    target.staffRequestStatus = decision;
    if (decision === 'approved') {
      target.role = 'staff';
      target.isVerified = true;
      target.tokenVersion = (target.tokenVersion || 0) + 1;
      target.refreshTokenHashes = [];
    } else if (target.role === 'staff') {
      target.role = 'student';
      target.tokenVersion = (target.tokenVersion || 0) + 1;
      target.refreshTokenHashes = [];
    }
    await target.save();

    const notif = await Notification.create({
      recipient: target._id,
      title: decision === 'approved' ? 'Staff Role Approved' : 'Staff Request Declined',
      message:
        decision === 'approved'
          ? 'An administrator approved your Staff access request. Please sign in again to activate Staff privileges.'
          : 'Your request for Staff access was declined. Your account remains active with Student access.',
      type: 'system',
      relatedId: target._id,
      relatedModel: 'User',
    });
    emitNotificationToUser(target._id, notif);
    if (decision === 'approved') {
      revokeUserSession(target._id.toString(), 'Staff role approved. Please sign in again.');
    }
    emitDomainUpdate('user:updated', { id: target._id.toString() });

    void sendTransactionalEmail({
      to: target.email,
      subject: decision === 'approved' ? 'CampusGrid Staff Access Approved' : 'CampusGrid Staff Request Update',
      heading: decision === 'approved' ? 'Staff Access Granted' : 'Staff Request Declined',
      bodyLines: [
        decision === 'approved'
          ? 'An administrator has approved your request for Staff/Faculty privileges on CampusGrid.'
          : 'Your request for Staff privileges was declined by an administrator. You continue to have full Student access.',
      ],
    }).catch(() => {});

    await recordAuditLog({
      req,
      action: 'USER_STAFF_REVIEWED',
      targetType: 'User',
      targetId: target._id,
      targetLabel: `${target.name} (${target.email})`,
      details: `Staff request ${decision}.`,
    });

    return res.json({
      message:
        decision === 'approved'
          ? `${target.name} has been promoted to Staff.`
          : `Staff request for ${target.name} has been declined.`,
      user: formatAdminUser(target),
    });
  } catch (err) {
    return next(err);
  }
}

export async function verifyUserByAdmin(req, res, next) {
  try {
    const target = await User.findById(req.params.id);
    if (!target || target.isActive === false) {
      return res.status(404).json({ message: 'User not found.' });
    }

    target.isVerified = true;
    target.emailVerificationOtpHash = undefined;
    target.emailVerificationOtpExpires = undefined;
    target.emailVerificationAttempts = 0;
    await target.save({ validateBeforeSave: false });

    emitDomainUpdate('user:updated', { id: target._id.toString() });

    await recordAuditLog({
      req,
      action: 'USER_VERIFIED',
      targetType: 'User',
      targetId: target._id,
      targetLabel: `${target.name} (${target.email})`,
      details: 'Email verified manually by administrator.',
    });

    return res.json({
      message: `${target.name}'s email has been marked as verified.`,
    });
  } catch (err) {
    return next(err);
  }
}

export async function toggleUserSuspension(req, res, next) {
  try {
    const targetId = req.params.id;
    if (targetId === req.user._id.toString()) {
      return res.status(400).json({ message: 'You cannot suspend your own administrator account.' });
    }

    const target = await User.findById(targetId).select('+refreshTokenHashes');
    if (!target || target.isActive === false) {
      return res.status(404).json({ message: 'User not found.' });
    }

    const nextSuspended =
      typeof req.body.suspended === 'boolean' ? req.body.suspended : !Boolean(target.isSuspended);
    const reason = assertSafeString(req.body.reason, 'Suspension Reason', { maxLength: 300 });

    target.isSuspended = nextSuspended;
    target.suspendedAt = nextSuspended ? new Date() : null;
    target.suspendedReason = nextSuspended ? reason || 'Suspended by campus administration.' : '';

    if (nextSuspended) {
      target.tokenVersion = (target.tokenVersion || 0) + 1;
      target.refreshTokenHashes = [];
    }
    await target.save({ validateBeforeSave: false });

    if (nextSuspended) {
      revokeUserSession(
        target._id.toString(),
        target.suspendedReason
          ? `Account suspended: ${target.suspendedReason}`
          : 'Your account has been suspended by an administrator.'
      );
    }
    emitDomainUpdate('user:updated', { id: target._id.toString() });

    await recordAuditLog({
      req,
      action: nextSuspended ? 'USER_SUSPENDED' : 'USER_UNSUSPENDED',
      targetType: 'User',
      targetId: target._id,
      targetLabel: `${target.name} (${target.email})`,
      details: nextSuspended
        ? `Account suspended (records preserved). ${target.suspendedReason}`
        : 'Account suspension lifted.',
    });

    return res.json({
      message: nextSuspended
        ? `${target.name}'s account has been suspended. History was preserved.`
        : `${target.name}'s account has been reactivated.`,
      user: formatAdminUser(target),
    });
  } catch (err) {
    return next(err);
  }
}

export async function moderateChatUser(req, res, next) {
  try {
    const targetId = req.params.id;
    if (targetId === req.user._id.toString()) {
      return res.status(400).json({ message: 'You cannot moderate your own chat access.' });
    }

    const mode = assertEnum(req.body.mode, ['active', 'mute', 'ban'], 'Moderation Mode');
    const reason = assertSafeString(req.body.reason, 'Moderation Reason', { maxLength: 300 });
    const rawDuration = Number(req.body.durationMinutes || 60);
    const durationMinutes = Number.isFinite(rawDuration)
      ? Math.min(Math.max(5, Math.round(rawDuration)), 10080)
      : 60;

    const target = await User.findById(targetId);
    if (!target || target.isActive === false) {
      return res.status(404).json({ message: 'User not found.' });
    }
    if (target.role === 'admin') {
      return res.status(403).json({ message: 'Administrator chat access cannot be restricted.' });
    }
    if (req.user.role === 'staff' && target.role !== 'student') {
      return res.status(403).json({ message: 'Staff moderators can only mute or ban student accounts.' });
    }

    if (mode === 'active') {
      target.chatBanned = false;
      target.chatMutedUntil = null;
      target.chatModerationReason = '';
    } else if (mode === 'mute') {
      target.chatBanned = false;
      target.chatMutedUntil = new Date(Date.now() + durationMinutes * 60 * 1000);
      target.chatModerationReason = reason || `Muted in campus chat for ${durationMinutes} minutes.`;
    } else {
      target.chatBanned = true;
      target.chatMutedUntil = null;
      target.chatModerationReason = reason || 'Banned from campus-wide chat channels.';
    }

    await target.save({ validateBeforeSave: false });

    const notif = await Notification.create({
      recipient: target._id,
      title: 'Campus Chat Moderation Update',
      message:
        mode === 'active'
          ? 'Your campus chat privileges have been restored.'
          : mode === 'mute'
            ? `You were muted from campus-wide chat for ${durationMinutes} minute(s).`
            : 'You have been banned from campus-wide chat channels by a moderator.',
      type: 'system',
      relatedId: target._id,
      relatedModel: 'User',
    });
    emitNotificationToUser(target._id, notif);
    emitDomainUpdate('user:updated', { id: target._id.toString() });

    await recordAuditLog({
      req,
      action: 'USER_CHAT_MODERATED',
      targetType: 'Chat',
      targetId: target._id,
      targetLabel: `${target.name} (${target.email})`,
      details:
        mode === 'active'
          ? 'Chat privileges restored.'
          : mode === 'mute'
            ? `Muted in campus chat for ${durationMinutes}m. ${target.chatModerationReason}`
            : `Banned from campus-wide chat channels. ${target.chatModerationReason}`,
    });

    return res.json({
      message:
        mode === 'active'
          ? `Restored chat access for ${target.name}.`
          : mode === 'mute'
            ? `Muted ${target.name} for ${durationMinutes} minute(s).`
            : `Banned ${target.name} from campus-wide chat channels.`,
      user: formatAdminUser(target),
    });
  } catch (err) {
    return next(err);
  }
}

export async function deleteUser(req, res, next) {
  try {
    const targetId = req.params.id;
    if (targetId === req.user._id.toString()) {
      return res.status(400).json({ message: 'You cannot delete your own administrator account.' });
    }

    const target = await User.findById(targetId);
    if (!target) {
      return res.status(404).json({ message: 'User not found.' });
    }

    const targetSummary = `${target.name} (${target.email} · ${target.role})`;

    await Promise.all([
      Notification.deleteMany({ recipient: target._id }),
      Volunteer.deleteMany({ user: target._id }),
      Complaint.deleteMany({ submittedBy: target._id }),
      LostFoundItem.deleteMany({ postedBy: target._id }),
      Message.deleteMany({ $or: [{ sender: target._id }, { recipient: target._id }] }),
      User.findByIdAndDelete(target._id),
    ]);

    revokeUserSession(target._id.toString(), 'Your account has been permanently removed by an administrator.');
    emitDomainUpdate('user:deleted', { id: target._id.toString() });

    await recordAuditLog({
      req,
      action: 'USER_DELETED',
      targetType: 'User',
      targetId: target._id,
      targetLabel: targetSummary,
      details: 'Account and associated records permanently deleted.',
    });

    return res.json({
      message: `${target.name}'s account and sessions have been permanently removed.`,
    });
  } catch (err) {
    return next(err);
  }
}

export async function listAuditLogs(req, res, next) {
  try {
    const query = {};
    if (typeof req.query.action === 'string' && req.query.action.trim()) {
      query.action = req.query.action.trim();
    }
    if (typeof req.query.search === 'string' && req.query.search.trim()) {
      const regex = new RegExp(req.query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      query.$or = [{ actorName: regex }, { targetLabel: regex }, { details: regex }, { action: regex }];
    }

    const logs = await AuditLog.find(query).sort({ createdAt: -1 }).limit(150).lean();
    return res.json({
      logs: logs.map((l) => ({
        id: l._id.toString(),
        actorName: l.actorName,
        actorEmail: l.actorEmail,
        actorRole: l.actorRole,
        action: l.action,
        targetType: l.targetType,
        targetId: l.targetId,
        targetLabel: l.targetLabel,
        details: l.details,
        createdAt: l.createdAt,
      })),
    });
  } catch (err) {
    return next(err);
  }
}
