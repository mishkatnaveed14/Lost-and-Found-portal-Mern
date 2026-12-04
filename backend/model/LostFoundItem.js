import mongoose from 'mongoose';

const lostFoundItemSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: ['lost', 'found'],
      required: [true, 'Item type (lost or found) is required'],
    },
    title: {
      type: String,
      required: [true, 'Item title is required'],
      trim: true,
      maxlength: 140,
    },
    description: {
      type: String,
      required: [true, 'Description is required'],
      trim: true,
      maxlength: 1500,
    },
    category: {
      type: String,
      enum: ['Electronics', 'Documents', 'Accessories', 'Books', 'Keys', 'Wallet', 'Other'],
      default: 'Other',
    },
    location: {
      type: String,
      trim: true,
      maxlength: 140,
      default: 'Main Campus',
    },
    itemDate: {
      type: Date,
      default: Date.now,
    },
    keywords: {
      type: [String],
      default: [],
      index: true,
    },
    imageUrl: {
      type: String,
      default: '',
    },
    imagePublicId: {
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
      enum: ['Pending', 'Found', 'Matched', 'Returned'],
      default: 'Pending',
    },
    postedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    matchedWith: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'LostFoundItem',
      },
    ],
    resolvedNote: {
      type: String,
      trim: true,
      maxlength: 500,
      default: '',
    },
    claimStatus: {
      type: String,
      enum: ['none', 'pending_verification', 'verified', 'rejected'],
      default: 'none',
    },
    claimant: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    claimProof: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
    claimRequestedAt: {
      type: Date,
      default: null,
    },
    claimedByStaff: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    claimVerifiedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

lostFoundItemSchema.index({ title: 'text', description: 'text', location: 'text' });

export default mongoose.model('LostFoundItem', lostFoundItemSchema);
