import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { FLAG_REASONS } from '../constants.js';
import { Post } from '../models/Post.js';
import { Comment } from '../models/Comment.js';
import { Flag, ModLog } from '../models/misc.js';
import { HttpError, assertObjectId } from '../lib/http.js';
import { requireMember } from '../middleware/auth.js';
import { rateLimit } from '../middleware/rateLimit.js';

const router = Router();
const MODELS = { post: Post, comment: Comment };

router.post(
  '/',
  requireMember,
  rateLimit({ name: 'flag', windowMs: 60 * 60 * 1000, max: 30 }),
  async (req, res) => {
    const input = z
      .object({
        targetType: z.enum(['post', 'comment']),
        targetId: z.string(),
        reason: z.enum(FLAG_REASONS),
        note: z.string().trim().max(200).optional(),
      })
      .parse(req.body);
    const Model = MODELS[input.targetType];
    const targetId = assertObjectId(input.targetId, input.targetType);

    const target = await Model.findOne({ _id: targetId, status: 'live' });
    if (!target) throw new HttpError(404, `That ${input.targetType} doesn't exist`);
    if (String(target.author) === String(req.user._id)) throw new HttpError(400, "You can't report your own post — delete it instead");

    try {
      await Flag.create({ user: req.user._id, targetType: input.targetType, target: targetId, reason: input.reason, note: input.note });
    } catch (err) {
      if (err?.code === 11000) throw new HttpError(409, "You've already reported this");
      throw err;
    }

    // Increment and, at the threshold, hold for review — in one atomic update.
    const updated = await Model.findOneAndUpdate(
      { _id: targetId },
      [
        { $set: { flagCount: { $add: ['$flagCount', 1] } } },
        {
          $set: {
            status: {
              $cond: [{ $and: [{ $eq: ['$status', 'live'] }, { $gte: ['$flagCount', config.flagThreshold] }] }, 'held', '$status'],
            },
          },
        },
      ],
      { new: true },
    );

    const justHeld = updated.status === 'held' && updated.flagCount === config.flagThreshold;
    if (justHeld) {
      await ModLog.create({
        action: 'auto_hold',
        targetType: input.targetType,
        target: targetId,
        post: input.targetType === 'post' ? targetId : updated.post,
        space: input.targetType === 'post' ? updated.space : undefined,
        modHandle: 'auto',
        note: `Held after ${config.flagThreshold} reports`,
      });
    }
    res.json({ ok: true, held: updated.status === 'held' });
  },
);

export default router;
