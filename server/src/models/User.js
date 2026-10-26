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
    // Daily activity streak (IST days). streakDay = last day the user did something.
    streakCount: { type: Number, default: 0 },
    streakDay: { type: String, default: null },
    // Slug of an official desk account (see DESKS). null for every real student.
    desk: { type: String, default: null },
    // Photo posts a mod has approved. New accounts' first IMAGE_REVIEW_COUNT photo posts wait for review.
    imagesApproved: { type: Number, default: 0 },
    // Where this person first came from (?ref=reddit, ?ref=whatsapp ...). Set once at signup, for analytics.
    signupRef: { type: String, maxlength: 40 },
    // Which phone notifications this person wants. All on by default once they allow notifications.
    pushPrefs: {
      daily: { type: Boolean, default: true }, // the 1 pm / 9 pm picks
      replies: { type: Boolean, default: true },
      petitions: { type: Boolean, default: true },
      pact: { type: Boolean, default: true },
    },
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

userSchema.index({ hostel: 1 });

export const User = mongoose.model('User', userSchema);
