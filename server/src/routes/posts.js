import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { Post } from '../models/Post.js';
import { Comment } from '../models/Comment.js';
import { Space } from '../models/Space.js';
import { Vote, PollVote, Save } from '../models/misc.js';
import { HttpError, assertObjectId, encodeCursor, decodeCursor } from '../lib/http.js';
import { scanFields } from '../lib/automod.js';
import { createSchema, createPost, automodError } from '../lib/publish.js';
import { serializeComment } from '../lib/serialize.js';
import { serializePostsFor } from '../lib/viewerState.js';
import { notify } from '../lib/notify.js';
import { touchStreak } from '../lib/streak.js';
import { requireAuth, requireMember } from '../middleware/auth.js';
import { rateLimit } from '../middleware/rateLimit.js';

const router = Router();

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
function startOfTodayIST() {
  const ist = new Date(Date.now() + IST_OFFSET_MS);
  ist.setUTCHours(0, 0, 0, 0);
  return new Date(ist.getTime() - IST_OFFSET_MS);
}

const isMod = (user) => user && ['mod', 'admin'].includes(user.role);
const isAuthor = (doc, user) => user && String(doc.author?._id ?? doc.author) === String(user._id);

// ---------- Feed ----------

const feedSchema = z.object({
  space: z.string().max(40).optional(),
  sort: z.enum(['hot', 'new', 'top']).default('hot'),
  t: z.enum(['day', 'week', 'month', 'all']).default('all'),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

const SINCE_MS = { day: 864e5, week: 7 * 864e5, month: 30 * 864e5 };

router.get('/', async (req, res) => {
  const q = feedSchema.parse(req.query);
  const filter = { status: 'live' };
  if (q.space) filter.space = q.space;
  if (q.sort === 'top' && q.t !== 'all') filter.createdAt = { $gte: new Date(Date.now() - SINCE_MS[q.t]) };

  // Like a subreddit: pinned posts (announcements, megathreads) sit on top of the Hot feed.
  // They're excluded from the ranked pages so they never appear twice.
  let pinned = [];
  if (q.sort === 'hot') {
    filter.pinned = { $ne: true };
    if (!q.cursor) {
      const pinFilter = { status: 'live', pinned: true };
      if (q.space) pinFilter.space = q.space;
      pinned = await Post.find(pinFilter).sort({ pinnedAt: -1 }).limit(3).populate('author');
    }
  }

  const field = { hot: 'hotScore', top: 'score', new: null }[q.sort];
  const sort = field ? { [field]: -1, _id: -1 } : { _id: -1 };

  // Cursor (keyset) pagination: stable when new posts arrive, unlike skip/offset.
  const cursor = decodeCursor(q.cursor);
  if (cursor) {
    if (field) filter.$or = [{ [field]: { $lt: cursor.v } }, { [field]: cursor.v, _id: { $lt: cursor.id } }];
    else filter._id = { $lt: cursor.id };
  }

  const rows = await Post.find(filter).sort(sort).limit(q.limit + 1).populate('author');
  const page = rows.slice(0, q.limit);
  const last = page[page.length - 1];
  res.json({
    posts: await serializePostsFor([...pinned, ...page], req.user),
    nextCursor: rows.length > q.limit ? encodeCursor(field ? last[field] : null, last._id) : null,
  });
});

// ---------- Search ----------

router.get('/search', async (req, res) => {
  const q = z
    .object({ q: z.string().trim().min(2, 'Type at least 2 characters').max(100), space: z.string().max(40).optional() })
    .parse(req.query);
  const filter = { status: 'live', $text: { $search: q.q } };
  if (q.space) filter.space = q.space;
  // Named textScore so it can't overwrite the post's vote score.
  const rows = await Post.find(filter, { textScore: { $meta: 'textScore' } })
    .sort({ textScore: { $meta: 'textScore' }, _id: -1 })
    .limit(30)
    .populate('author');
  res.json({ posts: await serializePostsFor(rows, req.user) });
});

// ---------- Saved posts ----------

router.get('/saved', requireAuth, async (req, res) => {
  const saves = await Save.find({ user: req.user._id }).sort({ _id: -1 }).limit(100).lean();
  const posts = await Post.find({ _id: { $in: saves.map((s) => s.post) }, status: { $in: ['live', 'removed', 'deleted'] } }).populate('author');
  const byId = new Map(posts.map((p) => [String(p._id), p]));
  const ordered = saves.map((s) => byId.get(String(s.post))).filter(Boolean);
  res.json({ posts: await serializePostsFor(ordered, req.user) });
});

router.post('/:id/save', requireMember, async (req, res) => {
  const { saved } = z.object({ saved: z.boolean() }).parse(req.body);
  const postId = assertObjectId(req.params.id, 'post');
  if (!(await Post.exists({ _id: postId }))) throw new HttpError(404, "That post doesn't exist");
  if (saved) await Save.updateOne({ user: req.user._id, post: postId }, { $setOnInsert: { user: req.user._id, post: postId } }, { upsert: true });
  else await Save.deleteOne({ user: req.user._id, post: postId });
  res.json({ saved });
});

// ---------- Single post ----------

router.get('/:id', async (req, res) => {
  const post = await Post.findById(assertObjectId(req.params.id, 'post')).populate('author');
  if (!post) throw new HttpError(404, "That post doesn't exist");
  if (post.status === 'held' && !isAuthor(post, req.user) && !isMod(req.user)) {
    throw new HttpError(404, 'This post is being reviewed by moderators');
  }
  const [serialized] = await serializePostsFor([post], req.user);
  res.json({ post: serialized });
});

// ---------- Create ----------

router.post(
  '/',
  requireMember,
  rateLimit({
    name: 'post-create',
    windowMs: 60 * 60 * 1000,
    max: 10,
    message: "You've posted a lot this hour — try again later",
    skip: (req) => req.user?.role === 'admin',
  }),
  async (req, res) => {
    const input = createSchema.parse(req.body);

    // Admins seed the board in the first weeks, so the daily ghost cap doesn't apply to them.
    if (input.isGhost && req.user.role !== 'admin') {
      const todayCount = await Post.countDocuments({ author: req.user._id, isGhost: true, createdAt: { $gte: startOfTodayIST() } });
      if (todayCount >= config.ghostPostsPerDay) {
        throw new HttpError(429, `You can make ${config.ghostPostsPerDay} ghost posts a day. Post with your handle or try tomorrow.`);
      }
    }

    const post = await createPost(req.user, input);
    await post.populate('author');
    const [serialized] = await serializePostsFor([post], req.user);
    res.status(201).json({ post: serialized });
  },
);

// ---------- Edit own post (body only, like Reddit) ----------

router.patch('/:id', requireMember, async (req, res) => {
  const { body } = z.object({ body: z.string().trim().max(10000) }).parse(req.body);
  const post = await Post.findById(assertObjectId(req.params.id, 'post'));
  if (!post || !isAuthor(post, req.user) || !['live', 'held'].includes(post.status)) {
    throw new HttpError(404, "That post doesn't exist");
  }
  const space = await Space.findOne({ slug: post.space });
  const matches = await scanFields({ body }, { allowPhone: !!space?.allowContact && !post.isGhost });
  if (matches.length) throw automodError(matches);
  post.body = body;
  post.editedAt = new Date();
  await post.save();
  await post.populate('author');
  const [serialized] = await serializePostsFor([post], req.user);
  res.json({ post: serialized });
});

// ---------- Delete own post ----------

router.delete('/:id', requireAuth, async (req, res) => {
  const post = await Post.findById(assertObjectId(req.params.id, 'post'));
  if (!post || !isAuthor(post, req.user)) throw new HttpError(404, "That post doesn't exist");
  post.status = 'deleted';
  await post.save();
  res.json({ ok: true });
});

// ---------- Polls ----------

router.post('/:id/poll-vote', requireMember, async (req, res) => {
  const { option } = z.object({ option: z.number().int().min(0).max(5) }).parse(req.body);
  const postId = assertObjectId(req.params.id, 'post');
  const post = await Post.findOne({ _id: postId, status: 'live', type: 'poll' });
  if (!post) throw new HttpError(404, "That poll doesn't exist");
  if (option >= post.poll.options.length) throw new HttpError(400, 'Invalid option');
  if (post.poll.closesAt && post.poll.closesAt < new Date()) throw new HttpError(400, 'This poll is closed');

  try {
    await PollVote.create({ user: req.user._id, post: postId, option });
  } catch (err) {
    if (err?.code === 11000) throw new HttpError(409, 'You already voted on this poll');
    throw err;
  }
  const updated = await Post.findOneAndUpdate(
    { _id: postId },
    { $inc: { [`poll.options.${option}.votes`]: 1, 'poll.totalVotes': 1 } },
    { new: true },
  ).populate('author');
  await touchStreak(req.user);
  const [serialized] = await serializePostsFor([updated], req.user);
  res.json({ post: serialized });
});

// ---------- Comments ----------

router.get('/:id/comments', async (req, res) => {
  const postId = assertObjectId(req.params.id, 'post');
  const post = await Post.findById(postId);
  if (!post) throw new HttpError(404, "That post doesn't exist");

  const filter = { post: postId };
  // Guests and ordinary members don't see held comments; a member still sees their own.
  if (!isMod(req.user)) filter.$or = [{ status: { $ne: 'held' } }, ...(req.user ? [{ author: req.user._id }] : [])];
  const comments = await Comment.find(filter).sort({ path: 1 }).limit(2000).populate('author');

  const votes = req.user
    ? await Vote.find({ user: req.user._id, target: { $in: comments.map((c) => c._id) } }, { target: 1, value: 1 }).lean()
    : [];
  const voteMap = new Map(votes.map((v) => [String(v.target), v.value]));
  res.json({
    comments: comments.map((c) => serializeComment(c, { viewer: req.user, post, myVote: voteMap.get(String(c._id)) || 0 })),
  });
});

const MAX_DEPTH = 20;

router.post(
  '/:id/comments',
  requireMember,
  rateLimit({ name: 'comment-create', windowMs: 60 * 60 * 1000, max: 60, message: 'Too many comments this hour — take a breather' }),
  async (req, res) => {
    const input = z
      .object({
        body: z.string().trim().min(1, 'Write something').max(5000),
        parentId: z.string().optional().nullable(),
        isGhost: z.boolean().default(false),
      })
      .parse(req.body);
    const postId = assertObjectId(req.params.id, 'post');

    let parent = null;
    if (input.parentId) {
      parent = await Comment.findOne({ _id: assertObjectId(input.parentId, 'comment'), post: postId, status: 'live' });
      if (!parent) throw new HttpError(404, "The comment you're replying to is gone");
      if (parent.depth >= MAX_DEPTH) throw new HttpError(400, 'This thread is too deep — reply higher up');
    }

    const matches = await scanFields({ body: input.body });
    if (matches.length) throw automodError(matches);

    // Atomically reserve the next path segment for this post.
    const post = await Post.findOneAndUpdate(
      { _id: postId, status: 'live' },
      { $inc: { commentSeq: 1, commentCount: 1 } },
      { new: true },
    );
    if (!post) throw new HttpError(404, "That post doesn't exist or is locked");

    const segment = post.commentSeq.toString(36).padStart(6, '0');
    const comment = await Comment.create({
      post: postId,
      author: req.user._id,
      parent: parent?._id ?? null,
      path: parent ? `${parent.path}.${segment}` : segment,
      depth: parent ? parent.depth + 1 : 0,
      isGhost: input.isGhost,
      body: input.body,
      ups: 1,
      score: 1,
    });
    await Vote.create({ user: req.user._id, targetType: 'comment', target: comment._id, value: 1 });
    await touchStreak(req.user);

    const recipient = parent ? parent.author : post.author;
    if (String(recipient) !== String(req.user._id)) {
      const who = input.isGhost ? 'Someone' : req.user.handle;
      const what = parent ? 'your comment' : `your post "${post.title.slice(0, 60)}"`;
      notify(recipient, { type: 'reply', text: `${who} replied to ${what}`, link: `/p/${post._id}?c=${comment._id}` });
    }

    await comment.populate('author');
    res.status(201).json({ comment: serializeComment(comment, { viewer: req.user, post, myVote: 1 }) });
  },
);

export default router;
