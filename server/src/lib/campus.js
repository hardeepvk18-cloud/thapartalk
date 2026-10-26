// Date helpers on campus time (IST), plus the pure logic behind streaks and the daily question.
// Kept free of DB code so it can be unit-tested directly.

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/** 'YYYY-MM-DD' for the given moment in IST. */
export function istDay(date = new Date()) {
  return new Date(new Date(date).getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

export function addDays(day, n) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** The UTC instant when the given IST day starts. */
export function istDayStart(day) {
  return new Date(new Date(`${day}T00:00:00Z`).getTime() - IST_OFFSET_MS);
}

/**
 * Streak after being active on `today`.
 * Same day → unchanged; the day after the last active day → +1; any gap → back to 1.
 */
export function nextStreak({ count = 0, day = null } = {}, today) {
  if (day === today) return { count, day };
  if (day && addDays(day, 1) === today) return { count: count + 1, day: today };
  return { count: 1, day: today };
}

/** A streak only counts as current if the user was active today or yesterday. */
export function currentStreak({ count = 0, day = null } = {}, today) {
  if (!day) return 0;
  return day === today || addDays(day, 1) === today ? count : 0;
}

/**
 * Deterministic pick from the question bank: walks the bank one question per day, so a question
 * only repeats after the whole bank has been used, and every server agrees on today's question.
 */
export function bankIndexFor(day, length) {
  const dayNumber = Math.floor(new Date(`${day}T00:00:00Z`).getTime() / 864e5);
  return ((dayNumber % length) + length) % length;
}

/** Monday of the IST week containing `day` — the hostel leaderboard resets every Monday. */
export function weekStartDay(day) {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(day, -((weekday + 6) % 7));
}

/** Leaderboard points: a post is worth 2 + its upvotes, a comment 1 + its upvotes. Downvotes never subtract. */
export function activityPoints({ postScore = 0, posts = 0, commentScore = 0, comments = 0 }) {
  return postScore + 2 * posts + commentScore + comments;
}
