import { Router } from 'express';
import { z } from 'zod';
import { User } from '../models/User.js';
import { Post } from '../models/Post.js';
import { HOSTELS, YEARS } from '../constants.js';
import { generateHandle, generateAvatarSeed, HANDLE_REGEX, isReservedHandle } from '../lib/identity.js';
import { HttpError } from '../lib/http.js';
import { scanText, getBlockedTerms } from '../lib/automod.js';
import { serializeMe, publicAuthor, canChangeHandle } from '../lib/serialize.js';
import { serializePostsFor } from '../lib/viewerState.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

router.get('/handle-suggestion', requireAuth, (req, res) => {
  res.json({ handle: generateHandle(), avatarSeed: generateAvatarSeed() });
});

const updateSchema = z.object({
  handle: z.string().trim().regex(HANDLE_REGEX, '3-30 letters, numbers or _, starting with a letter').optional(),
  avatarSeed: z.string().regex(/^[a-f0-9]{8,24}$/).optional(),
  hostel: z.union([z.enum(HOSTELS), z.literal('')]).optional(),
  year: z.union([z.enum(YEARS), z.literal('')]).optional(),
  branch: z.string().trim().max(40).optional(),
  acceptRules: z.literal(true).optional(),
});

router.patch('/me', requireAuth, async (req, res) => {
  const body = updateSchema.parse(req.body);
  const user = req.user;

  if (!user.onboarded && !body.acceptRules) throw new HttpError(400, 'Accept the community rules to continue');

  if (body.handle && body.handle !== user.handle) {
    if (!canChangeHandle(user)) throw new HttpError(400, 'You can change your handle once every 30 days');
    if (isReservedHandle(body.handle)) throw new HttpError(400, 'That handle is reserved — pick another');
    if (scanText(body.handle, { terms: await getBlockedTerms() }).length) throw new HttpError(400, 'Pick a different handle');
    const taken = await User.exists({ handleLower: body.handle.toLowerCase(), _id: { $ne: user._id } });
    if (taken) throw new HttpError(409, 'That handle is taken');
    if (user.onboarded) user.handleChangedAt = new Date();
    user.handle = body.handle;
  }
  if (body.avatarSeed) user.avatarSeed = body.avatarSeed;
  if (body.hostel !== undefined) user.hostel = body.hostel;
  if (body.year !== undefined) user.year = body.year;
  if (body.branch !== undefined) user.branch = body.branch;
  if (body.acceptRules && !user.onboarded) {
    user.onboarded = true;
    user.rulesAcceptedAt = new Date();
  }
  await user.save();
  res.json({ user: serializeMe(user) });
});

router.get('/:handle', requireAuth, async (req, res) => {
  const user = await User.findOne({ handleLower: String(req.params.handle).toLowerCase() });
  if (!user) throw new HttpError(404, 'No one with that handle');
  // Ghost posts are excluded — listing them here would unmask them.
  const posts = await Post.find({ author: user._id, isGhost: false, status: 'live' }).sort({ _id: -1 }).limit(25).populate('author');
  res.json({
    user: { ...publicAuthor(user), joinedAt: user.createdAt },
    posts: await serializePostsFor(posts, req.user),
  });
});

export default router;
