// One code path for creating a post, shared by the public "Create post" route, the admin
// "post now" route and the scheduler, so all three get the same validation and auto-mod.
import { z } from 'zod';
import { Post } from '../models/Post.js';
import { Space } from '../models/Space.js';
import { Vote } from '../models/misc.js';
import { HttpError } from './http.js';
import { hotScore } from './ranking.js';
import { scanFields } from './automod.js';
import { touchStreak } from './streak.js';

const httpUrl = z
  .string()
  .trim()
  .url()
  .max(500)
  .refine((u) => /^https?:\/\//i.test(u), 'Only http(s) links');

export const postFields = z.object({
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
});

export function refinePost(p, ctx) {
  if (p.type === 'image' && !p.imageUrls.length) ctx.addIssue({ code: 'custom', path: ['imageUrls'], message: 'Add at least one image' });
  if (p.type === 'poll' && !p.poll) ctx.addIssue({ code: 'custom', path: ['poll'], message: 'Add poll options' });
  if (p.type === 'link' && !p.link) ctx.addIssue({ code: 'custom', path: ['link'], message: 'Add a link' });
}

export const createSchema = postFields.superRefine(refinePost);

export function automodError(matches) {
  const kinds = [...new Set(matches.map((m) => m.label))].join(', ');
  return new HttpError(422, `Remove the ${kinds} before posting — personal info isn't allowed (Rule 1).`, { matches });
}

/** Throws if the flair doesn't exist or auto-mod finds personal info. Returns the space. */
export async function checkPostContent(input) {
  const space = await Space.findOne({ slug: input.space });
  if (!space) throw new HttpError(400, 'Pick a space');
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
  return space;
}

// A new account's first photo posts wait for a mod: one bad photo is the fastest way to lose trust.
export const IMAGE_REVIEW_COUNT = 2;
export function needsImageReview(author, input) {
  if (input.type !== 'image') return false;
  if (['mod', 'admin'].includes(author.role) || author.desk) return false;
  return (author.imagesApproved || 0) < IMAGE_REVIEW_COUNT;
}

/** Creates a post by `author` from already-validated input (live, or held for photo review). Returns it. */
export async function createPost(author, input, { now = new Date() } = {}) {
  const space = await checkPostContent(input);
  const held = needsImageReview(author, input);
  const post = await Post.create({
    ...(held ? { status: 'held', holdReason: 'new-image' } : {}),
    space: space.slug,
    author: author._id,
    isGhost: !!input.isGhost,
    type: input.type,
    title: input.title,
    body: input.body || '',
    imageUrls: input.type === 'image' ? input.imageUrls : [],
    link: input.type === 'link' ? input.link : undefined,
    poll:
      input.type === 'poll'
        ? {
            options: input.poll.options.map((text) => ({ text, votes: 0 })),
            totalVotes: 0,
            closesAt: new Date(now.getTime() + (input.poll.durationHours || 24) * 3600e3),
          }
        : undefined,
    // Authors auto-upvote their own post (no karma for it), like Reddit.
    ups: 1,
    score: 1,
    hotScore: hotScore(1, now),
    createdAt: now,
  });
  await Vote.create({ user: author._id, targetType: 'post', target: post._id, value: 1 });
  if (!author.desk) await touchStreak(author);
  return post;
}
