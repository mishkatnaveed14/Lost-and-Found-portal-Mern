import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Full name is required'],
      trim: true,
      maxlength: 100,
    },
    username: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: 60,
      default: '',
    },
    email: {
      type: String,
      required: [true, 'Email address is required'],
      unique: true,
      trim: true,
      lowercase: true,
      maxlength: 140,
    },
    password: {
      type: String,
      required: [true, 'Password is required'],
      minlength: 8,
      select: false,
    },
    phone: {
      type: String,
      trim: true,
      maxlength: 30,
      default: '',
    },
    department: {
      type: String,
      trim: true,
      maxlength: 80,
      default: 'Mass IT Campus',
    },
    role: {
      type: String,
      enum: ['student', 'staff', 'admin'],
      default: 'student',
    },
    staffRequestStatus: {
      type: String,
      enum: ['none', 'pending', 'approved', 'declined'],
      default: 'none',
    },
    avatarUrl: {
      type: String,
      default: '',
    },
    avatarPublicId: {
      type: String,
      default: '',
    },
    isVerified: {
      type: Boolean,
      default: false,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    isSuspended: {
      type: Boolean,
      default: false,
    },
    suspendedAt: {
      type: Date,
      default: null,
    },
    suspendedReason: {
      type: String,
      trim: true,
      maxlength: 300,
      default: '',
    },
    chatBanned: {
      type: Boolean,
      default: false,
    },
    chatMutedUntil: {
      type: Date,
      default: null,
    },
    chatModerationReason: {
      type: String,
      trim: true,
      maxlength: 300,
      default: '',
    },
    tokenVersion: {
      type: Number,
      default: 0,
    },
    refreshTokenHashes: {
      type: [String],
      default: [],
      select: false,
    },
    emailVerificationOtpHash: {
      type: String,
      select: false,
    },
    emailVerificationOtpExpires: {
      type: Date,
      select: false,
    },
    emailVerificationAttempts: {
      type: Number,
      default: 0,
      select: false,
    },
    emailVerificationLastSentAt: {
      type: Date,
      select: false,
    },
    failedLoginAttempts: {
      type: Number,
      default: 0,
      select: false,
    },
    lockUntil: {
      type: Date,
      select: false,
    },
    twoFactorEnabled: {
      type: Boolean,
      default: false,
    },
    twoFactorSecret: {
      type: String,
      select: false,
    },
    twoFactorPendingSecret: {
      type: String,
      select: false,
    },
    twoFactorOtpHash: {
      type: String,
      select: false,
    },
    twoFactorOtpExpires: {
      type: Date,
      select: false,
    },
    twoFactorOtpAttempts: {
      type: Number,
      default: 0,
      select: false,
    },
    twoFactorLastSentAt: {
      type: Date,
      select: false,
    },
    resetPasswordToken: {
      type: String,
      select: false,
    },
    resetPasswordExpires: {
      type: Date,
      select: false,
    },
    lastSeen: {
      type: Date,
      default: Date.now,
    },
  },
  { timestamps: true }
);

userSchema.pre('save', async function hashPassword() {
  if (!this.username && this.name) {
    this.username = this.name.toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '');
  }
  if (!this.isModified('password')) return;
  const salt = await bcrypt.genSalt(12);
  this.password = await bcrypt.hash(this.password, salt);
});

userSchema.methods.comparePassword = async function comparePassword(candidatePassword) {
  return bcrypt.compare(candidatePassword, this.password);
};

export default mongoose.model('User', userSchema);
