import { Router } from 'express';
import { z } from 'zod';
import { HOSTELS, QOTD_BANK } from '../constants.js';
import { Post } from '../models/Post.js';
import { Comment } from '../models/Comment.js';
import { User } from '../models/User.js';
import { DailyQuestion, QotdVote } from '../models/misc.js';
import { HttpError } from '../lib/http.js';
import { istDay, addDays, istDayStart, bankIndexFor, weekStartDay, activityPoints } from '../lib/campus.js';
import { touchStreak } from '../lib/streak.js';
import { serializePostsFor } from '../lib/viewerState.js';
import { requireAuth, requireMember, requireMod } from '../middleware/auth.js';

const router = Router();

// ---------- Question of the Day ----------

async function ensureQuestion(day) {
  const existing = await DailyQuestion.findOne({ day });
  if (existing) return existing;
  const pick = QOTD_BANK[bankIndexFor(day, QOTD_BANK.length)];
  try {
    return await DailyQuestion.create({
      day,
      question: pick.question,
      options: pick.options.map((text) => ({ text, votes: 0 })),
      totalVotes: 0,
      setBy: 'bank',
    });
  } catch (err) {
    if (err?.code === 11000) return DailyQuestion.findOne({ day }); // another request created it first
    throw err;
  }
}

function questionView(q, myVote, showResults) {
  return {
    day: q.day,
    question: q.question,
    options: q.options.map((o) => ({ text: o.text, votes: showResults ? o.votes : null })),
    totalVotes: q.totalVotes,
    myVote,
  };
}

router.get('/qotd', requireAuth, async (req, res) => {
  const today = istDay();
  const [q, yesterday] = await Promise.all([ensureQuestion(today), DailyQuestion.findOne({ day: addDays(today, -1) })]);
  const mine = await QotdVote.findOne({ user: req.user._id, day: today }).lean();
  res.json({
    today: questionView(q, mine ? mine.option : null, !!mine),
    yesterday: yesterday && yesterday.totalVotes > 0 ? questionView(yesterday, null, true) : null,
  });
});

router.post('/qotd/vote', requireMember, async (req, res) => {
  const { option } = z.object({ option: z.number().int().min(0).max(5) }).parse(req.body);
  const today = istDay();
  const q = await ensureQuestion(today);
  if (option >= q.options.length) throw new HttpError(400, 'Invalid option');
  try {
    await QotdVote.create({ user: req.user._id, day: today, option });
  } catch (err) {
    if (err?.code === 11000) throw new HttpError(409, 'You already answered today’s question');
    throw err;
  }
  const updated = await DailyQuestion.findOneAndUpdate(
    { day: today },
    { $inc: { [`options.${option}.votes`]: 1, totalVotes: 1 } },
    { new: true },
  );
  await touchStreak(req.user);
  res.json({ today: questionView(updated, option, true), streak: req.user.streakCount });
});

// Mods can set the question for today (before anyone answers) or any future day.
router.put('/qotd/:day', requireMod, async (req, res) => {
  const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).parse(req.params.day);
  const today = istDay();
  if (day < today) throw new HttpError(400, 'That day has passed');
  const { question, options } = z
    .object({ question: z.string().trim().min(5).max(140), options: z.array(z.string().trim().min(1).max(60)).min(2).max(4) })
    .parse(req.body);
  const existing = await DailyQuestion.findOne({ day });
  if (existing?.totalVotes > 0) throw new HttpError(400, 'People have already answered this one');
  const q = await DailyQuestion.findOneAndUpdate(
    { day },
    { $set: { question, options: options.map((text) => ({ text, votes: 0 })), totalVotes: 0, setBy: req.user.handle } },
    { upsert: true, new: true },
  );
  res.json({ question: questionView(q, null, false) });
});

// ---------- Hostel leaderboard ----------

// Hostels need at least this many different contributors to appear, so a board entry can't be
// traced back to one or two people, and one person can't carry a hostel alone.
export const MIN_CONTRIBUTORS = 3;
const TEAMS = HOSTELS.filter((h) => h !== 'Other');

function scorePipeline(since, scoreField) {
  return [
    { $match: { createdAt: { $gte: since }, status: 'live', isGhost: { $ne: true } } },
    { $lookup: { from: 'users', localField: 'author', foreignField: '_id', as: 'u' } },
    { $unwind: '$u' },
    { $match: { 'u.hostel': { $in: TEAMS } } },
    {
      $group: {
        _id: '$u.hostel',
        score: { $sum: { $max: [`$${scoreField}`, 0] } },
        count: { $sum: 1 },
        people: { $addToSet: '$author' },
      },
    },
  ];
}

