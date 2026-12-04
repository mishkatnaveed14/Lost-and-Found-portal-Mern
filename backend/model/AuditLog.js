import mongoose from 'mongoose';

const auditLogSchema = new mongoose.Schema(
  {
    actor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    actorName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    actorEmail: {
      type: String,
      trim: true,
      maxlength: 140,
      default: '',
    },
    actorRole: {
      type: String,
      trim: true,
      maxlength: 40,
      default: 'admin',
    },
    action: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
      index: true,
    },
    targetType: {
      type: String,
      enum: ['User', 'Complaint', 'LostFoundItem', 'Volunteer', 'Chat', 'System'],
      required: true,
    },
    targetId: {
      type: String,
      trim: true,
      maxlength: 80,
      default: '',
    },
    targetLabel: {
      type: String,
      trim: true,
      maxlength: 200,
      default: '',
    },
    details: {
      type: String,
      trim: true,
      maxlength: 600,
      default: '',
    },
    ipAddress: {
      type: String,
      trim: true,
      maxlength: 80,
      default: '',
    },
  },
  { timestamps: true }
);

auditLogSchema.index({ createdAt: -1 });

export default mongoose.model('AuditLog', auditLogSchema);
