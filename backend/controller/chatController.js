import Message from '../model/Message.js';
import Notification from '../model/Notification.js';
import { emitChatMessage, emitNotificationToUser } from '../config/socket.js';
import { assertEnum, assertSafeString, sanitizeUrl } from '../utils/validators.js';

const DEFAULT_ROOMS = [
  { id: 'campus-general', name: 'Campus Helpdesk', description: 'General student & staff coordination' },
  { id: 'lost-found-desk', name: 'Lost & Found Desk', description: 'Coordinate item verification and pickup' },
  { id: 'volunteer-hub', name: 'Volunteer Coordination', description: 'Event shifts & on-site logistics' },
];

export async function getChatRooms(req, res, next) {
  try {
    const myId = req.user._id.toString();
    const dmMessages = await Message.find({
      roomId: { $regex: `^dm:.*${myId}` },
    })
      .sort({ createdAt: -1 })
      .limit(40)
      .populate('sender', 'name role avatarUrl')
      .populate('recipient', 'name role avatarUrl')
      .lean();

    return res.json({
      channels: DEFAULT_ROOMS,
      recentDirectMessages: dmMessages,
    });
  } catch (err) {
    return next(err);
  }
}

export async function getRoomMessages(req, res, next) {
  try {
    const roomId = assertSafeString(req.params.roomId, 'Room ID', { required: true, maxLength: 120 });

    if (roomId.startsWith('dm:')) {
      const participants = roomId.split(':').slice(1);
      if (!participants.includes(req.user._id.toString()) && req.user.role !== 'admin') {
        return res.status(403).json({ message: 'Not authorized to view this conversation.' });
      }
    }

    const messages = await Message.find({ roomId })
      .populate('sender', 'name username role avatarUrl')
      .sort({ createdAt: 1 })
      .limit(100)
      .lean();

    return res.json({ messages });
  } catch (err) {
    return next(err);
  }
}

export async function sendMessage(req, res, next) {
  try {
    const roomId = assertSafeString(req.body.roomId, 'Room ID', { required: true, maxLength: 120 });
    const isDirectMessage = roomId.startsWith('dm:');

    if (!isDirectMessage) {
      if (req.user.chatBanned) {
        return res.status(403).json({
          message: req.user.chatModerationReason
            ? `Chat access banned: ${req.user.chatModerationReason}`
            : 'You have been banned from campus-wide chat channels by a moderator.',
        });
      }
      if (req.user.chatMutedUntil && new Date(req.user.chatMutedUntil).getTime() > Date.now()) {
        const waitMinutes = Math.max(
          1,
          Math.ceil((new Date(req.user.chatMutedUntil).getTime() - Date.now()) / 60000)
        );
        return res.status(403).json({
          message: `You are muted in campus-wide channels for ${waitMinutes} more minute(s).`,
        });
      }
    }

    if (req.user.role === 'student') {
      const now = Date.now();
      const [recentMin, recentDay] = await Promise.all([
        Message.countDocuments({
          sender: req.user._id,
          createdAt: { $gte: new Date(now - 60 * 1000) },
        }),
        Message.countDocuments({
          sender: req.user._id,
          createdAt: { $gte: new Date(now - 24 * 60 * 60 * 1000) },
        }),
      ]);
      if (recentMin >= 15 || recentDay >= 120) {
        return res.status(429).json({
          message: 'Chat message quota exceeded (max 15 messages/minute or 120/day for students).',
        });
      }
    }

    const content = assertSafeString(req.body.content, 'Message', { maxLength: 2000 });
    const attachmentUrl = sanitizeUrl(req.body.attachmentUrl);
    const attachmentType = req.body.attachmentType
      ? assertEnum(req.body.attachmentType, ['image', 'pdf', 'none'], 'Attachment Type')
      : 'none';
    const attachmentName = assertSafeString(req.body.attachmentName, 'Attachment Name', { maxLength: 160 });
    const recipientId = req.body.recipientId || null;

    if (!content && !attachmentUrl) {
      return res.status(400).json({ message: 'Message text or attachment is required.' });
    }

    if (isDirectMessage) {
      const participants = roomId.split(':').slice(1);
      if (!participants.includes(req.user._id.toString())) {
        return res.status(403).json({ message: 'Cannot send message to a private room you are not part of.' });
      }
    }

    const message = await Message.create({
      roomId,
      sender: req.user._id,
      recipient: recipientId,
      content,
      attachmentUrl,
      attachmentType,
      attachmentName,
      readBy: [req.user._id],
    });

    const populated = await Message.findById(message._id)
      .populate('sender', 'name username role avatarUrl')
      .lean();

    emitChatMessage(roomId, populated);

    if (recipientId && recipientId.toString() !== req.user._id.toString()) {
      const notif = await Notification.create({
        recipient: recipientId,
        title: `New message from ${req.user.name}`,
        message: content ? content.slice(0, 120) : 'Sent an attachment',
        type: 'chat_message',
        relatedModel: 'Message',
        relatedId: message._id,
      });
      emitNotificationToUser(recipientId, notif);
    }

    return res.status(201).json({ message: populated });
  } catch (err) {
    return next(err);
  }
}
