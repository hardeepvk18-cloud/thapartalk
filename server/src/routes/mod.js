import { Router } from 'express';
import { z } from 'zod';
import { RULES } from '../constants.js';
import { Post } from '../models/Post.js';
import { Comment } from '../models/Comment.js';
import { User } from '../models/User.js';
import { Flag, ModLog, BlockedTerm, RevealLog } from '../models/misc.js';
import { HttpError, assertObjectId, encodeCursor, decodeCursor } from '../lib/http.js';
import { clearTermCache } from '../lib/automod.js';
import { notify } from '../lib/notify.js';
import { requireMod, requireAdmin } from '../middleware/auth.js';

const router = Router();
const MODELS = { post: Post, comment: Comment };

async function flagSummary(ids) {
  const rows = await Flag.aggregate([
    { $match: { target: { $in: ids } } },
    { $group: { _id: { target: '$target', reason: '$reason' }, count: { $sum: 1 }, notes: { $push: '$note' } } },
  ]);
  const map = new Map();
  for (const r of rows) {
    const key = String(r._id.target);
    if (!map.has(key)) map.set(key, { reasons: {}, notes: [] });
    const entry = map.get(key);
    entry.reasons[r._id.reason] = r.count;
    entry.notes.push(...r.notes.filter(Boolean));
  }
  return map;
}

// Mods see the handle for named content, but never for ghost content. They can still ban a ghost
// poster — the server applies the ban to the hidden author without revealing who it is.
const modAuthor = (doc) => (doc.isGhost ? null : doc.author?.handle ?? '[deleted]');

router.get('/queue', requireMod, async (req, res) => {
  const filter = { $or: [{ status: 'held' }, { status: 'live', flagCount: { $gt: 0 } }] };
  const [posts, comments] = await Promise.all([
    Post.find(filter).sort({ status: 1, flagCount: -1, _id: -1 }).limit(50).populate('author', 'handle'),
    Comment.find(filter).sort({ status: 1, flagCount: -1, _id: -1 }).limit(50).populate('author', 'handle').populate('post', 'title'),
  ]);
  const flags = await flagSummary([...posts, ...comments].map((d) => d._id));

  const items = [
    ...posts.map((p) => ({
      targetType: 'post',
      id: String(p._id),
      postId: String(p._id),
      space: p.space,
      status: p.status,
      holdReason: p.holdReason || (p.status === 'held' ? 'flags' : null),
      flagCount: p.flagCount,
      title: p.title,
      body: p.body,
      imageUrls: p.imageUrls,
      link: p.link || null,
      isGhost: p.isGhost,
      author: modAuthor(p),
      createdAt: p.createdAt,
      flags: flags.get(String(p._id)) || { reasons: {}, notes: [] },
    })),
    ...comments.map((c) => ({
      targetType: 'comment',
      id: String(c._id),
      postId: String(c.post?._id ?? c.post),
      postTitle: c.post?.title ?? '',
      status: c.status,
      flagCount: c.flagCount,
      body: c.body,
      isGhost: c.isGhost,
      author: modAuthor(c),
      createdAt: c.createdAt,
      flags: flags.get(String(c._id)) || { reasons: {}, notes: [] },
    })),
  ].sort((a, b) => (a.status === b.status ? b.flagCount - a.flagCount : a.status === 'held' ? -1 : 1));

  res.json({ items });
});

const actionSchema = z
  .object({
    targetType: z.enum(['post', 'comment']),
    targetId: z.string(),
    action: z.enum(['restore', 'remove']),
    rule: z.number().int().min(1).max(RULES.length).optional(),
    note: z.string().trim().max(300).optional(),
    banDays: z.number().int().min(0).max(365).default(0),
  })
  .superRefine((a, ctx) => {
    if (a.action === 'remove' && !a.rule) ctx.addIssue({ code: 'custom', path: ['rule'], message: 'Removals must cite a rule' });
  });

