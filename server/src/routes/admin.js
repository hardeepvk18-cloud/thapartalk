// Admin-only tools for seeding the board: post as yourself, anonymously, or as an official desk
// account, right now or at a scheduled time.
import { Router } from 'express';
import { z } from 'zod';
import { User } from '../models/User.js';
import { ScheduledPost } from '../models/ScheduledPost.js';
import { HttpError, assertObjectId } from '../lib/http.js';
import { postFields, refinePost, checkPostContent, createPost } from '../lib/publish.js';
import { identities, resolveIdentity, planBulk } from '../lib/adminSchedule.js';
import { requireAdmin } from '../middleware/auth.js';
import { Post } from '../models/Post.js';
import { PushSlot, PushSubscription } from '../models/Push.js';
import { istDay, addDays } from '../lib/campus.js';
import { SLOTS, slotTime, pickTopPost } from '../lib/pushSlots.js';
import { pushEnabled, pushToEveryone } from '../lib/push.js';
import { DailyActive, Visit } from '../models/Analytics.js';
import { Comment } from '../models/Comment.js';
import { Notification } from '../models/misc.js';
import { config } from '../config.js';
import { Petition, Signature } from '../models/Petition.js';
import { PactCycle, PactSubmission } from '../models/Pact.js';
import { cycleIdFor, runPactNow } from '../lib/pact.js';
import { PACT_QUESTIONS } from '../constants.js';

const router = Router();
router.use(requireAdmin);

router.get('/identities', async (req, res) => {
  res.json({ identities: (await identities(req.user)).map(({ id, label, isGhost }) => ({ id, label, isGhost })) });
});

const adminPostSchema = postFields
  .omit({ isGhost: true })
  .extend({
    as: z.string().min(1).max(40),
    // Omit (or send a time in the past) to publish immediately.
    publishAt: z.coerce.date().optional(),
  })
  .superRefine(refinePost);

router.post('/posts', async (req, res) => {
  const { as, publishAt, ...rest } = adminPostSchema.parse(req.body);
  const { user, isGhost } = await resolveIdentity(req.user, as);
  const input = { ...rest, isGhost };

  if (publishAt && publishAt.getTime() > Date.now() + 30_000) {
    await checkPostContent(input); // fail now, not silently at 3 am
    const job = await ScheduledPost.create({ author: user._id, createdBy: req.user._id, payload: input, publishAt });
    return res.status(201).json({ scheduled: { id: String(job._id), publishAt: job.publishAt } });
  }
  const post = await createPost(user, input);
  res.status(201).json({ post: { id: String(post._id) } });
});

router.post('/scheduled/bulk', async (req, res) => {
  const { text } = z.object({ text: z.string().max(50_000) }).parse(req.body);
  const { docs, errors, skipped, total } = await planBulk(req.user, text);
  if (!total && !errors.length) throw new HttpError(400, 'Paste at least one line');
  if (errors.length) {
    return res.status(400).json({ error: `Fix ${errors.length} ${errors.length === 1 ? 'line' : 'lines'} first — nothing was scheduled`, errors });
  }
  if (docs.length > 200) throw new HttpError(400, 'Up to 200 posts at a time');
  if (docs.length) await ScheduledPost.insertMany(docs);
  res.status(201).json({ count: docs.length, skipped: skipped.length });
});

function serializeJob(job) {
  return {
    id: String(job._id),
    as: job.payload.isGhost ? 'Anonymous' : job.author?.handle ?? '[deleted]',
    space: job.payload.space,
    type: job.payload.type,
    title: job.payload.title,
    body: job.payload.body || '',
    pollOptions: job.payload.poll?.options || null,
    publishAt: job.publishAt,
    status: job.status,
    error: job.error || null,
    postId: job.post ? String(job.post) : null,
  };
}

router.get('/scheduled', async (req, res) => {
  const { view } = z.object({ view: z.enum(['upcoming', 'recent']).default('upcoming') }).parse(req.query);
  const rows =
    view === 'upcoming'
      ? await ScheduledPost.find({ status: { $in: ['pending', 'publishing'] } }).sort({ publishAt: 1 }).limit(200).populate('author', 'handle')
      : await ScheduledPost.find({ status: { $in: ['published', 'failed', 'cancelled'] } }).sort({ updatedAt: -1 }).limit(50).populate('author', 'handle');
  res.json({ items: rows.map(serializeJob) });
});

