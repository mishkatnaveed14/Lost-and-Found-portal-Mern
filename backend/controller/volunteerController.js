import Volunteer from '../model/Volunteer.js';
import Notification from '../model/Notification.js';
import { emitDomainUpdate, emitNotificationToUser } from '../config/socket.js';
import { assertEnum, assertSafeString, assertValidEmail } from '../utils/validators.js';
import { sendTransactionalEmail } from '../utils/emailTemplates.js';
import { recordAuditLog } from '../utils/auditLogger.js';
import VolunteerEvent from '../model/VolunteerEvent.js';

const AVAILABILITIES = ['Weekdays Morning', 'Weekdays Afternoon', 'Weekends', 'Full Day', 'Flexible'];
const STATUSES = ['Registered', 'Approved', 'Completed', 'Declined'];

function daysFromNow(days) {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
}

export async function ensureDefaultVolunteerEvents() {
  const count = await VolunteerEvent.countDocuments();
  if (count > 0) return;
  await VolunteerEvent.create([
    {
      title: 'Annual Mass IT Hackathon',
      organizer: 'Tech Club',
      location: 'Block B Auditorium',
      eventDate: daysFromNow(5),
      totalSlots: 15,
      description: 'Assist student teams with check-in, mentoring booths, and stage logistics.',
    },
    {
      title: 'Campus Safety & Orientation Week',
      organizer: 'Admin Desk',
      location: 'Main Gate & Student Plaza',
      eventDate: daysFromNow(11),
      totalSlots: 10,
      description: 'Guide new students across campus blocks and manage orientation welcome desks.',
    },
    {
      title: 'Green Campus & Blood Drive',
      organizer: 'Student Welfare Society',
      location: 'Sports Complex Courtyard',
      eventDate: daysFromNow(18),
      totalSlots: 20,
      description: 'Coordinate donor queues, refreshments, and campus tree-planting stations.',
    },
  ]);
}

export async function buildVolunteerEventsWithSlots() {
  await ensureDefaultVolunteerEvents();
  const [events, activeCounts] = await Promise.all([
    VolunteerEvent.find().sort({ eventDate: 1 }).lean(),
    Volunteer.aggregate([
      { $match: { status: { $ne: 'Declined' } } },
      { $group: { _id: '$event', count: { $sum: 1 } } },
    ]),
  ]);

  const countMap = new Map(activeCounts.map((row) => [row._id, row.count]));
  return events.map((ev) => {
    const registeredCount = countMap.get(ev.title) || 0;
    const remainingSlots = Math.max(0, ev.totalSlots - registeredCount);
    return {
      ...ev,
      _id: ev._id.toString(),
      registeredCount,
      remainingSlots,
      isFull: remainingSlots <= 0,
    };
  });
}

export async function getVolunteerEvents(_req, res, next) {
  try {
    const events = await buildVolunteerEventsWithSlots();
    return res.json({ events });
  } catch (err) {
    return next(err);
  }
}

export async function createVolunteerEvent(req, res, next) {
  try {
    const title = assertSafeString(req.body.title, 'Drive Title', { required: true, maxLength: 140 });
    const organizer = assertSafeString(req.body.organizer, 'Organizer', { maxLength: 80 }) || 'Campus Desk';
    const location = assertSafeString(req.body.location, 'Location', { required: true, maxLength: 140 });
    const description = assertSafeString(req.body.description, 'Description', { maxLength: 500 });
    const totalSlots = Math.min(Math.max(1, Number(req.body.totalSlots) || 15), 500);
    const parsedDate = req.body.eventDate ? new Date(req.body.eventDate) : daysFromNow(7);
    if (Number.isNaN(parsedDate.getTime())) {
      return res.status(400).json({ message: 'Please provide a valid event date.' });
    }

    const exists = await VolunteerEvent.findOne({ title });
    if (exists) {
      return res.status(409).json({ message: 'A volunteer drive with this title already exists.' });
    }

    const created = await VolunteerEvent.create({
      title,
      organizer,
      location,
      eventDate: parsedDate,
      totalSlots,
      description,
      createdBy: req.user._id,
    });

    await recordAuditLog({
      req,
      action: 'VOLUNTEER_DRIVE_CREATED',
      targetType: 'Volunteer',
      targetId: created._id,
      targetLabel: created.title,
      details: `Created drive (${totalSlots} slots) at ${location}.`,
    });

    emitDomainUpdate('volunteer:updated', { eventId: created._id.toString() });

    return res.status(201).json({
      event: {
        ...created.toObject(),
        _id: created._id.toString(),
        registeredCount: 0,
        remainingSlots: totalSlots,
        isFull: false,
      },
    });
  } catch (err) {
    return next(err);
  }
}

export async function deleteVolunteerEvent(req, res, next) {
  try {
    const eventDoc = await VolunteerEvent.findById(req.params.id);
    if (!eventDoc) {
      return res.status(404).json({ message: 'Volunteer drive not found.' });
    }

    const title = eventDoc.title;
    await eventDoc.deleteOne();

    await recordAuditLog({
      req,
      action: 'VOLUNTEER_DRIVE_DELETED',
      targetType: 'Volunteer',
      targetId: req.params.id,
      targetLabel: title,
      details: 'Volunteer drive removed by administrator.',
    });

    emitDomainUpdate('volunteer:updated', { eventId: req.params.id });
    return res.json({ message: 'Volunteer drive removed.' });
  } catch (err) {
    return next(err);
  }
}

