import mongoose from 'mongoose';

// A post the admin has queued to go live later. The scheduler claims due rows atomically
// (pending → publishing), so even two server instances never publish the same row twice.
const scheduledPostSchema = new mongoose.Schema(
  {
    author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    // Already-validated post input (space, type, title, body, poll, link, isGhost).
    payload: { type: Object, required: true },
    publishAt: { type: Date, required: true },
    status: { type: String, enum: ['pending', 'publishing', 'published', 'failed', 'cancelled'], default: 'pending' },
    claimedAt: Date,
    post: { type: mongoose.Schema.Types.ObjectId, ref: 'Post' },
    error: String,
  },
  { timestamps: true },
);

scheduledPostSchema.index({ status: 1, publishAt: 1 });

export const ScheduledPost = mongoose.model('ScheduledPost', scheduledPostSchema);
