import mongoose from 'mongoose';

const volunteerEventSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Drive title is required'],
      trim: true,
      maxlength: 140,
    },
    organizer: {
      type: String,
      trim: true,
      maxlength: 80,
      default: 'Campus Desk',
    },
    location: {
      type: String,
      trim: true,
      maxlength: 140,
      default: 'Main Auditorium',
    },
    eventDate: {
      type: Date,
      required: [true, 'Event date is required'],
    },
    totalSlots: {
      type: Number,
      required: true,
      min: 1,
      max: 500,
      default: 15,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 500,
      default: '',
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  { timestamps: true }
);

export default mongoose.model('VolunteerEvent', volunteerEventSchema);