import { Notification } from '../models/misc.js';
import { pushToUsers } from './push.js';

// Which in-app notifications also go to the phone, and under which setting.
const PUSH_CATEGORY = { reply: 'replies', petition: 'petitions', pact: 'pact' };

export async function notify(userId, { type, text, link }) {
  if (!userId) return;
  try {
    await Notification.create({ user: userId, type, text, link });
    if (PUSH_CATEGORY[type]) {
      pushToUsers([userId], { title: 'CampusTalk', body: text, url: link, tag: link }, PUSH_CATEGORY[type]).catch((err) =>
        console.error('push failed', err.message),
      );
    }
  } catch (err) {
    // A failed notification should never fail the request that triggered it.
    console.error('notify failed', err.message);
  }
}
