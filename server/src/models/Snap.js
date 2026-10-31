import mongoose from 'mongoose';
import { config } from '../config.js';

// Campus Snaps: a photo with an optional caption that lives for SNAP_HOURS (72 at launch, then 24).
// An admin can star one into Highlights, which keeps it for 30 days. The scheduler deletes expired
// snaps and their image files; the TTL index is only a backstop if that ever falls behind.
export const snapLifetimeMs = () => config.snapHours * 60 * 60 * 1000;
export const HIGHLIGHT_MS = 30 * 24 * 60 * 60 * 1000;
export const DAY_MS = 24 * 60 * 60 * 1000;
export const REACTIONS = ['fire', 'laugh', 'heart'];

const snapSchema = new mongoose.Schema(
  {
    author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    image: { type: String, default: null }, // file name inside the upload dir, e.g. snap-<hex>.webp; null for a text snap
    caption: { type: String, default: '', maxlength: 120 },
    // Text snaps ("what's happening now" without a photo): a line of text on a coloured background.
    text: { type: String, default: '', maxlength: 180 },
    bg: { type: Number, default: 0 }, // index into the client's background palette
    status: { type: String, enum: ['live', 'hidden'], default: 'live' },
    // in-photo: someone said "I'm in this" (hidden at once); reports: enough reports piled up.
    hiddenReason: { type: String, enum: ['in-photo', 'reports', null], default: null },
    reportCount: { type: Number, default: 0 },
    highlighted: { type: Boolean, default: false },
    views: { type: Number, default: 0 },
    reactions: { fire: { type: Number, default: 0 }, laugh: { type: Number, default: 0 }, heart: { type: Number, default: 0 } },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);
snapSchema.index({ status: 1, expiresAt: 1, createdAt: -1 });
snapSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 6 * 60 * 60 });

// One row per person per snap, so views, reactions and reports each count once.
const snapSeenSchema = new mongoose.Schema({
  snap: { type: mongoose.Schema.Types.ObjectId, ref: 'Snap', required: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  reaction: { type: String, enum: [...REACTIONS, null], default: null },
  reported: { type: String, enum: ['in-photo', 'other', null], default: null },
  expiresAt: { type: Date, required: true },
});
snapSeenSchema.index({ snap: 1, user: 1 }, { unique: true });
snapSeenSchema.index({ user: 1, snap: 1 });
snapSeenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 6 * 60 * 60 });

export const Snap = mongoose.model('Snap', snapSchema);
export const SnapSeen = mongoose.model('SnapSeen', snapSeenSchema);
