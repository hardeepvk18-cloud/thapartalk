import { Router } from 'express';
import { z } from 'zod';
import { WikiPage } from '../models/misc.js';
import { HttpError } from '../lib/http.js';
import { requireAuth, requireMod } from '../middleware/auth.js';

const router = Router();
const slugSchema = z.string().trim().toLowerCase().regex(/^[a-z0-9-]{2,40}$/, 'Use 2-40 lowercase letters, numbers or dashes');

router.get('/', requireAuth, async (req, res) => {
  const pages = await WikiPage.find({}, { slug: 1, title: 1, updatedAt: 1 }).sort({ title: 1 }).lean();
  res.json({ pages: pages.map((p) => ({ slug: p.slug, title: p.title, updatedAt: p.updatedAt })) });
});

router.get('/:slug', requireAuth, async (req, res) => {
  const page = await WikiPage.findOne({ slug: String(req.params.slug) }).lean();
  if (!page) throw new HttpError(404, 'No wiki page with that name');
  res.json({ page: { slug: page.slug, title: page.title, body: page.body, updatedBy: page.updatedBy, updatedAt: page.updatedAt } });
});

// Mods create or edit pages. Edits are attributed by handle, like a subreddit wiki's revision author.
router.put('/:slug', requireMod, async (req, res) => {
  const slug = slugSchema.parse(req.params.slug);
  const { title, body } = z.object({ title: z.string().trim().min(2).max(120), body: z.string().max(20000) }).parse(req.body);
  const page = await WikiPage.findOneAndUpdate(
    { slug },
    { $set: { title, body, updatedBy: req.user.handle } },
    { upsert: true, new: true },
  ).lean();
  res.json({ page: { slug: page.slug, title: page.title, body: page.body, updatedBy: page.updatedBy, updatedAt: page.updatedAt } });
});

export default router;
