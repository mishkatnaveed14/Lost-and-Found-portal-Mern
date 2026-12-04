import Complaint from '../model/Complaint.js';
import Notification from '../model/Notification.js';
import User from '../model/User.js';
import { emitDomainUpdate, emitNotificationToUser, emitToAdmins } from '../config/socket.js';
import { assertEnum, assertSafeString, sanitizeUrl } from '../utils/validators.js';
import { sendTransactionalEmail } from '../utils/emailTemplates.js';
import { recordAuditLog } from '../utils/auditLogger.js';
import { buildSignedEvidenceUrl } from '../utils/fileSecurity.js';

const CATEGORIES = ['Internet', 'Electricity', 'Water', 'Maintenance', 'Cleanliness', 'Security', 'Other'];
const PRIORITIES = ['Low', 'Medium', 'High'];
const STATUSES = ['Submitted', 'In Progress', 'Resolved'];

function buildFallbackTimeline(c) {
  const entries = [
    {
      _id: `legacy-created-${c._id || 'ticket'}`,
      action: 'CREATED',
      status: 'Submitted',
      note: `Ticket submitted (${c.priority || 'Medium'} priority) in ${c.location || 'Main Campus'}.`,
      actorName: c.submittedBy?.name || 'Member',
      actorRole: c.submittedBy?.role || 'student',
      createdAt: c.createdAt,
    },
  ];
  if (c.status && c.status !== 'Submitted') {
    entries.push({
      _id: `legacy-status-${c._id || 'ticket'}`,
      action: 'STATUS_UPDATED',
      status: c.status,
      note: c.adminNotes || `Ticket marked as ${c.status}.`,
      actorName: c.assignedTo?.name || 'Coordinator',
      actorRole: 'admin',
      createdAt: c.resolvedAt || c.updatedAt || c.createdAt,
    });
  }
  return entries;
}

function serializeComplaint(rawComplaint, viewer) {
  const c = typeof rawComplaint.toObject === 'function' ? rawComplaint.toObject() : { ...rawComplaint };
  if (c.attachmentPublicId && c.attachmentPublicId.startsWith('private:')) {
    c.attachmentUrl = buildSignedEvidenceUrl({
      assetRef: c.attachmentPublicId,
      viewerId: viewer?._id?.toString() || '',
      ttlSeconds: 900,
    });
  }
  if (!Array.isArray(c.timeline) || c.timeline.length === 0) {
    c.timeline = buildFallbackTimeline(c);
  }
  return c;
}

export async function createComplaint(req, res, next) {
  try {
    if (req.user.role === 'student') {
      const now = Date.now();
      const [recentMin, recentDay] = await Promise.all([
        Complaint.countDocuments({
          submittedBy: req.user._id,
          createdAt: { $gte: new Date(now - 60 * 1000) },
        }),
        Complaint.countDocuments({
          submittedBy: req.user._id,
          createdAt: { $gte: new Date(now - 24 * 60 * 60 * 1000) },
        }),
      ]);
      if (recentMin >= 2 || recentDay >= 5) {
        return res.status(429).json({
          message: 'Complaint quota reached (max 2 complaints per minute and 5 per day for students).',
        });
      }
    }

    const title = assertSafeString(req.body.title, 'Title', { required: true, maxLength: 160 });
    const category = assertEnum(req.body.category, CATEGORIES, 'Category');
    const description = assertSafeString(req.body.description, 'Description', { required: true, maxLength: 2000 });
    const location = assertSafeString(req.body.location, 'Location', { maxLength: 140 }) || 'Main Campus';
    const priority = req.body.priority ? assertEnum(req.body.priority, PRIORITIES, 'Priority') : 'Medium';
    const attachmentPublicId = assertSafeString(req.body.attachmentPublicId, 'Attachment Public ID', { maxLength: 260 });
    const attachmentUrl = attachmentPublicId.startsWith('private:')
      ? ''
      : sanitizeUrl(req.body.attachmentUrl);
    const attachmentType = req.body.attachmentType
      ? assertEnum(req.body.attachmentType, ['image', 'pdf', 'none'], 'Attachment Type')
      : attachmentUrl || attachmentPublicId
        ? 'image'
        : 'none';

    const complaint = await Complaint.create({
      title,
      category,
      description,
      location,
      priority,
      attachmentUrl,
      attachmentPublicId,
      attachmentType,
      submittedBy: req.user._id,
      timeline: [
        {
          action: 'CREATED',
          status: 'Submitted',
          note: `Ticket submitted (${priority} priority) in ${location}.`,
          actor: req.user._id,
          actorName: req.user.name || 'Member',
          actorRole: req.user.role || 'student',
          createdAt: new Date(),
        },
      ],
    });

    const populated = await Complaint.findById(complaint._id).populate('submittedBy', 'name email role avatarUrl');

    // Notify admins in real time
    const admins = await User.find({ role: 'admin', isActive: { $ne: false } }).select('_id');
    for (const admin of admins) {
      if (admin._id.toString() !== req.user._id.toString()) {
        const notif = await Notification.create({
          recipient: admin._id,
          title: `New ${category} Complaint`,
          message: `${req.user.name} submitted "${title}" (${priority} priority).`,
          type: 'complaint_status',
          relatedModel: 'Complaint',
          relatedId: complaint._id,
        });
        emitNotificationToUser(admin._id, notif);
      }
    }

    emitToAdmins('complaint:created', { id: complaint._id.toString() });
    emitDomainUpdate('complaint:created', { id: complaint._id.toString() });

    return res.status(201).json({ complaint: serializeComplaint(populated, req.user) });
  } catch (err) {
    return next(err);
  }
}

