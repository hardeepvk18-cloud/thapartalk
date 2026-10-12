import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { Post } from '../models/Post.js';
import { Comment } from '../models/Comment.js';
import { Space } from '../models/Space.js';
import { Vote, PollVote } from '../models/misc.js';
import { HttpError, assertObjectId, encodeCursor, decodeCursor } from '../lib/http.js';
import { hotScore } from '../lib/ranking.js';
import { scanFields } from '../lib/automod.js';
import { serializeComment } from '../lib/serialize.js';
import { serializePostsFor } from '../lib/viewerState.js';
import { notify } from '../lib/notify.js';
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

function automodError(matches) {
  const kinds = [...new Set(matches.map((m) => m.label))].join(', ');
  return new HttpError(422, `Remove the ${kinds} before posting — personal info isn't allowed (Rule 1).`, { matches });
}

// ---------- Feed ----------

const feedSchema = z.object({
  space: z.string().max(40).optional(),
  sort: z.enum(['hot', 'new', 'top']).default('hot'),
  t: z.enum(['day', 'week', 'month', 'all']).default('all'),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

const SINCE_MS = { day: 864e5, week: 7 * 864e5, month: 30 * 864e5 };

router.get('/', requireAuth, async (req, res) => {
  const q = feedSchema.parse(req.query);
  const filter = { status: 'live' };
  if (q.space) filter.space = q.space;
  if (q.sort === 'top' && q.t !== 'all') filter.createdAt = { $gte: new Date(Date.now() - SINCE_MS[q.t]) };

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
    posts: await serializePostsFor(page, req.user),
    nextCursor: rows.length > q.limit ? encodeCursor(field ? last[field] : null, last._id) : null,
  });
});

// ---------- Single post ----------

router.get('/:id', requireAuth, async (req, res) => {
  const post = await Post.findById(assertObjectId(req.params.id, 'post')).populate('author');
  if (!post) throw new HttpError(404, "That post doesn't exist");
  if (post.status === 'held' && !isAuthor(post, req.user) && !isMod(req.user)) {
    throw new HttpError(404, 'This post is being reviewed by moderators');
  }
  const [serialized] = await serializePostsFor([post], req.user);
  res.json({ post: serialized });
});

// ---------- Create ----------

const httpUrl = z
  .string()
  .trim()
  .url()
  .max(500)
  .refine((u) => /^https?:\/\//i.test(u), 'Only http(s) links');

const createSchema = z
  .object({
    space: z.string().min(1).max(40),
    type: z.enum(['text', 'image', 'poll', 'link']),
    title: z.string().trim().min(3, 'Title is too short').max(200),
    body: z.string().trim().max(10000).default(''),
    imageUrls: z.array(z.string().regex(/^\/uploads\/[a-f0-9]{32}\.webp$/)).max(4).default([]),
    link: httpUrl.optional(),
    poll: z
      .object({
        options: z.array(z.string().trim().min(1).max(80)).min(2).max(6),
        durationHours: z.number().int().min(1).max(168).default(24),
      })
      .optional(),
    isGhost: z.boolean().default(false),
  })
  .superRefine((p, ctx) => {
    if (p.type === 'image' && !p.imageUrls.length) ctx.addIssue({ code: 'custom', path: ['imageUrls'], message: 'Add at least one image' });
    if (p.type === 'poll' && !p.poll) ctx.addIssue({ code: 'custom', path: ['poll'], message: 'Add poll options' });
    if (p.type === 'link' && !p.link) ctx.addIssue({ code: 'custom', path: ['link'], message: 'Add a link' });
  });

router.post(
  '/',
  requireMember,
  rateLimit({ name: 'post-create', windowMs: 60 * 60 * 1000, max: 10, message: "You've posted a lot this hour — try again later" }),
  async (req, res) => {
    const input = createSchema.parse(req.body);
    const space = await Space.findOne({ slug: input.space });
    if (!space) throw new HttpError(400, 'Pick a space');

    if (input.isGhost) {
      const todayCount = await Post.countDocuments({ author: req.user._id, isGhost: true, createdAt: { $gte: startOfTodayIST() } });
      if (todayCount >= config.ghostPostsPerDay) {
        throw new HttpError(429, `You can make ${config.ghostPostsPerDay} ghost posts a day. Post with your handle or try tomorrow.`);
      }
    }

    const matches = await scanFields(
      {
        title: input.title,
        body: input.body,
        ...(input.poll ? { poll: input.poll.options.join('\n') } : {}),
        ...(input.link ? { link: input.link } : {}),
      },
      // Sellers may share their own number in Buy/Sell, but never anonymously.
      { allowPhone: space.allowContact && !input.isGhost },
    );
    if (matches.length) throw automodError(matches);

    const now = new Date();
    const post = await Post.create({
      space: space.slug,
      author: req.user._id,
      isGhost: input.isGhost,
      type: input.type,
      title: input.title,
      body: input.body,
      imageUrls: input.type === 'image' ? input.imageUrls : [],
      link: input.type === 'link' ? input.link : undefined,
      poll:
        input.type === 'poll'
          ? {
              options: input.poll.options.map((text) => ({ text, votes: 0 })),
              totalVotes: 0,
              closesAt: new Date(now.getTime() + input.poll.durationHours * 3600e3),
            }
          : undefined,
      // Authors auto-upvote their own post (no karma for it), like Reddit.
      ups: 1,
      score: 1,
      hotScore: hotScore(1, now),
      createdAt: now,
    });
    await Vote.create({ user: req.user._id, targetType: 'post', target: post._id, value: 1 });
    await post.populate('author');
    const [serialized] = await serializePostsFor([post], req.user);
    res.status(201).json({ post: serialized });
  },
);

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
  const [serialized] = await serializePostsFor([updated], req.user);
  res.json({ post: serialized });
});

// ---------- Comments ----------

router.get('/:id/comments', requireAuth, async (req, res) => {
  const postId = assertObjectId(req.params.id, 'post');
  const post = await Post.findById(postId);
  if (!post) throw new HttpError(404, "That post doesn't exist");

  const filter = { post: postId };
  if (!isMod(req.user)) filter.$or = [{ status: { $ne: 'held' } }, { author: req.user._id }];
  const comments = await Comment.find(filter).sort({ path: 1 }).limit(2000).populate('author');

  const votes = await Vote.find({ user: req.user._id, target: { $in: comments.map((c) => c._id) } }, { target: 1, value: 1 }).lean();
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
