import { Router } from 'express';
import { Comment } from '../models/Comment.js';
import { HttpError, assertObjectId } from '../lib/http.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

router.delete('/:id', requireAuth, async (req, res) => {
  const comment = await Comment.findById(assertObjectId(req.params.id, 'comment'));
  if (!comment || String(comment.author) !== String(req.user._id)) throw new HttpError(404, "That comment doesn't exist");
  // Keep the node so replies under it still have a parent; only the text goes.
  comment.status = 'deleted';
  await comment.save();
  res.json({ ok: true });
});

export default router;