router.delete('/scheduled/:id', async (req, res) => {
  const job = await ScheduledPost.findOneAndUpdate(
    { _id: assertObjectId(req.params.id, 'scheduled post'), status: 'pending' },
    { $set: { status: 'cancelled' } },
    { new: true },
  );
  if (!job) throw new HttpError(404, 'Already published or cancelled');
  res.json({ ok: true });
});

// ---------- Growth numbers (the ones worth putting on a resume) ----------

// ----- Thapar Pact: admins see submitted answers (never Instagram or DOB) and run matching by hand -----

router.get('/pact', async (req, res) => {
  const cycleId = cycleIdFor();
  const [cycle, subs] = await Promise.all([
    PactCycle.findById(cycleId).lean(),
    PactSubmission.find({ cycle: cycleId }, { instagram: 0, cycle: 0 }).sort({ createdAt: 1 }).limit(1000).populate('user', 'handle').lean(),
  ]);
  res.json({
    cycle: {
      id: cycleId,
      status: cycle?.status || 'open',
      matchedAt: cycle?.matchedAt || null,
      ranBy: cycle?.ranBy || null,
    },
    questions: PACT_QUESTIONS.map((q) => q.text),
    submissions: subs.map((s) => ({
      id: String(s._id),
      handle: s.user?.handle ?? '[deleted]',
      gender: s.gender,
      lookingFor: s.lookingFor,
      year: s.year,
      yearPref: s.yearPref,
      answers: s.answers,
      createdAt: s.createdAt,
    })),
  });
});

router.post('/pact/run', async (req, res) => {
  z.object({ confirm: z.literal(true) }).parse(req.body);
  const result = await runPactNow(cycleIdFor(), req.user.handle);
  if (!result) throw new HttpError(400, 'Matching has already been run for this round');
  res.json({ ok: true, ...result });
});

router.get('/stats', async (req, res) => {
  const today = istDay();
  const days = Array.from({ length: 30 }, (_, i) => addDays(today, i - 29));
  const from = days[0];
  const since30 = new Date(Date.now() - 30 * 864e5);
  const since7 = new Date(Date.now() - 7 * 864e5);
  const realUsers = { onboarded: true, desk: null };

  const [members, activeByDay, weekly, signupsByDay, cohort, visits, signupsByRef, posts7, comments7, signatures7, livePetitions, pactJoined] = await Promise.all([
    User.countDocuments(realUsers),
    DailyActive.aggregate([{ $match: { day: { $gte: from } } }, { $group: { _id: '$day', n: { $sum: 1 } } }]),
    DailyActive.distinct('user', { day: { $gte: addDays(today, -6) } }),
    User.aggregate([
      { $match: { ...realUsers, createdAt: { $gte: since30 } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: '+05:30' } }, n: { $sum: 1 } } },
    ]),
    // Retention: people who joined 8-14 days ago, and how many came back in the last 7 days.
    User.find({ ...realUsers, createdAt: { $gte: new Date(Date.now() - 14 * 864e5), $lt: new Date(Date.now() - 8 * 864e5) } }, { _id: 1 }).lean(),
    Visit.aggregate([{ $match: { day: { $gte: from } } }, { $group: { _id: '$ref', n: { $sum: '$count' } } }]),
    User.aggregate([{ $match: { ...realUsers, createdAt: { $gte: since30 } } }, { $group: { _id: { $ifNull: ['$signupRef', 'direct'] }, n: { $sum: 1 } } }]),
    Post.countDocuments({ createdAt: { $gte: since7 } }),
    Comment.countDocuments({ createdAt: { $gte: since7 } }),
    Signature.countDocuments({ createdAt: { $gte: since7 } }),
    Petition.countDocuments({ status: 'live' }),
    PactSubmission.countDocuments({ cycle: cycleIdFor() }),
  ]);

  const retained = cohort.length
    ? await DailyActive.distinct('user', { user: { $in: cohort.map((u) => u._id) }, day: { $gte: addDays(today, -6) } })
    : [];
  const byDay = (rows) => {
    const m = new Map(rows.map((r) => [r._id, r.n]));
    return days.map((day) => ({ day, n: m.get(day) || 0 }));
  };
  const visitMap = new Map(visits.map((v) => [v._id, v.n]));
  const signupMap = new Map(signupsByRef.map((v) => [v._id, v.n]));
  const refs = [...new Set([...visitMap.keys(), ...signupMap.keys()])]
    .map((ref) => ({ ref, visits: visitMap.get(ref) || 0, signups: signupMap.get(ref) || 0 }))
    .sort((a, b) => b.signups - a.signups || b.visits - a.visits);

  const active = byDay(activeByDay);
  res.json({
    members,
    dauToday: active.at(-1).n,
    wau: weekly.length,
    retention: { cohort: cohort.length, returned: retained.length },
    week: { posts: posts7, comments: comments7, signatures: signatures7 },
    livePetitions,
    pactJoined,
    active,
    signups: byDay(signupsByDay),
    refs,
  });
});