router.post('/action', requireMod, async (req, res) => {
  const input = actionSchema.parse(req.body);
  const Model = MODELS[input.targetType];
  const targetId = assertObjectId(input.targetId, input.targetType);
  const doc = await Model.findById(targetId);
  if (!doc || doc.status === 'deleted') throw new HttpError(404, 'Not found');

  // Approving a new account's photo isn't a moderation decision about a report: no public log entry.
  const photoReview = input.targetType === 'post' && doc.status === 'held' && doc.holdReason === 'new-image';

  if (input.action === 'restore') {
    doc.status = 'live';
    doc.flagCount = 0;
    doc.removedRule = undefined;
    doc.holdReason = undefined;
    await doc.save();
    await Flag.deleteMany({ target: targetId });
    if (photoReview) {
      await User.updateOne({ _id: doc.author }, { $inc: { imagesApproved: 1 } });
      notify(doc.author, { type: 'mod', text: `Your photo post "${doc.title.slice(0, 60)}" is live now`, link: `/p/${doc._id}` });
      return res.json({ ok: true, status: doc.status });
    }
  } else {
    doc.status = 'removed';
    doc.removedRule = input.rule;
    await doc.save();
    const rule = RULES.find((r) => r.n === input.rule);
    notify(doc.author, {
      type: 'mod',
      text: `Your ${input.targetType} was removed under Rule ${rule.n}: ${rule.title}`,
      link: `/p/${input.targetType === 'post' ? doc._id : doc.post}`,
    });
  }

  if (input.banDays > 0) {
    const until = new Date(Date.now() + input.banDays * 864e5);
    await User.updateOne({ _id: doc.author }, { $max: { bannedUntil: until } });
  }

  await ModLog.create({
    action: input.action,
    targetType: input.targetType,
    target: targetId,
    post: input.targetType === 'post' ? targetId : doc.post,
    space: input.targetType === 'post' ? doc.space : undefined,
    rule: input.rule,
    note: input.note,
    modHandle: req.user.handle,
    banDays: input.banDays,
  });
  res.json({ ok: true, status: doc.status });
});

// ----- Pin posts (announcements, megathreads) -----

const MAX_PINS_PER_SCOPE = 3;

router.post('/pin', requireMod, async (req, res) => {
  const { postId, pinned } = z.object({ postId: z.string(), pinned: z.boolean() }).parse(req.body);
  const post = await Post.findOne({ _id: assertObjectId(postId, 'post'), status: 'live' });
  if (!post) throw new HttpError(404, 'Only live posts can be pinned');
  if (pinned && !post.pinned) {
    const count = await Post.countDocuments({ pinned: true, status: 'live' });
    if (count >= MAX_PINS_PER_SCOPE) throw new HttpError(400, `Unpin something first — max ${MAX_PINS_PER_SCOPE} pinned posts`);
  }
  if (post.pinned === pinned) return res.json({ ok: true, pinned });
  post.pinned = pinned;
  post.pinnedAt = pinned ? new Date() : undefined;
  await post.save();
  await ModLog.create({
    action: pinned ? 'pin' : 'unpin', targetType: 'post', target: post._id, post: post._id, space: post.space, modHandle: req.user.handle,
  });
  res.json({ ok: true, pinned });
});

// ----- Blocked terms (names being targeted etc.) — visible to mods only -----

router.get('/terms', requireMod, async (req, res) => {
  const terms = await BlockedTerm.find().sort({ term: 1 }).lean();
  res.json({ terms: terms.map((t) => ({ id: String(t._id), term: t.term, addedBy: t.addedBy })) });
});

router.post('/terms', requireMod, async (req, res) => {
  const { term } = z.object({ term: z.string().trim().min(2).max(60) }).parse(req.body);
  await BlockedTerm.updateOne({ term: term.toLowerCase() }, { $setOnInsert: { addedBy: req.user.handle } }, { upsert: true });
  clearTermCache();
  res.status(201).json({ ok: true });
});

router.delete('/terms/:id', requireMod, async (req, res) => {
  await BlockedTerm.deleteOne({ _id: assertObjectId(req.params.id, 'term') });
  clearTermCache();
  res.json({ ok: true });
});

