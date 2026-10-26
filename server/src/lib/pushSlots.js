// The two daily phone notifications: the admin picks a post for 1 pm and/or 9 pm (IST).
// If nothing is picked for 9 pm, the day's top post goes out automatically, so a busy day never
// breaks the habit. Each slot is claimed atomically, so it is sent at most once.
import { config } from '../config.js';
import { Post } from '../models/Post.js';
import { User } from '../models/User.js';
import { PushSlot } from '../models/Push.js';
import { istDay } from './campus.js';
import { pushEnabled, pushToEveryone } from './push.js';

export const SLOTS = { 13: '1 pm', 21: '9 pm' };
const LATE_LIMIT_MS = 2 * 3600e3; // after a server outage, don't send a 1 pm pick at 6 pm

export const slotTime = (day, slot) => new Date(`${day}T${slot}:00:00+05:30`);

/** Today's top post, skipping confessions and anything posted by admins or desk accounts. */
export async function pickTopPost(now = new Date()) {
  const [staff, alreadySent] = await Promise.all([
    User.find({ $or: [{ role: 'admin' }, { desk: { $ne: null } }] }, { _id: 1 }).lean(),
    PushSlot.find({ createdAt: { $gte: new Date(now.getTime() - 7 * 864e5) } }, { post: 1 }).lean(),
  ]);
  return Post.findOne({
    status: 'live',
    space: { $ne: 'confessions' },
    createdAt: { $gte: new Date(now.getTime() - 864e5) },
    author: { $nin: staff.map((u) => u._id) },
    _id: { $nin: alreadySent.map((s) => s.post) },
  })
    .sort({ score: -1, commentCount: -1 })
    .lean();
}

export function payloadFor(post, headline) {
  return { title: config.appName, body: headline || post.title, url: `/p/${post._id}`, tag: `daily-${post._id}` };
}

export async function runPushSlots(now = new Date()) {
  if (!pushEnabled()) return [];
  const day = istDay(now);
  const done = [];
  for (const slot of Object.keys(SLOTS)) {
    const at = slotTime(day, slot);
    if (now < at || now - at > LATE_LIMIT_MS) continue;

    if (slot === '21' && !(await PushSlot.exists({ day, slot }))) {
      const top = await pickTopPost(now);
      if (top) await PushSlot.create({ day, slot, post: top._id, auto: true, chosenBy: 'auto' }).catch(() => {}); // lost a race: fine
    }

    const job = await PushSlot.findOneAndUpdate({ day, slot, status: 'pending' }, { $set: { status: 'sending' } }, { new: true });
    if (!job) continue;
    const post = await Post.findOne({ _id: job.post, status: 'live' }).lean();
    if (!post) {
      await PushSlot.updateOne({ _id: job._id }, { $set: { status: 'skipped', note: 'The post was removed before sending' } });
      continue;
    }
    const r = await pushToEveryone(payloadFor(post, job.headline));
    await PushSlot.updateOne({ _id: job._id }, { $set: { status: 'sent', sent: r.sent, failed: r.failed, sentAt: new Date() } });
    done.push({ slot, ...r });
  }
  return done;
}
