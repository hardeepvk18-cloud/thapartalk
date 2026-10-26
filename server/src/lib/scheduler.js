import { ScheduledPost } from '../models/ScheduledPost.js';
import { User } from '../models/User.js';
import { HttpError } from './http.js';
import { createPost } from './publish.js';
import { runPushSlots } from './pushSlots.js';
import { cleanupExpiredSnaps } from '../routes/snaps.js';

const STUCK_MS = 5 * 60 * 1000;

/** Publishes every scheduled post that is due. Safe to run on several servers at once. */
export async function publishDueScheduledPosts(now = new Date(), { max = 25 } = {}) {
  // A row left in "publishing" means a server died mid-publish. Don't guess whether the post
  // made it: mark it failed so the admin can check the feed before re-scheduling.
  await ScheduledPost.updateMany(
    { status: 'publishing', claimedAt: { $lt: new Date(now.getTime() - STUCK_MS) } },
    { $set: { status: 'failed', error: 'Interrupted while publishing. Check the feed before scheduling it again.' } },
  );

  let published = 0;
  for (let i = 0; i < max; i += 1) {
    const job = await ScheduledPost.findOneAndUpdate(
      { status: 'pending', publishAt: { $lte: now } },
      { $set: { status: 'publishing', claimedAt: new Date() } },
      { sort: { publishAt: 1 }, new: true },
    );
    if (!job) break;
    try {
      const author = await User.findById(job.author);
      if (!author) throw new HttpError(400, 'The posting account no longer exists');
      const post = await createPost(author, job.payload, { now: new Date() });
      job.status = 'published';
      job.post = post._id;
      published += 1;
    } catch (err) {
      job.status = 'failed';
      job.error = String(err.message || err).slice(0, 300);
    }
    await job.save();
  }
  return published;
}

export function startScheduler({ intervalMs = 30_000 } = {}) {
  const tick = () => {
    publishDueScheduledPosts().catch((err) => console.error('Scheduler error:', err));
    runPushSlots().catch((err) => console.error('Push slot error:', err));
    cleanupExpiredSnaps().catch((err) => console.error('Snap cleanup error:', err));
  };
  tick();
  return setInterval(tick, intervalMs).unref();
}
