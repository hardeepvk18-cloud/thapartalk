import { Router } from 'express';
import { z } from 'zod';
import { RULES } from '../constants.js';
import { Post } from '../models/Post.js';
import { Comment } from '../models/Comment.js';
import { User } from '../models/User.js';
import { Flag, ModLog, BlockedTerm } from '../models/misc.js';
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

  if (input.action === 'restore') {
    doc.status = 'live';
    doc.flagCount = 0;
    doc.removedRule = undefined;
    await doc.save();
    await Flag.deleteMany({ target: targetId });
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
