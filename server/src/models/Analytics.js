import mongoose from 'mongoose';

// Privacy-light analytics: who was active on which IST day (for daily/weekly actives and
// retention), and anonymous visit counts per referral tag. No pages, clicks or IPs are stored.
const dailyActiveSchema = new mongoose.Schema({
  day: { type: String, required: true }, // YYYY-MM-DD, IST
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
});
dailyActiveSchema.index({ day: 1, user: 1 }, { unique: true });
dailyActiveSchema.index({ user: 1, day: 1 });
// Activity older than 400 days isn't needed for any number we show.
dailyActiveSchema.add({ createdAt: { type: Date, default: Date.now } });
dailyActiveSchema.index({ createdAt: 1 }, { expireAfterSeconds: 400 * 864e2 });
export const DailyActive = mongoose.model('DailyActive', dailyActiveSchema);

const visitSchema = new mongoose.Schema({
  day: { type: String, required: true },
  ref: { type: String, required: true, maxlength: 40 },
  count: { type: Number, default: 0 },
});
visitSchema.index({ day: 1, ref: 1 }, { unique: true });
export const Visit = mongoose.model('Visit', visitSchema);
