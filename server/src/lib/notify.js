import { Notification } from '../models/misc.js';

export async function notify(userId, { type, text, link }) {
  if (!userId) return;
  try {
    await Notification.create({ user: userId, type, text, link });
  } catch (err) {
    // A failed notification should never fail the request that triggered it.
    console.error('notify failed', err.message);
  }
}
