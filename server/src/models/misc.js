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
    action: { type: String, enum: ['auto_hold', 'restore', 'remove'], required: true },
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

const notificationSchema = new mongoose.Schema(
  {
    user: { type: ObjectId, ref: 'User', required: true },
    type: { type: String, enum: ['reply', 'milestone', 'mod'], required: true },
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
