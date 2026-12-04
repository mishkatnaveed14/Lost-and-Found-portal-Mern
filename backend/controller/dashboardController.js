import LostFoundItem from '../model/LostFoundItem.js';
import { serializeLostFoundItem } from './lostFoundController.js';
import Complaint from '../model/Complaint.js';
import Volunteer from '../model/Volunteer.js';
import { buildVolunteerEventsWithSlots } from './volunteerController.js';

const WEEK_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const COMPLAINT_CATEGORIES = ['Internet', 'Electricity', 'Water', 'Maintenance', 'Cleanliness', 'Security'];

export async function getDashboardSummary(req, res, next) {
  try {
    const isAdmin = req.user.role === 'admin';
    const complaintFilter = isAdmin ? {} : { submittedBy: req.user._id };
    const volunteerFilter = isAdmin ? {} : { user: req.user._id };

    const [lostFoundItems, complaints, volunteers, upcomingEvents] = await Promise.all([
      LostFoundItem.find().populate('postedBy', 'name role avatarUrl').sort({ createdAt: -1 }).lean(),
      Complaint.find(complaintFilter).populate('submittedBy', 'name role avatarUrl').sort({ createdAt: -1 }).lean(),
      Volunteer.find(volunteerFilter).populate('user', 'name role avatarUrl').sort({ createdAt: -1 }).lean(),
      buildVolunteerEventsWithSlots(),
    ]);

    const openLostFound = lostFoundItems.filter((i) => i.status === 'Pending' || i.status === 'Matched').length;
    const resolvedLostFound = lostFoundItems.filter((i) => i.status === 'Found' || i.status === 'Returned').length;
    const resolvedComplaintList = complaints.filter((c) => c.status === 'Resolved');
    const resolvedComplaints = resolvedComplaintList.length;
    const inProgressComplaints = complaints.filter((c) => c.status === 'In Progress').length;
    const submittedComplaints = complaints.filter((c) => c.status === 'Submitted').length;

    const SLA_TARGET_HOURS = 48;
    const resolutionDurations = resolvedComplaintList.map((c) => {
      const startMs = new Date(c.createdAt).getTime();
      const endMs = new Date(c.resolvedAt || c.updatedAt || c.createdAt).getTime();
      return Math.max(0.1, (endMs - startMs) / (1000 * 60 * 60));
    });
    const avgResolutionHours = resolutionDurations.length
      ? Number((resolutionDurations.reduce((acc, h) => acc + h, 0) / resolutionDurations.length).toFixed(1))
      : null;
    const slaComplianceRate = resolutionDurations.length
      ? Math.round(
          (resolutionDurations.filter((h) => h <= SLA_TARGET_HOURS).length / resolutionDurations.length) * 100
        )
      : null;

    const now = new Date();
    const sevenDaysAgo = new Date(now);
    sevenDaysAgo.setDate(now.getDate() - 6);
    sevenDaysAgo.setHours(0, 0, 0, 0);

    const fourteenDaysAgo = new Date(sevenDaysAgo);
    fourteenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

    const weeklySeries = Array.from({ length: 7 }, (_, idx) => {
      const day = new Date(sevenDaysAgo);
      day.setDate(sevenDaysAgo.getDate() + idx);
      const dayStart = new Date(day);
      dayStart.setHours(0, 0, 0, 0);
      const dayEnd = new Date(day);
      dayEnd.setHours(23, 59, 59, 999);

      const prevStart = new Date(dayStart);
      prevStart.setDate(dayStart.getDate() - 7);
      const prevEnd = new Date(dayEnd);
      prevEnd.setDate(dayEnd.getDate() - 7);

      const allRecords = [...lostFoundItems, ...complaints, ...volunteers];
      const thisWeek = allRecords.filter((r) => {
        const d = new Date(r.createdAt);
        return d >= dayStart && d <= dayEnd;
      }).length;
      const lastWeek = allRecords.filter((r) => {
        const d = new Date(r.createdAt);
        return d >= prevStart && d <= prevEnd;
      }).length;

      return {
        label: `${day.getDate()} ${WEEK_DAYS[day.getDay()]}`,
        thisWeek,
        lastWeek,
      };
    });

    const categoryBreakdown = COMPLAINT_CATEGORIES.map((category) => {
      const items = complaints.filter((c) => c.category === category);
      const resolved = items.filter((c) => c.status === 'Resolved').length;
      return {
        category,
        count: items.length,
        resolved,
        open: items.length - resolved,
      };
    });

    const unifiedRecords = [
      ...lostFoundItems.slice(0, 12).map((i) => ({
        id: i._id.toString(),
        module: 'Lost & Found',
        title: i.title,
        subtitle: `${i.type === 'lost' ? 'Lost' : 'Found'} · ${i.location}`,
        category: i.category,
        status: i.status,
        owner: i.postedBy?.name || 'Campus Member',
        createdAt: i.createdAt,
      })),
      ...complaints.slice(0, 12).map((c) => ({
        id: c._id.toString(),
        module: 'Complaint',
        title: c.title,
        subtitle: `${c.priority} Priority · ${c.location}`,
        category: c.category,
        status: c.status,
        owner: c.submittedBy?.name || 'Campus Member',
        createdAt: c.createdAt,
      })),
      ...volunteers.slice(0, 12).map((v) => ({
        id: v._id.toString(),
        module: 'Volunteer',
        title: v.event,
        subtitle: v.availability,
        category: 'Community',
        status: v.status,
        owner: v.fullName,
        createdAt: v.createdAt,
      })),
    ].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    return res.json({
      stats: {
        totalLostFound: lostFoundItems.length,
        openLostFound,
        resolvedLostFound,
        totalComplaints: complaints.length,
        submittedComplaints,
        inProgressComplaints,
        resolvedComplaints,
        totalVolunteers: volunteers.length,
        approvedVolunteers: volunteers.filter((v) => v.status === 'Approved' || v.status === 'Completed').length,
        avgResolutionHours,
        slaTargetHours: SLA_TARGET_HOURS,
        slaComplianceRate,
      },
      featuredItems: lostFoundItems.slice(0, 4).map((item) => serializeLostFoundItem(item, req.user)),
      upcomingEvents: upcomingEvents.slice(0, 4),
      weeklySeries,
      categoryBreakdown,
      unifiedRecords,
    });
  } catch (err) {
    return next(err);
  }
}
