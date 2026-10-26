import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

// One per monthly cycle ("2026-10"). Claimed atomically open → matching → revealed, so the
// matching runs exactly once even with several servers.
const pactCycleSchema = new mongoose.Schema(
  {
    _id: { type: String }, // YYYY-MM
    status: { type: String, enum: ['open', 'matching', 'revealed'], default: 'open' },
    revealAt: { type: Date, required: true },
    participants: { type: Number, default: 0 },
    matchedAt: Date,
    ranBy: String, // the admin who ran matching by hand
  },
  { timestamps: true },
);
export const PactCycle = mongoose.model('PactCycle', pactCycleSchema);

// A person's answers for one cycle. Date of birth is checked at submit time and never stored.
const pactSubmissionSchema = new mongoose.Schema(
  {
    cycle: { type: String, required: true },
    user: { type: ObjectId, ref: 'User', required: true },
    gender: { type: String, enum: ['man', 'woman'], required: true },
    lookingFor: { type: String, enum: ['men', 'women'], required: true },
    year: { type: String, required: true },
    yearPref: { type: String, enum: ['any', 'near'], default: 'any' },
    // Shown to a match only after BOTH of them press Connect.
    instagram: { type: String, required: true, maxlength: 30 },
    answers: { type: [Number], required: true },
  },
  { timestamps: true },
);
pactSubmissionSchema.index({ cycle: 1, user: 1 }, { unique: true });
export const PactSubmission = mongoose.model('PactSubmission', pactSubmissionSchema);

// One pair, visible to both people. users[0] < users[1] so the same pair is never stored twice.
const pactMatchSchema = new mongoose.Schema(
  {
    cycle: { type: String, required: true },
    users: { type: [ObjectId], required: true },
    score: { type: Number, required: true }, // 0-100
    cats: { type: Object, default: {} }, // per-category 0-100
    connects: { type: [ObjectId], default: [] }, // who pressed Connect
  },
  { timestamps: true },
);
pactMatchSchema.index({ cycle: 1, users: 1 });
pactMatchSchema.index({ cycle: 1, 'users.0': 1, 'users.1': 1 }, { unique: true });
export const PactMatch = mongoose.model('PactMatch', pactMatchSchema);
