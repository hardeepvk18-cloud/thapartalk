import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    // HMAC-SHA256 of the lowercased email. The raw email is never stored.
    emailHash: { type: String, required: true, unique: true },
    handle: { type: String, required: true },
    handleLower: { type: String, required: true, unique: true },
    handleChangedAt: Date,
    avatarSeed: { type: String, required: true },
    karma: { type: Number, default: 0 },
    role: { type: String, enum: ['user', 'mod', 'admin'], default: 'user' },
    isOG: { type: Boolean, default: false },
    onboarded: { type: Boolean, default: false },
    rulesAcceptedAt: Date,
    // Optional, private: used only for local feeds, never shown on the public profile.
    hostel: { type: String, maxlength: 40 },
    year: { type: String, maxlength: 20 },
    branch: { type: String, maxlength: 40 },
    bannedUntil: Date,
    lastActiveAt: Date,
  },
  { timestamps: true },
);

userSchema.pre('validate', function setHandleLower(next) {
  if (this.handle) this.handleLower = this.handle.toLowerCase();
  next();
});

userSchema.methods.isBanned = function isBanned() {
  return !!this.bannedUntil && this.bannedUntil > new Date();
};

export const User = mongoose.model('User', userSchema);