export async function registerVolunteer(req, res, next) {
  try {
    const fullName = assertSafeString(req.body.fullName, 'Full Name', { required: true, maxLength: 120 });
    const email = assertValidEmail(req.body.email || req.user.email);
    const phone = assertSafeString(req.body.phone, 'Phone', { maxLength: 30 });
    const event = assertSafeString(req.body.event, 'Event', { required: true, maxLength: 140 });
    const availability = assertEnum(req.body.availability, AVAILABILITIES, 'Availability');
    const skills = assertSafeString(req.body.skills, 'Skills', { maxLength: 300 });
    const notes = assertSafeString(req.body.notes, 'Notes', { maxLength: 600 });

    const duplicate = await Volunteer.findOne({ user: req.user._id, event });
    if (duplicate) {
      return res.status(409).json({ message: `You are already registered as a volunteer for "${event}".` });
    }
    
    const drive = await VolunteerEvent.findOne({ title: event });
    if (drive) {
      const taken = await Volunteer.countDocuments({ event, status: { $ne: 'Declined' } });
      if (taken >= drive.totalSlots) {
        return res.status(409).json({ message: `All volunteer slots for "${event}" are filled.` });
      }
    }

    const volunteer = await Volunteer.create({
      user: req.user._id,
      fullName,
      email,
      phone,
      event,
      availability,
      skills,
      notes,
    });

    const populated = await Volunteer.findById(volunteer._id).populate('user', 'name email role avatarUrl');
    emitDomainUpdate('volunteer:created', populated);

    return res.status(201).json({ volunteer: populated });
  } catch (err) {
    return next(err);
  }
}

export async function getVolunteers(req, res, next) {
  try {
    const query = {};
    if (req.user.role !== 'admin') {
      query.user = req.user._id;
    }

    if (req.query.status && STATUSES.includes(req.query.status)) {
      query.status = req.query.status;
    }
    if (typeof req.query.search === 'string' && req.query.search.trim()) {
      const regex = new RegExp(req.query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      query.$or = [{ fullName: regex }, { event: regex }, { skills: regex }];
    }

    const volunteers = await Volunteer.find(query)
      .populate('user', 'name email role avatarUrl')
      .sort({ createdAt: -1 })
      .lean();

    return res.json({ volunteers });
  } catch (err) {
    return next(err);
  }
}

export async function updateVolunteerStatus(req, res, next) {
  try {
    const volunteer = await Volunteer.findById(req.params.id).populate('user', 'name email');
    if (!volunteer) {
      return res.status(404).json({ message: 'Volunteer registration not found.' });
    }

    const status = assertEnum(req.body.status, STATUSES, 'Status');
    volunteer.status = status;
    volunteer.reviewedBy = req.user._id;
    await volunteer.save();

    if (volunteer.user?._id) {
      const notif = await Notification.create({
        recipient: volunteer.user._id,
        title: 'Volunteer Registration Update',
        message: `Your volunteer application for "${volunteer.event}" is now ${status}.`,
        type: 'volunteer_status',
        relatedModel: 'Volunteer',
        relatedId: volunteer._id,
      });
      emitNotificationToUser(volunteer.user._id, notif);

      if (volunteer.email) {
        void sendTransactionalEmail({
          to: volunteer.email,
          subject: `Volunteer Update: ${volunteer.event} [${status}]`,
          heading: 'Volunteer Status Updated',
          bodyLines: [
            `Hello ${volunteer.fullName},`,
            `Your volunteer registration for "${volunteer.event}" (${volunteer.availability}) has been marked as ${status}.`,
          ],
        }).catch(() => {});
      }
    }

    const populated = await Volunteer.findById(volunteer._id).populate('user', 'name email role avatarUrl');
    emitDomainUpdate('volunteer:updated', populated);

    await recordAuditLog({
      req,
      action: 'VOLUNTEER_STATUS_UPDATED',
      targetType: 'Volunteer',
      targetId: volunteer._id,
      targetLabel: `${volunteer.fullName} · ${volunteer.event}`,
      details: `Volunteer status updated to ${status}.`,
    });

    return res.json({ volunteer: populated });
  } catch (err) {
    return next(err);
  }
}

export async function deleteVolunteer(req, res, next) {
  try {
    const volunteer = await Volunteer.findById(req.params.id);
    if (!volunteer) {
      return res.status(404).json({ message: 'Volunteer record not found.' });
    }

    const isOwner = volunteer.user.toString() === req.user._id.toString();
    if (!isOwner && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Not authorized to remove this volunteer registration.' });
    }

    await volunteer.deleteOne();
    emitDomainUpdate('volunteer:deleted', { id: req.params.id });

    return res.json({ message: 'Volunteer registration removed.' });
  } catch (err) {
    return next(err);
  }
}