// ---------- Broadcast announcement: in-app notification + phone push to everyone ----------

router.post('/announce', async (req, res) => {
  const { text, link } = z
    .object({ text: z.string().trim().min(1).max(280), link: z.string().trim().max(200).optional() })
    .parse(req.body);
  const url = link || '/';
  // Everyone who is onboarded, not a desk account, and not currently banned.
  const users = await User.find(
    { onboarded: true, desk: { $exists: false }, bannedUntil: { $not: { $gt: new Date() } } },
    { _id: 1 },
  ).lean();
  const docs = users.map((u) => ({ user: u._id, type: 'announcement', text, link: url }));
  for (let i = 0; i < docs.length; i += 1000) {
    await Notification.insertMany(docs.slice(i, i + 1000), { ordered: false }).catch(() => {});
  }
  const push = await pushToEveryone({ title: config.appName, body: text, url, tag: 'announcement' }).catch(() => ({ sent: 0, failed: 0 }));
  res.json({ ok: true, inApp: docs.length, pushSent: push.sent, pushEnabled: pushEnabled() });
});

// ---------- Daily phone notifications (1 pm and 9 pm) ----------

router.get('/push', async (req, res) => {
  const today = istDay();
  const days = [today, addDays(today, 1)];
  const [rows, subscribers, suggestion] = await Promise.all([
    PushSlot.find({ day: { $in: days } }).populate('post', 'title status'),
    PushSubscription.countDocuments(),
    pickTopPost(),
  ]);
  const byKey = new Map(rows.map((r) => [`${r.day}:${r.slot}`, r]));
  const slots = [];
  for (const day of days) {
    for (const slot of Object.keys(SLOTS)) {
      const r = byKey.get(`${day}:${slot}`);
      slots.push({
        day, slot, label: `${day === today ? 'Today' : 'Tomorrow'} ${SLOTS[slot]}`, at: slotTime(day, slot), past: slotTime(day, slot) <= new Date(),
        status: r?.status ?? 'empty', auto: !!r?.auto, headline: r?.headline || null, sent: r?.sent ?? 0, failed: r?.failed ?? 0, note: r?.note || null,
        post: r?.post ? { id: String(r.post._id), title: r.post.title } : null,
      });
    }
  }
  res.json({ enabled: pushEnabled(), subscribers, slots, suggestion: suggestion ? { id: String(suggestion._id), title: suggestion.title } : null });
});

router.post('/push', async (req, res) => {
  const input = z
    .object({ postId: z.string(), day: z.enum(['today', 'tomorrow']), slot: z.enum(['13', '21']), headline: z.string().trim().max(120).optional() })
    .parse(req.body);
  const day = input.day === 'today' ? istDay() : addDays(istDay(), 1);
  if (slotTime(day, input.slot) <= new Date()) throw new HttpError(400, 'That time has already passed — pick a later slot');
  const post = await Post.findOne({ _id: assertObjectId(input.postId, 'post'), status: 'live' });
  if (!post) throw new HttpError(404, 'Only live posts can be sent');
  try {
    await PushSlot.findOneAndUpdate(
      { day, slot: input.slot, status: 'pending' },
      { $set: { post: post._id, headline: input.headline || undefined, auto: false, chosenBy: req.user.handle } },
      { upsert: true },
    );
  } catch (err) {
    if (err.code === 11000) throw new HttpError(409, 'That slot has already been sent');
    throw err;
  }
  res.json({ ok: true });
});

router.delete('/push/:day/:slot', async (req, res) => {
  const r = await PushSlot.deleteOne({ day: String(req.params.day), slot: String(req.params.slot), status: 'pending' });
  if (!r.deletedCount) throw new HttpError(404, 'Nothing pending in that slot');
  res.json({ ok: true });
});

export default router;
