import mongoose from 'mongoose';

const volunteerSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    fullName: {
      type: String,
      required: [true, 'Volunteer name is required'],
      trim: true,
      maxlength: 120,
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      trim: true,
      lowercase: true,
      maxlength: 140,
    },
    phone: {
      type: String,
      trim: true,
      maxlength: 30,
      default: '',
    },
    event: {
      type: String,
      required: [true, 'Event name is required'],
      trim: true,
      maxlength: 140,
    },
    availability: {
      type: String,
      enum: ['Weekdays Morning', 'Weekdays Afternoon', 'Weekends', 'Full Day', 'Flexible'],
      required: [true, 'Availability is required'],
    },
    skills: {
      type: String,
      trim: true,
      maxlength: 300,
      default: '',
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 600,
      default: '',
    },
    status: {
      type: String,
      enum: ['Registered', 'Approved', 'Completed', 'Declined'],
      default: 'Registered',
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  { timestamps: true }
);

export default mongoose.model('Volunteer', volunteerSchema);
