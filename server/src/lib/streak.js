import { User } from '../models/User.js';
import { istDay, nextStreak } from './campus.js';

/**
 * Record that the user did something today. Posting, commenting, voting and answering the
 * question of the day all count. The update is conditional on the stored day, so two requests
 * at the same moment can't both increment the streak.
 */
export async function touchStreak(user) {
  const today = istDay();
  if (!user || user.streakDay === today) return;
  const next = nextStreak({ count: user.streakCount, day: user.streakDay }, today);
  try {
    const res = await User.updateOne(
      { _id: user._id, streakDay: user.streakDay ?? null },
      { $set: { streakCount: next.count, streakDay: next.day } },
    );
    if (res.modifiedCount) {
      user.streakCount = next.count;
      user.streakDay = next.day;
    }
  } catch (err) {
    console.error('streak update failed', err.message);
  }
}
