// Thapar Pact: monthly compatibility matching.
//   The form for cycle "2026-10" is open for all of October (IST); results go out on 1 November
//   at 8 pm. Everyone gets up to three matches, each with a compatibility % and a per-category
//   breakdown. Contact details appear only when both people press Connect.
import { PACT_CATEGORIES, PACT_QUESTIONS, PACT_MAX_WOMEN, PACT_MAX_MEN, PACT_REVEAL_HOUR_IST, YEARS } from '../constants.js';
import { PactCycle, PactSubmission, PactMatch } from '../models/Pact.js';
import { notify } from './notify.js';
import { istDay } from './campus.js';

export const cycleIdFor = (now = new Date()) => istDay(now).slice(0, 7);

export function nextCycleId(id) {
  const [y, m] = id.split('-').map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
}

export function previousCycleId(id) {
  const [y, m] = id.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}

/** Results for a cycle go out on the 1st of the next month at 8 pm IST. */
export const revealAtFor = (id) => new Date(`${nextCycleId(id)}-01T${String(PACT_REVEAL_HOUR_IST).padStart(2, '0')}:00:00+05:30`);

/** Whole years between a YYYY-MM-DD birth date and the given day. */
export function ageOn(dob, day = istDay()) {
  const [by, bm, bd] = dob.split('-').map(Number);
  const [y, m, d] = day.split('-').map(Number);
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
}

const wants = { men: 'man', women: 'woman' };
const yearIndex = (y) => YEARS.indexOf(y);

export function eligible(a, b) {
  if (String(a.user) === String(b.user)) return false;
  if (wants[a.lookingFor] !== b.gender || wants[b.lookingFor] !== a.gender) return false;
  const gap = Math.abs(yearIndex(a.year) - yearIndex(b.year));
  if ((a.yearPref === 'near' || b.yearPref === 'near') && gap > 1) return false;
  return true;
}

/** Each answer pair scores 1 when equal and 0 when opposite ends; categories are weighted to 100. */
export function compatibility(a, b) {
  const cats = {};
  let score = 0;
  for (const c of PACT_CATEGORIES) {
    const idx = PACT_QUESTIONS.map((q, i) => (q.cat === c.id ? i : -1)).filter((i) => i >= 0);
    const sim = idx.reduce((sum, i) => sum + (1 - Math.abs(a.answers[i] - b.answers[i]) / 4), 0) / idx.length;
    cats[c.id] = Math.round(sim * 100);
    score += sim * c.weight;
  }
  return { score: Math.round(score), cats };
}

/**
 * Greedy pairing: take every eligible pair, best first, and keep it while both people have
 * fewer than the maximum. Then anyone still without a match gets their single best option,
 * even if that person already has three, so nobody who could be matched is left out.
 */
export function buildPairs(subs) {
  // Girls are usually far fewer, so a symmetric cap leaves most boys with no match. Letting the
  // scarcer side hold more matches spreads them across more boys, so many more boys get at least one.
  const capOf = (s) => (s.gender === 'woman' ? PACT_MAX_WOMEN : PACT_MAX_MEN);
  const pairs = [];
  for (let i = 0; i < subs.length; i += 1) {
    for (let j = i + 1; j < subs.length; j += 1) {
      if (eligible(subs[i], subs[j])) pairs.push({ a: subs[i], b: subs[j], ...compatibility(subs[i], subs[j]) });
    }
  }
  pairs.sort((x, y) => y.score - x.score);
  const count = new Map();
  const n = (s) => count.get(String(s.user)) || 0;
  const bump = (s) => count.set(String(s.user), n(s) + 1);
  const kept = [];
  const used = new Set();
  for (const p of pairs) {
    if (n(p.a) < capOf(p.a) && n(p.b) < capOf(p.b)) {
      kept.push(p);
      used.add(p);
      bump(p.a);
      bump(p.b);
    }
  }
  for (const s of subs) {
    if (n(s) > 0) continue;
    const best = pairs.find((p) => !used.has(p) && (p.a === s || p.b === s));
    if (best) {
      kept.push(best);
      used.add(best);
      bump(best.a);
      bump(best.b);
    }
  }
  return kept;
}

/** Runs once per cycle when its reveal time has passed. Kept for tests; the scheduler no longer calls it. */
export async function runPactReveal(now = new Date()) {
  const id = previousCycleId(cycleIdFor(now));
  if (now < revealAtFor(id)) return null;
  const cycle = await PactCycle.findOneAndUpdate({ _id: id, status: 'open' }, { $set: { status: 'matching' } }, { new: true });
  if (!cycle) return null;
  return finishMatching(id);
}

/** Admin presses "Run matching": closes this round's form and makes the matches now. Once per cycle. */
export async function runPactNow(cycleId, adminHandle) {
  await PactCycle.updateOne({ _id: cycleId }, { $setOnInsert: { _id: cycleId, revealAt: revealAtFor(cycleId), status: 'open' } }, { upsert: true });
  const cycle = await PactCycle.findOneAndUpdate(
    { _id: cycleId, status: 'open' },
    { $set: { status: 'matching', ranBy: adminHandle } },
    { new: true },
  );
  if (!cycle) return null;
  return finishMatching(cycleId);
}

async function finishMatching(id) {
  const subs = await PactSubmission.find({ cycle: id }).lean();
  const pairs = buildPairs(subs);
  if (pairs.length) {
    await PactMatch.insertMany(
      pairs.map((p) => {
        const [x, y] = [p.a.user, p.b.user].sort((u, v) => String(u).localeCompare(String(v)));
        return { cycle: id, users: [x, y], score: p.score, cats: p.cats };
      }),
      { ordered: false },
    ).catch((err) => {
      if (err.code !== 11000) throw err; // a pair already stored by an earlier, interrupted run
    });
  }
  await PactCycle.updateOne({ _id: id }, { $set: { status: 'revealed', participants: subs.length, matchedAt: new Date() } });

  const matched = new Set(pairs.flatMap((p) => [String(p.a.user), String(p.b.user)]));
  for (const s of subs) {
    notify(s.user, {
      type: 'pact',
      text: matched.has(String(s.user)) ? 'Your Thapar Pact matches are out — see who thinks like you.' : 'Thapar Pact results are out. No match this time. Join this month’s round for another chance.',
      link: '/pact',
    });
  }
  return { cycle: id, participants: subs.length, pairs: pairs.length };
}