export async function hostelBoard(since) {
  const [posts, comments] = await Promise.all([
    Post.aggregate(scorePipeline(since, 'score')),
    Comment.aggregate(scorePipeline(since, 'score')),
  ]);
  const byHostel = new Map();
  const entry = (h) => {
    if (!byHostel.has(h)) byHostel.set(h, { hostel: h, postScore: 0, posts: 0, commentScore: 0, comments: 0, people: new Set() });
    return byHostel.get(h);
  };
  for (const r of posts) {
    const e = entry(r._id);
    e.postScore = r.score;
    e.posts = r.count;
    r.people.forEach((id) => e.people.add(String(id)));
  }
  for (const r of comments) {
    const e = entry(r._id);
    e.commentScore = r.score;
    e.comments = r.count;
    r.people.forEach((id) => e.people.add(String(id)));
  }
  return [...byHostel.values()]
    .filter((e) => e.people.size >= MIN_CONTRIBUTORS)
    .map((e) => ({ hostel: e.hostel, points: activityPoints(e), posts: e.posts, comments: e.comments, contributors: e.people.size }))
    .sort((a, b) => b.points - a.points);
}

let boardCache = null;
router.get('/leaderboard', requireAuth, async (req, res) => {
  const weekStart = weekStartDay(istDay());
  if (!boardCache || boardCache.week !== weekStart || Date.now() - boardCache.at > 5 * 60 * 1000) {
    boardCache = { at: Date.now(), week: weekStart, board: await hostelBoard(istDayStart(weekStart)) };
  }
  const mine = req.user.hostel && TEAMS.includes(req.user.hostel) ? req.user.hostel : null;
  res.json({ weekStart, board: boardCache.board, myHostel: mine, minContributors: MIN_CONTRIBUTORS });
});

// ---------- Weekly wrapped ----------

let wrappedCache = null;
router.get('/wrapped', requireAuth, async (req, res) => {
  if (!wrappedCache || Date.now() - wrappedCache.at > 10 * 60 * 1000) {
    const today = istDay();
    const fromDay = addDays(today, -6);
    const since = istDayStart(fromDay);
    const live = { status: 'live', createdAt: { $gte: since } };
    const [topPost, mostDiscussed, topConfession, topQuestion, board, postCount, commentCount, newMembers] = await Promise.all([
      Post.findOne(live).sort({ score: -1, _id: -1 }),
      Post.findOne({ ...live, commentCount: { $gt: 0 } }).sort({ commentCount: -1, _id: -1 }),
      Post.findOne({ ...live, space: 'confessions' }).sort({ score: -1, _id: -1 }),
      DailyQuestion.findOne({ day: { $gte: fromDay }, totalVotes: { $gt: 0 } }).sort({ totalVotes: -1 }),
      hostelBoard(since),
      Post.countDocuments(live),
      Comment.countDocuments({ status: 'live', createdAt: { $gte: since } }),
      User.countDocuments({ onboarded: true, createdAt: { $gte: since } }),
    ]);
    wrappedCache = {
      at: Date.now(),
      raw: { from: fromDay, to: today, topPost, mostDiscussed, topConfession, topQuestion, board, postCount, commentCount, newMembers },
    };
  }
  const w = wrappedCache.raw;
  // Viewer-specific vote state is attached per request; the heavy queries stay cached.
  const picked = [w.topPost, w.mostDiscussed, w.topConfession].filter(Boolean);
  for (const p of picked) if (!p.populated('author')) await p.populate('author');
  const serialized = await serializePostsFor(picked, req.user);
  const byId = new Map(serialized.map((p) => [p.id, p]));
  res.json({
    from: w.from,
    to: w.to,
    numbers: { posts: w.postCount, comments: w.commentCount, newMembers: w.newMembers },
    topPost: w.topPost ? byId.get(String(w.topPost._id)) : null,
    mostDiscussed: w.mostDiscussed && String(w.mostDiscussed._id) !== String(w.topPost?._id) ? byId.get(String(w.mostDiscussed._id)) : null,
    topConfession: w.topConfession && String(w.topConfession._id) !== String(w.topPost?._id) ? byId.get(String(w.topConfession._id)) : null,
    topQuestion: w.topQuestion ? questionView(w.topQuestion, null, true) : null,
    hostels: w.board.slice(0, 3),
  });
});

export default router;
