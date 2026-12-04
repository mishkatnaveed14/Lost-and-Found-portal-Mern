import mongoose from 'mongoose';

const timelineEntrySchema = new mongoose.Schema(
  {
    action: {
      type: String,
      enum: ['CREATED', 'STATUS_UPDATED', 'NOTE_ADDED'],
      default: 'STATUS_UPDATED',
    },
    status: {
      type: String,
      enum: ['Submitted', 'In Progress', 'Resolved'],
      required: true,
    },
    note: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
    actor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    actorName: {
      type: String,
      trim: true,
      maxlength: 120,
      default: 'System',
    },
    actorRole: {
      type: String,
      trim: true,
      maxlength: 40,
      default: 'member',
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: true }
);

const complaintSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Complaint title is required'],
      trim: true,
      maxlength: 160,
    },
    category: {
      type: String,
      enum: ['Internet', 'Electricity', 'Water', 'Maintenance', 'Cleanliness', 'Security', 'Other'],
      required: [true, 'Complaint category is required'],
    },
    description: {
      type: String,
      required: [true, 'Description is required'],
      trim: true,
      maxlength: 2000,
    },
    location: {
      type: String,
      trim: true,
      maxlength: 140,
      default: 'Block A',
    },
    priority: {
      type: String,
      enum: ['Low', 'Medium', 'High'],
      default: 'Medium',
    },
    attachmentUrl: {
      type: String,
      default: '',
    },
    attachmentPublicId: {
      type: String,
      default: '',
    },
    attachmentType: {
      type: String,
      enum: ['image', 'pdf', 'none'],
      default: 'none',
    },
    status: {
      type: String,
      enum: ['Submitted', 'In Progress', 'Resolved'],
      default: 'Submitted',
    },
    submittedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    assignedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    adminNotes: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
    timeline: {
      type: [timelineEntrySchema],
      default: [],
    },
    resolvedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

export default mongoose.model('Complaint', complaintSchema);