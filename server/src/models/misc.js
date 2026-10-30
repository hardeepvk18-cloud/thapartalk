import mongoose from 'mongoose';
import { FLAG_REASONS } from '../constants.js';

const { ObjectId } = mongoose.Schema.Types;

const voteSchema = new mongoose.Schema(
  {
    user: { type: ObjectId, ref: 'User', required: true },
    targetType: { type: String, enum: ['post', 'comment'], required: true },
    target: { type: ObjectId, required: true },
    value: { type: Number, enum: [1, -1], required: true },
  },
  { timestamps: true },
);
// One vote per user per target, enforced by the database, not by application code.
voteSchema.index({ user: 1, target: 1 }, { unique: true });
export const Vote = mongoose.model('Vote', voteSchema);

const pollVoteSchema = new mongoose.Schema(
  {
    user: { type: ObjectId, ref: 'User', required: true },
    post: { type: ObjectId, ref: 'Post', required: true },
    option: { type: Number, required: true },
  },
  { timestamps: true },
);
pollVoteSchema.index({ user: 1, post: 1 }, { unique: true });
export const PollVote = mongoose.model('PollVote', pollVoteSchema);

const flagSchema = new mongoose.Schema(
  {
    user: { type: ObjectId, ref: 'User', required: true },
    targetType: { type: String, enum: ['post', 'comment'], required: true },
    target: { type: ObjectId, required: true },
    reason: { type: String, enum: FLAG_REASONS, required: true },
    note: { type: String, maxlength: 200 },
  },
  { timestamps: true },
);
flagSchema.index({ user: 1, target: 1 }, { unique: true });
flagSchema.index({ target: 1 });
export const Flag = mongoose.model('Flag', flagSchema);

// Public, append-only record of every moderation action.
const modLogSchema = new mongoose.Schema(
  {
    action: { type: String, enum: ['auto_hold', 'restore', 'remove', 'pin', 'unpin', 'reveal'], required: true },
    targetType: { type: String, enum: ['post', 'comment'], required: true },
    target: { type: ObjectId, required: true },
    post: { type: ObjectId },
    space: String,
    rule: Number,
    note: { type: String, maxlength: 300 },
    modHandle: String,
    banDays: { type: Number, default: 0 },
  },
  { timestamps: true },
);
modLogSchema.index({ createdAt: -1 });
export const ModLog = mongoose.model('ModLog', modLogSchema);

// Private record of every time an admin revealed a ghost author. Never shown publicly; the public
// mod log only says that a reveal happened. Admins can read it through /api/mod/reveals.
const revealLogSchema = new mongoose.Schema(
  {
    admin: { type: ObjectId, ref: 'User', required: true },
    targetType: { type: String, enum: ['post', 'comment'], required: true },
    target: { type: ObjectId, required: true },
    rule: { type: Number, required: true },
    reason: { type: String, required: true, maxlength: 300 },
    revealedHandle: { type: String, required: true },
  },
  { timestamps: true },
);
revealLogSchema.index({ createdAt: -1 });
export const RevealLog = mongoose.model('RevealLog', revealLogSchema);

const notificationSchema = new mongoose.Schema(
  {
    user: { type: ObjectId, ref: 'User', required: true },
    type: { type: String, enum: ['reply', 'milestone', 'mod', 'petition', 'pact', 'announcement'], required: true },
    text: { type: String, required: true },
    link: String,
    read: { type: Boolean, default: false },
  },
  { timestamps: true },
);
notificationSchema.index({ user: 1, createdAt: -1 });
notificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 60 });
export const Notification = mongoose.model('Notification', notificationSchema);

// Names and terms mods want auto-blocked (e.g. a student being targeted). Not public.
const blockedTermSchema = new mongoose.Schema(
  {
    term: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 60 },
    addedBy: String,
  },
  { timestamps: true },
);
export const BlockedTerm = mongoose.model('BlockedTerm', blockedTermSchema);

const saveSchema = new mongoose.Schema(
  {
    user: { type: ObjectId, ref: 'User', required: true },
    post: { type: ObjectId, ref: 'Post', required: true },
  },
  { timestamps: true },
);
saveSchema.index({ user: 1, post: 1 }, { unique: true });
saveSchema.index({ user: 1, createdAt: -1 });
export const Save = mongoose.model('Save', saveSchema);

// Subreddit-style wiki: a few long-lived pages mods maintain (freshers' guide, FAQs).
const wikiPageSchema = new mongoose.Schema(
  {
    slug: { type: String, required: true, unique: true },
    title: { type: String, required: true, maxlength: 120 },
    body: { type: String, default: '', maxlength: 20000 },
    updatedBy: String,
  },
  { timestamps: true },
);
export const WikiPage = mongoose.model('WikiPage', wikiPageSchema);

// Question of the Day — one document per IST day.
const dailyQuestionSchema = new mongoose.Schema(
  {
    day: { type: String, required: true, unique: true }, // 'YYYY-MM-DD' (IST)
    question: { type: String, required: true, maxlength: 140 },
    options: [{ text: { type: String, required: true, maxlength: 60 }, votes: { type: Number, default: 0 }, _id: false }],
    totalVotes: { type: Number, default: 0 },
    setBy: String,
  },
  { timestamps: true },
);
export const DailyQuestion = mongoose.model('DailyQuestion', dailyQuestionSchema);

const qotdVoteSchema = new mongoose.Schema(
  {
    user: { type: ObjectId, ref: 'User', required: true },
    day: { type: String, required: true },
    option: { type: Number, required: true },
  },
  { timestamps: true },
);
qotdVoteSchema.index({ user: 1, day: 1 }, { unique: true });
export const QotdVote = mongoose.model('QotdVote', qotdVoteSchema);
