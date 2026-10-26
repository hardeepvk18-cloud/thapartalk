import { Router } from 'express';
import { z } from 'zod';
import { scanFields } from '../lib/automod.js';
import { Comment } from '../models/Comment.js';
import { HttpError, assertObjectId } from '../lib/http.js';
import { requireAuth, requireMember } from '../middleware/auth.js';

const router = Router();

router.delete('/:id', requireAuth, async (req, res) => {
  const comment = await Comment.findById(assertObjectId(req.params.id, 'comment'));
  if (!comment || String(comment.author) !== String(req.user._id)) throw new HttpError(404, "That comment doesn't exist");
  // Keep the node so replies under it still have a parent; only the text goes.
  comment.status = 'deleted';
  await comment.save();
  res.json({ ok: true });
});

router.patch('/:id', requireMember, async (req, res) => {
  const { body } = z.object({ body: z.string().trim().min(1, 'Write something').max(5000) }).parse(req.body);
  const comment = await Comment.findById(assertObjectId(req.params.id, 'comment'));
  if (!comment || String(comment.author) !== String(req.user._id) || !['live', 'held'].includes(comment.status)) {
    throw new HttpError(404, "That comment doesn't exist");
  }
  const matches = await scanFields({ body });
  if (matches.length) {
    const kinds = [...new Set(matches.map((m) => m.label))].join(', ');
    throw new HttpError(422, `Remove the ${kinds} before saving — personal info isn't allowed (Rule 1).`, { matches });
  }
  comment.body = body;
  comment.editedAt = new Date();
  await comment.save();
  res.json({ body: comment.body, editedAt: comment.editedAt });
});

export default router;
