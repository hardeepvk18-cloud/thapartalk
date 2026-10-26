import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

// One row per browser/phone that allowed notifications.
const pushSubscriptionSchema = new mongoose.Schema(
  {
    user: { type: ObjectId, ref: 'User', required: true },
    endpoint: { type: String, required: true, unique: true, maxlength: 1000 },
    keys: { p256dh: { type: String, required: true }, auth: { type: String, required: true } },
    failCount: { type: Number, default: 0 },
  },
  { timestamps: true },
);
pushSubscriptionSchema.index({ user: 1 });
export const PushSubscription = mongoose.model('PushSubscription', pushSubscriptionSchema);

// The two daily "best of campus" notifications. The unique (day, slot) index is what caps it at
// two a day: a third can't exist, and a slot can never be sent twice.
const pushSlotSchema = new mongoose.Schema(
  {
    day: { type: String, required: true }, // IST date, YYYY-MM-DD
    slot: { type: String, enum: ['13', '21'], required: true },
    post: { type: ObjectId, ref: 'Post', required: true },
    headline: { type: String, maxlength: 120 },
    auto: { type: Boolean, default: false },
    chosenBy: String,
    status: { type: String, enum: ['pending', 'sending', 'sent', 'skipped'], default: 'pending' },
    sent: { type: Number, default: 0 },
    failed: { type: Number, default: 0 },
    sentAt: Date,
    note: String,
  },
  { timestamps: true },
);
pushSlotSchema.index({ day: 1, slot: 1 }, { unique: true });
export const PushSlot = mongoose.model('PushSlot', pushSlotSchema);
