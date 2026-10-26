import { Router } from 'express';
import { z } from 'zod';
import { Post } from '../models/Post.js';
import { Comment } from '../models/Comment.js';
import { User } from '../models/User.js';
import { Vote } from '../models/misc.js';
import { HttpError, assertObjectId } from '../lib/http.js';
import { hotScoreExpr, crossedMilestone } from '../lib/ranking.js';
import { notify } from '../lib/notify.js';
import { touchStreak } from '../lib/streak.js';
import { requireMember } from '../middleware/auth.js';
import { rateLimit } from '../middleware/rateLimit.js';

const router = Router();

const MODELS = { post: Post, comment: Comment };

/**
 * Swap the user's vote atomically and return the value it replaced.
 * findOneAndUpdate/Delete return the previous document in one round trip, so two identical
 * requests racing each other can't both count: the second one sees its own value as "previous".
 */
async function swapVote(userId, targetType, targetId, value) {
  if (value === 0) {
    const prev = await Vote.findOneAndDelete({ user: userId, target: targetId });
    return prev?.value ?? 0;
  }
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const prev = await Vote.findOneAndUpdate(
        { user: userId, target: targetId },
        { $set: { value, targetType } },
        { upsert: true, new: false },
      );
      return prev?.value ?? 0;
    } catch (err) {
      // Two concurrent upserts can both try to insert; the unique index rejects one. Retry as an update.
      if (err?.code !== 11000 || attempt === 1) throw err;
    }
  }
  return 0;
}

router.post(
  '/',
  requireMember,
  rateLimit({ name: 'vote', windowMs: 60 * 1000, max: 60, message: 'Voting too fast' }),
  async (req, res) => {
    const input = z
      .object({
        targetType: z.enum(['post', 'comment']),
        targetId: z.string(),
        value: z.union([z.literal(1), z.literal(-1), z.literal(0)]),
      })
      .parse(req.body);
    const Model = MODELS[input.targetType];
    const targetId = assertObjectId(input.targetId, input.targetType);

    const target = await Model.findOne({ _id: targetId, status: 'live' }, { author: 1, isGhost: 1, createdAt: 1 });
    if (!target) throw new HttpError(404, `That ${input.targetType} doesn't exist`);

    const prev = await swapVote(req.user._id, input.targetType, targetId, input.value);
    const dUps = (input.value === 1 ? 1 : 0) - (prev === 1 ? 1 : 0);
    const dDowns = (input.value === -1 ? 1 : 0) - (prev === -1 ? 1 : 0);
    const dScore = dUps - dDowns;

    let updated = target;
    if (dScore !== 0 || dUps !== 0 || dDowns !== 0) {
      // Pipeline update: increments and the derived hotScore are computed inside MongoDB in one write.
      const stages = [
        { $set: { ups: { $add: ['$ups', dUps] }, downs: { $add: ['$downs', dDowns] }, score: { $add: ['$score', dScore] } } },
      ];
      if (input.targetType === 'post') stages.push({ $set: { hotScore: hotScoreExpr() } });
      updated = await Model.findOneAndUpdate({ _id: targetId }, stages, { new: true });

      const isSelf = String(target.author) === String(req.user._id);
      if (!isSelf && !target.isGhost && dScore !== 0) {
        await User.updateOne({ _id: target.author }, { $inc: { karma: dScore } });
      }

      if (input.targetType === 'post' && dUps > 0) {
        const milestone = crossedMilestone(updated.ups - dUps, updated.ups);
        if (milestone) {
          notify(target.author, { type: 'milestone', text: `Your post "${updated.title.slice(0, 60)}" hit ${milestone} upvotes 🔥`, link: `/p/${updated._id}` });
        }
      }
    }

    if (input.value !== 0) await touchStreak(req.user);
    res.json({ score: updated.score, myVote: input.value });
  },
);

export default router;
