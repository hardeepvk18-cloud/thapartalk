import { DailyActive, Visit } from '../models/Analytics.js';
import { istDay } from './campus.js';

/** "reddit", "wa-petition", "insta_story" … anything else becomes null. */
export function cleanRef(ref) {
  const r = String(ref ?? '').trim().toLowerCase();
  return /^[a-z0-9][a-z0-9_-]{0,39}$/.test(r) ? r : null;
}

// Each user is written at most once per IST day per server process; the unique index covers the rest.
const seen = new Set();
let seenDay = null;

export function markActive(userId) {
  const day = istDay();
  if (day !== seenDay) {
    seen.clear();
    seenDay = day;
  }
  const key = String(userId);
  if (seen.has(key)) return;
  seen.add(key);
  DailyActive.updateOne({ day, user: userId }, { $setOnInsert: { day, user: userId } }, { upsert: true }).catch((err) => {
    if (err.code !== 11000) console.error('markActive failed', err.message);
  });
}

export async function countVisit(ref) {
  const day = istDay();
  await Visit.updateOne({ day, ref: cleanRef(ref) || 'direct' }, { $inc: { count: 1 } }, { upsert: true });
}
