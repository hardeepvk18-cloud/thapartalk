import { Router } from 'express';
import { z } from 'zod';
import { PACT_CATEGORIES, PACT_QUESTIONS, YEARS } from '../constants.js';
import { PactCycle, PactSubmission, PactMatch } from '../models/Pact.js';
import { User } from '../models/User.js';
import { HttpError, assertObjectId } from '../lib/http.js';
import { notify } from '../lib/notify.js';
import { cycleIdFor, revealAtFor, ageOn } from '../lib/pact.js';
import { requireAuth, requireMember } from '../middleware/auth.js';
import { rateLimit } from '../middleware/rateLimit.js';

const router = Router();

/** A match as one side sees it. The other person's Instagram appears only once both connected. */
async function matchesFor(user, cycleId) {
  const rows = await PactMatch.find({ cycle: cycleId, users: user._id }).sort({ score: -1 }).lean();
  if (!rows.length) return [];
  const otherIds = rows.map((m) => m.users.find((u) => String(u) !== String(user._id)));
  const [others, subs] = await Promise.all([
    User.find({ _id: { $in: otherIds } }, { handle: 1, avatarSeed: 1 }).lean(),
    PactSubmission.find({ cycle: cycleId, user: { $in: otherIds } }, { user: 1, year: 1, instagram: 1 }).lean(),
  ]);
  const byId = new Map(others.map((o) => [String(o._id), o]));
  const subById = new Map(subs.map((s) => [String(s.user), s]));
  return rows.map((m, i) => {
    const otherId = String(otherIds[i]);
    const me = m.connects.some((c) => String(c) === String(user._id));
    const them = m.connects.some((c) => String(c) === otherId);
    const other = byId.get(otherId);
    const sub = subById.get(otherId);
    return {
      id: String(m._id),
      handle: other?.handle ?? '[deleted]',
      avatarSeed: other?.avatarSeed ?? null,
      year: sub?.year ?? '',
      score: m.score,
      cats: m.cats,
      iConnected: me,
      theyConnected: them,
      instagram: me && them ? sub?.instagram ?? null : null,
    };
  });
}

router.get('/', async (req, res) => {
  const cycleId = cycleIdFor();
  const [lastRevealed, current] = await Promise.all([
    PactCycle.findOne({ status: 'revealed' }).sort({ _id: -1 }).lean(),
    PactCycle.findById(cycleId).lean(),
  ]);
  // Prefer the cycle's stored reveal date (an admin can set it per round); fall back to the default.
  const revealAt = current?.revealAt || revealAtFor(cycleId);
  const base = { cycle: { id: cycleId, revealAt }, questions: PACT_QUESTIONS, categories: PACT_CATEGORIES, years: YEARS };

  // Guests can see the round and its reveal date, but have no answers or matches of their own.
  if (!req.user) {
    return res.json({
      ...base,
      joined: false,
      answers: null,
      results: lastRevealed ? { cycle: lastRevealed._id, revealedAt: lastRevealed.matchedAt, matches: [] } : null,
    });
  }

  const [mine, last] = await Promise.all([
    PactSubmission.findOne({ cycle: cycleId, user: req.user._id }).lean(),
    PactSubmission.findOne({ user: req.user._id }).sort({ createdAt: -1 }).lean(),
  ]);
  const pick = (s) => s && { gender: s.gender, lookingFor: s.lookingFor, year: s.year, yearPref: s.yearPref, instagram: s.instagram, answers: s.answers };
  res.json({
    ...base,
    joined: !!mine,
    // This month's answers, or last month's to pre-fill the form.
    answers: pick(mine) || pick(last) || null,
    results: lastRevealed ? { cycle: lastRevealed._id, revealedAt: lastRevealed.matchedAt, matches: await matchesFor(req.user, lastRevealed._id) } : null,
  });
});

const submitSchema = z.object({
  dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter your date of birth'),
  gender: z.enum(['man', 'woman']),
  lookingFor: z.enum(['men', 'women']),
  year: z.enum(YEARS),
  yearPref: z.enum(['any', 'near']).default('any'),
  instagram: z
    .string()
    .trim()
    .transform((v) => v.replace(/^@/, '').toLowerCase())
    .pipe(z.string().regex(/^[a-z0-9._]{1,30}$/, 'Enter a valid Instagram username')),
  answers: z.array(z.number().int().min(1).max(5)).length(PACT_QUESTIONS.length, `Answer all ${PACT_QUESTIONS.length} questions`),
});

router.post(
  '/',
  requireMember,
  rateLimit({ name: 'pact-submit', windowMs: 60 * 60 * 1000, max: 10 }),
  async (req, res) => {
    const { dob, ...input } = submitSchema.parse(req.body);
    // The age check happens here and the date of birth is never saved.
    const age = ageOn(dob);
    if (!(age >= 18 && age < 100)) throw new HttpError(403, 'Thapar Pact is only for students who are 18 or older.');
    const cycleId = cycleIdFor();
    const cycle = await PactCycle.findById(cycleId).lean();
    if (cycle && cycle.status !== 'open') throw new HttpError(403, 'This round has closed. Matching has already been run.');
    await PactCycle.updateOne({ _id: cycleId }, { $setOnInsert: { _id: cycleId, revealAt: revealAtFor(cycleId), status: 'open' } }, { upsert: true });
    await PactSubmission.updateOne({ cycle: cycleId, user: req.user._id }, { $set: { ...input, cycle: cycleId, user: req.user._id } }, { upsert: true });
    res.json({ ok: true, cycle: cycleId, revealAt: revealAtFor(cycleId) });
  },
);

router.delete('/', requireAuth, async (req, res) => {
  const cycle = await PactCycle.findById(cycleIdFor()).lean();
  if (cycle && cycle.status !== 'open') throw new HttpError(403, 'This round has closed. Matching has already been run.');
  await PactSubmission.deleteOne({ cycle: cycleIdFor(), user: req.user._id });
  res.json({ ok: true });
});

router.post('/matches/:id/connect', requireMember, async (req, res) => {
  const id = assertObjectId(req.params.id, 'match');
  // Only the first press notifies the other person; pressing again changes nothing.
  let m = await PactMatch.findOneAndUpdate(
    { _id: id, users: req.user._id, connects: { $ne: req.user._id } },
    { $push: { connects: req.user._id } },
    { new: true },
  );
  const firstPress = !!m;
  if (!m) m = await PactMatch.findOne({ _id: id, users: req.user._id });
  if (!m) throw new HttpError(404, 'That match doesn’t exist');
  const other = m.users.find((u) => String(u) !== String(req.user._id));
  const both = m.connects.length === 2;
  if (firstPress) notify(other, {
    type: 'pact',
    text: both ? 'You both pressed Connect — you can see each other’s Instagram now.' : 'One of your Thapar Pact matches wants to connect.',
    link: '/pact',
  });
  const [mine] = (await matchesFor(req.user, m.cycle)).filter((x) => x.id === String(m._id));
  res.json({ match: mine });
});

export default router;