// ----- Reveal a ghost author (admin only, serious violations, always logged) -----
// The one exception to "ghost means anonymous to everyone": an admin can name the author of a
// ghost post or comment, but only with a rule and a written reason. The reason stays private;
// the public mod log says only that a reveal happened, under which rule.

const revealSchema = z.object({
  targetType: z.enum(['post', 'comment']),
  targetId: z.string(),
  rule: z.number().int().min(1).max(RULES.length),
  reason: z.string().trim().min(15, 'Write a short reason (at least 15 characters)').max(300),
});

router.post('/reveal', requireAdmin, async (req, res) => {
  const input = revealSchema.parse(req.body);
  const Model = MODELS[input.targetType];
  const doc = await Model.findById(assertObjectId(input.targetId, input.targetType)).populate('author', 'handle');
  if (!doc || doc.status === 'deleted') throw new HttpError(404, 'Not found');
  if (!doc.isGhost) throw new HttpError(400, 'This one is already named');
  const handle = doc.author?.handle ?? '[deleted]';

  await RevealLog.create({
    admin: req.user._id,
    targetType: input.targetType,
    target: doc._id,
    rule: input.rule,
    reason: input.reason,
    revealedHandle: handle,
  });
  await ModLog.create({
    action: 'reveal',
    targetType: input.targetType,
    target: doc._id,
    post: input.targetType === 'post' ? doc._id : doc.post,
    space: input.targetType === 'post' ? doc.space : undefined,
    rule: input.rule,
    modHandle: req.user.handle,
  });
  res.json({ ok: true, handle });
});

router.get('/reveals', requireAdmin, async (req, res) => {
  const rows = await RevealLog.find().sort({ _id: -1 }).limit(50).populate('admin', 'handle').lean();
  res.json({
    reveals: rows.map((r) => ({
      id: String(r._id),
      adminHandle: r.admin?.handle ?? '[deleted]',
      targetType: r.targetType,
      postId: null,
      rule: r.rule,
      reason: r.reason,
      revealedHandle: r.revealedHandle,
      createdAt: r.createdAt,
    })),
  });
});

// ----- Roles (admin only) -----

router.post('/roles', requireAdmin, async (req, res) => {
  const { handle, role } = z.object({ handle: z.string().trim(), role: z.enum(['user', 'mod']) }).parse(req.body);
  const user = await User.findOne({ handleLower: handle.toLowerCase() });
  if (!user) throw new HttpError(404, 'No one with that handle');
  if (user.role === 'admin') throw new HttpError(400, "Can't change an admin's role here");
  user.role = role;
  await user.save();
  res.json({ ok: true, handle: user.handle, role: user.role });
});

router.get('/team', requireMod, async (req, res) => {
  const team = await User.find({ role: { $in: ['mod', 'admin'] } }, { handle: 1, role: 1 }).sort({ role: 1, handle: 1 }).lean();
  res.json({ team: team.map((u) => ({ handle: u.handle, role: u.role })) });
});

export default router;

// ----- Public mod log (mounted separately at /api/modlog) -----

export const modLogRouter = Router();

modLogRouter.get('/', async (req, res) => {
  const cursor = decodeCursor(typeof req.query.cursor === 'string' ? req.query.cursor : null);
  const filter = cursor ? { _id: { $lt: cursor.id } } : {};
  const rows = await ModLog.find(filter).sort({ _id: -1 }).limit(51).lean();
  const page = rows.slice(0, 50);
  res.json({
    entries: page.map((e) => ({
      id: String(e._id),
      action: e.action,
      targetType: e.targetType,
      postId: e.post ? String(e.post) : null,
      space: e.space || null,
      rule: e.rule ?? null,
      ruleTitle: e.rule ? RULES.find((r) => r.n === e.rule)?.title ?? null : null,
      note: e.note || null,
      modHandle: e.modHandle,
      banned: e.banDays > 0,
      createdAt: e.createdAt,
    })),
    nextCursor: rows.length > 50 ? encodeCursor(null, page[page.length - 1]._id) : null,
  });
});
