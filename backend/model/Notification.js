import mongoose from 'mongoose';

const notificationSchema = new mongoose.Schema(
  {
    recipient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 140,
    },
    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500,
    },
    type: {
      type: String,
      enum: [
        'lost_found_match',
        'lost_found_status',
        'complaint_status',
        'volunteer_status',
        'chat_message',
        'system',
      ],
      default: 'system',
    },
    relatedModel: {
      type: String,
      enum: ['LostFoundItem', 'Complaint', 'Volunteer', 'Message', 'User'],
      default: 'User',
    },
    relatedId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    isRead: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
);

export default mongoose.model('Notification', notificationSchema);
