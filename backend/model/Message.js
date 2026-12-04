import mongoose from 'mongoose';

const messageSchema = new mongoose.Schema(
  {
    roomId: {
      type: String,
      required: true,
      trim: true,
      index: true,
      maxlength: 120,
    },
    sender: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    recipient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    content: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: '',
    },
    attachmentUrl: {
      type: String,
      default: '',
    },
    attachmentType: {
      type: String,
      enum: ['image', 'pdf', 'none'],
      default: 'none',
    },
    attachmentName: {
      type: String,
      default: '',
    },
    readBy: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
      },
    ],
  },
  { timestamps: true }
);

export default mongoose.model('Message', messageSchema);
