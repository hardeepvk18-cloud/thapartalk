import webpush from 'web-push';
import { config } from '../config.js';
import { User } from '../models/User.js';
import { PushSubscription } from '../models/Push.js';
import { hit } from '../middleware/rateLimit.js';

let enabled = false;
let send = (sub, body, options) => webpush.sendNotification(sub, body, options);

/** Tests swap in a fake push service; it gets the same arguments as webpush.sendNotification. */
export function setPushSender(fn) {
  send = fn || ((sub, body, options) => webpush.sendNotification(sub, body, options));
}

export function initPush() {
  const { publicKey, privateKey, subject } = config.vapid;
  if (!publicKey || !privateKey) {
    console.warn('Phone notifications are off: set VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY (run `npm run vapid`).');
    return false;
  }
  webpush.setVapidDetails(subject, publicKey, privateKey);
  enabled = true;
  return true;
}

export const pushEnabled = () => enabled;

/** Sends to a list of subscriptions, 25 at a time. Dead subscriptions (404/410) are deleted. */
async function sendToSubscriptions(subs, payload) {
  const body = JSON.stringify(payload);
  let sent = 0;
  let failed = 0;
  for (let i = 0; i < subs.length; i += 25) {
    await Promise.all(
      subs.slice(i, i + 25).map(async (s) => {
        try {
          await send({ endpoint: s.endpoint, keys: s.keys }, body, { TTL: 6 * 3600, urgency: 'normal' });
          sent += 1;
        } catch (err) {
          failed += 1;
          if (err.statusCode === 404 || err.statusCode === 410) await PushSubscription.deleteOne({ _id: s._id });
          else await PushSubscription.updateOne({ _id: s._id }, { $inc: { failCount: 1 } });
        }
      }),
    );
  }
  return { sent, failed };
}

/**
 * Personal notifications (a reply, a petition update) to specific people who keep that category on.
 * Capped at 6 a day per person so a busy thread can't flood someone's phone.
 */
export async function pushToUsers(userIds, payload, category) {
  if (!enabled || !userIds.length) return { sent: 0, failed: 0 };
  const optedOut = await User.find({ _id: { $in: userIds }, [`pushPrefs.${category}`]: false }, { _id: 1 }).lean();
  const skip = new Set(optedOut.map((u) => String(u._id)));
  const wanted = userIds.map(String).filter((id) => !skip.has(id) && hit('push-personal', id, 24 * 3600e3, 6));
  if (!wanted.length) return { sent: 0, failed: 0 };
  const subs = await PushSubscription.find({ user: { $in: wanted } }).lean();
  return sendToSubscriptions(subs, payload);
}

/** The daily picks: everyone who allowed notifications and hasn't turned the daily picks off. */
export async function pushToEveryone(payload) {
  if (!enabled) return { sent: 0, failed: 0 };
  const optedOut = await User.find({ 'pushPrefs.daily': false }, { _id: 1 }).lean();
  const subs = await PushSubscription.find({ user: { $nin: optedOut.map((u) => u._id) } }).lean();
  return sendToSubscriptions(subs, payload);
}