export async function getComplaints(req, res, next) {
  try {
    const query = {};
    if (req.user.role !== 'admin') {
      query.submittedBy = req.user._id;
    }

    if (req.query.status && STATUSES.includes(req.query.status)) {
      query.status = req.query.status;
    }
    if (req.query.category && CATEGORIES.includes(req.query.category)) {
      query.category = req.query.category;
    }
    if (typeof req.query.search === 'string' && req.query.search.trim()) {
      const regex = new RegExp(req.query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      query.$or = [{ title: regex }, { description: regex }, { location: regex }];
    }

    const complaints = await Complaint.find(query)
      .populate('submittedBy', 'name email role avatarUrl')
      .populate('assignedTo', 'name email')
      .sort({ createdAt: -1 })
      .lean();

    return res.json({
      complaints: complaints.map((c) => serializeComplaint(c, req.user)),
    });
  } catch (err) {
    return next(err);
  }
}

export async function updateComplaintStatus(req, res, next) {
  try {
    const complaint = await Complaint.findById(req.params.id).populate('submittedBy', 'name email');
    if (!complaint) {
      return res.status(404).json({ message: 'Complaint not found.' });
    }

    const prevStatus = complaint.status;
    const status = assertEnum(req.body.status, STATUSES, 'Status');
    const hasNotesField = req.body.adminNotes !== undefined;
    const adminNotes = hasNotesField
      ? assertSafeString(req.body.adminNotes, 'Admin Notes', { maxLength: 1000 })
      : undefined;

    complaint.status = status;
    if (hasNotesField) complaint.adminNotes = adminNotes;
    complaint.assignedTo = req.user._id;
    if (status === 'Resolved') {
      complaint.resolvedAt = complaint.resolvedAt || new Date();
    } else {
      complaint.resolvedAt = null;
    }

    const actionType = prevStatus !== status ? 'STATUS_UPDATED' : 'NOTE_ADDED';
    const timelineNote =
      adminNotes && adminNotes.trim()
        ? adminNotes.trim()
        : prevStatus !== status
          ? `Status moved from ${prevStatus} to ${status}.`
          : 'Coordinator updated ticket notes.';

    if (!Array.isArray(complaint.timeline) || complaint.timeline.length === 0) {
      complaint.timeline = buildFallbackTimeline({
        ...complaint.toObject(),
        status: prevStatus,
      });
    }
    complaint.timeline.push({
      action: actionType,
      status,
      note: timelineNote,
      actor: req.user._id,
      actorName: req.user.name || 'Coordinator',
      actorRole: req.user.role || 'admin',
      createdAt: new Date(),
    });

    await complaint.save();

    if (complaint.submittedBy?._id) {
      const notif = await Notification.create({
        recipient: complaint.submittedBy._id,
        title: 'Complaint Status Updated',
        message: `Your ${complaint.category} complaint "${complaint.title}" is now ${status}.`,
        type: 'complaint_status',
        relatedModel: 'Complaint',
        relatedId: complaint._id,
      });
      emitNotificationToUser(complaint.submittedBy._id, notif);

      if (complaint.submittedBy.email) {
        void sendTransactionalEmail({
          to: complaint.submittedBy.email,
          subject: `Complaint Update: ${complaint.title} [${status}]`,
          heading: 'Complaint Status Updated',
          bodyLines: [
            `Your ${complaint.category} complaint "${complaint.title}" has been updated to: ${status}.`,
            adminNotes ? `Coordinator note: ${adminNotes}` : 'Thank you for helping us keep the campus running smoothly.',
          ],
        }).catch(() => {});
      }
    }

    await recordAuditLog({
      req,
      action: 'COMPLAINT_STATUS_UPDATED',
      targetType: 'Complaint',
      targetId: complaint._id,
      targetLabel: complaint.title,
      details: `Complaint status set to ${status}${adminNotes ? ` · Note: ${adminNotes}` : ''}.`,
    });

    const populated = await Complaint.findById(complaint._id)
      .populate('submittedBy', 'name email role avatarUrl')
      .populate('assignedTo', 'name email');

    emitDomainUpdate('complaint:updated', { id: complaint._id.toString() });

    return res.json({ complaint: serializeComplaint(populated, req.user) });
  } catch (err) {
    return next(err);
  }
}

export async function deleteComplaint(req, res, next) {
  try {
    const complaint = await Complaint.findById(req.params.id);
    if (!complaint) {
      return res.status(404).json({ message: 'Complaint not found.' });
    }

    const isOwner = complaint.submittedBy.toString() === req.user._id.toString();
    if (!isOwner && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Not authorized to delete this complaint.' });
    }

    const title = complaint.title;
    await complaint.deleteOne();
    emitDomainUpdate('complaint:deleted', { id: req.params.id });

    if (req.user.role === 'admin') {
      await recordAuditLog({
        req,
        action: 'COMPLAINT_DELETED',
        targetType: 'Complaint',
        targetId: req.params.id,
        targetLabel: title,
        details: 'Complaint deleted by administrator.',
      });
    }

    return res.json({ message: 'Complaint deleted successfully.' });
  } catch (err) {
    return next(err);
  }
}
