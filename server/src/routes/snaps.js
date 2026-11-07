// Campus Snaps: photos of what's happening on campus right now, gone after 24 hours.
// Always posted under the handle (never anonymous), because photos show people and places.
import { Router } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import multer from 'multer';
import sharp from 'sharp';
import { z } from 'zod';
import { config } from '../config.js';
import { Snap, SnapSeen, snapLifetimeMs, HIGHLIGHT_MS, DAY_MS, REACTIONS } from '../models/Snap.js';
import { HttpError, assertObjectId } from '../lib/http.js';
import { scanFields } from '../lib/automod.js';
import { automodError } from '../lib/publish.js';
import { notify } from '../lib/notify.js';
import { publicAuthor } from '../lib/serialize.js';
import { requireAuth, requireMember, requireMod, requireAdmin } from '../middleware/auth.js';
import { rateLimit } from '../middleware/rateLimit.js';

const router = Router();

export const SNAPS_PER_DAY = 10;
export const REPORTS_TO_HIDE = 3;

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024, files: 1 } });

// Visible = not hidden and not expired. "Live" also means posted within the normal lifetime;
// starred snaps older than that show only under Highlights.
const visible = (now = new Date()) => ({ status: 'live', expiresAt: { $gt: now } });
const live = (now = new Date()) => ({ ...visible(now), createdAt: { $gt: new Date(now.getTime() - snapLifetimeMs()) } });
const AUTHOR_FIELDS = 'handle avatarSeed karma role isOG streakCount streakDay';

function serializeSnap(snap, { viewer, seen } = {}) {
  const mine = viewer && String(snap.author?._id || snap.author) === String(viewer._id);
  return {
    id: String(snap._id),
    imageUrl: snap.image ? `/uploads/${snap.image}` : null,
    caption: snap.caption,
    text: snap.text || '',
    bg: snap.bg || 0,
    author: publicAuthor(snap.author),
    createdAt: snap.createdAt,
    expiresAt: snap.expiresAt,
    reactions: { fire: snap.reactions?.fire || 0, laugh: snap.reactions?.laugh || 0, heart: snap.reactions?.heart || 0 },
    // Only the person who posted it sees how many people watched.
    views: mine ? snap.views : undefined,
    mine: !!mine,
    highlighted: !!snap.highlighted,
    seen: !!seen,
    myReaction: seen?.reaction || null,
  };
}

/** Today's live snaps, oldest first (story order), with what this viewer has already watched. */
router.get('/', async (req, res) => {
  const now = new Date();
  const [snaps, highlights] = await Promise.all([
    Snap.find(live(now)).sort({ createdAt: 1 }).limit(200).populate('author', AUTHOR_FIELDS),
    Snap.find({ ...visible(now), highlighted: true }).sort({ createdAt: -1 }).limit(30).populate('author', AUTHOR_FIELDS),
  ]);
  // Guests can watch snaps; only logged-in users have seen-state, a daily quota or highlight powers.
  const seen = new Map();
  let left = SNAPS_PER_DAY;
  let canHighlight = false;
  if (req.user) {
    const ids = [...snaps, ...highlights].map((s) => s._id);
    const seenRows = await SnapSeen.find({ user: req.user._id, snap: { $in: ids } }).lean();
    for (const r of seenRows) seen.set(String(r.snap), r);
    const postedToday = await Snap.countDocuments({ author: req.user._id, createdAt: { $gt: new Date(Date.now() - DAY_MS) } });
    left = Math.max(0, SNAPS_PER_DAY - postedToday);
    canHighlight = req.user.role === 'admin';
  }
  const out = (s) => serializeSnap(s, { viewer: req.user, seen: seen.get(String(s._id)) });
  res.json({
    snaps: snaps.map(out),
    highlights: highlights.map(out),
    left,
    hours: config.snapHours,
    canHighlight,
  });
});

router.post(
  '/',
  requireMember,
  rateLimit({ name: 'snap', windowMs: 60 * 1000, max: 3, message: 'One moment — try again in a minute' }),
  upload.single('image'),
  async (req, res) => {
    const { caption, text, bg } = z
      .object({
        caption: z.string().trim().max(120).default(''),
        text: z.string().trim().max(180).default(''),
        bg: z.coerce.number().int().min(0).max(7).default(0),
      })
      .parse(req.body || {});

    const hasPhoto = !!req.file;
    if (!hasPhoto && !text) throw new HttpError(400, 'Add a photo or write something.');

    const recent = await Snap.countDocuments({ author: req.user._id, createdAt: { $gt: new Date(Date.now() - DAY_MS) } });
    if (recent >= SNAPS_PER_DAY) throw new HttpError(429, `You can post ${SNAPS_PER_DAY} snaps a day. Try again tomorrow.`);

    const matches = await scanFields(hasPhoto ? { caption } : { text }, { allowPhone: false });
    if (matches.length) throw automodError(matches);

    let image = null;
    if (hasPhoto) {
      let output;
      try {
        // Re-encoding strips EXIF, which carries GPS and device details.
        output = await sharp(req.file.buffer, { limitInputPixels: 40_000_000 })
          .rotate()
          .resize({ width: 1080, height: 1920, fit: 'inside', withoutEnlargement: true })
          .webp({ quality: 78 })
          .toBuffer();
      } catch {
        throw new HttpError(400, "That file isn't a photo we can read");
      }
      await fs.mkdir(config.uploadDir, { recursive: true });
      image = `snap-${crypto.randomBytes(16).toString('hex')}.webp`;
      await fs.writeFile(path.join(config.uploadDir, image), output);
    }

    const snap = await Snap.create({
      author: req.user._id,
      image,
      caption: hasPhoto ? caption : '',
      text: hasPhoto ? '' : text,
      bg: hasPhoto ? 0 : bg,
      // Text snaps are the "what's happening today" layer — always a 24h life, even while photo snaps run longer at launch.
      expiresAt: new Date(Date.now() + (hasPhoto ? snapLifetimeMs() : DAY_MS)),
    });
    await snap.populate('author', AUTHOR_FIELDS);
    res.status(201).json({ snap: serializeSnap(snap, { viewer: req.user }) });
  },
);

async function liveSnap(id) {
  assertObjectId(id);
  const snap = await Snap.findOne({ _id: id, ...visible() });
  if (!snap) throw new HttpError(404, 'This snap has expired or been removed');
  return snap;
}

/** Marks a snap as watched. Counts once per person; your own views don't count. */
router.post('/:id/view', requireAuth, async (req, res) => {
  const snap = await liveSnap(req.params.id);
  const r = await SnapSeen.updateOne(
    { snap: snap._id, user: req.user._id },
    { $setOnInsert: { expiresAt: snap.expiresAt } },
    { upsert: true },
  );
  if (r.upsertedCount && String(snap.author) !== String(req.user._id)) await Snap.updateOne({ _id: snap._id }, { $inc: { views: 1 } });
  res.json({ ok: true });
});

/** One reaction per person; send null to take it back. */
router.post('/:id/react', requireMember, async (req, res) => {
  const { reaction } = z.object({ reaction: z.enum(REACTIONS).nullable() }).parse(req.body);
  const snap = await liveSnap(req.params.id);
  const before = await SnapSeen.findOneAndUpdate(
    { snap: snap._id, user: req.user._id },
    { $set: { reaction }, $setOnInsert: { expiresAt: snap.expiresAt } },
    { upsert: true, new: false },
  );
  const prev = before?.reaction || null;
  if (prev !== reaction) {
    const inc = {};
    if (prev) inc[`reactions.${prev}`] = -1;
    if (reaction) inc[`reactions.${reaction}`] = 1;
    await Snap.updateOne({ _id: snap._id }, { $inc: inc });
  }
  const fresh = await Snap.findById(snap._id).populate('author', AUTHOR_FIELDS);
  res.json({ snap: serializeSnap(fresh, { viewer: req.user, seen: { reaction } }) });
});

/**
 * "I'm in this photo" hides the snap at once, no questions asked: a person's say over their own
 * picture comes first, and a mod can restore it if the request was bogus. Other reports hide it
 * once REPORTS_TO_HIDE different people have reported it.
 */
router.post('/:id/report', requireMember, async (req, res) => {
  const { reason } = z.object({ reason: z.enum(['in-photo', 'other']) }).parse(req.body);
  const snap = await liveSnap(req.params.id);
  if (String(snap.author) === String(req.user._id)) throw new HttpError(400, 'You can delete your own snap instead');
  const before = await SnapSeen.findOneAndUpdate(
    { snap: snap._id, user: req.user._id },
    { $set: { reported: reason }, $setOnInsert: { expiresAt: snap.expiresAt } },
    { upsert: true, new: false },
  );
  if (before?.reported) return res.json({ hidden: snap.status === 'hidden' });

  if (reason === 'in-photo') {
    const hidden = await Snap.findOneAndUpdate({ _id: snap._id, status: 'live' }, { $set: { status: 'hidden', hiddenReason: 'in-photo' }, $inc: { reportCount: 1 } });
    if (hidden) await notify(snap.author, { type: 'mod', text: 'Someone in your snap asked for it to be taken down, so it’s hidden. A mod will take a look.', link: '/' });
    return res.json({ hidden: true });
  }
  const after = await Snap.findOneAndUpdate({ _id: snap._id }, { $inc: { reportCount: 1 } }, { new: true });
  if (after.reportCount >= REPORTS_TO_HIDE && after.status === 'live') {
    await Snap.updateOne({ _id: snap._id, status: 'live' }, { $set: { status: 'hidden', hiddenReason: 'reports' } });
    return res.json({ hidden: true });
  }
  res.json({ hidden: false });
});

async function removeSnap(snap) {
  await Promise.all([
    Snap.deleteOne({ _id: snap._id }),
    SnapSeen.deleteMany({ snap: snap._id }),
    snap.image ? fs.unlink(path.join(config.uploadDir, snap.image)).catch(() => {}) : Promise.resolve(),
  ]);
}

/** The author or a mod can delete a snap for good. */
router.delete('/:id', requireAuth, async (req, res) => {
  assertObjectId(req.params.id);
  const snap = await Snap.findById(req.params.id);
  if (!snap) throw new HttpError(404, 'Not found');
  const isMod = ['mod', 'admin'].includes(req.user.role);
  if (String(snap.author) !== String(req.user._id) && !isMod) throw new HttpError(403, 'Not your snap');
  await removeSnap(snap);
  res.json({ ok: true });
});

/**
 * Admin: star a snap into Highlights (kept 30 days from now) or take it out again (back to its
 * normal lifetime, which may mean it's deleted on the next cleanup).
 */
router.post('/:id/highlight', requireAdmin, async (req, res) => {
  const { on } = z.object({ on: z.boolean() }).parse(req.body);
  const snap = await liveSnap(req.params.id);
  const expiresAt = on ? new Date(Date.now() + HIGHLIGHT_MS) : new Date(snap.createdAt.getTime() + snapLifetimeMs());
  await Snap.updateOne({ _id: snap._id }, { $set: { highlighted: on, expiresAt } });
  // Keep the view/reaction rows alive as long as the snap.
  await SnapSeen.updateMany({ snap: snap._id }, { $set: { expiresAt } });
  res.json({ ok: true, highlighted: on, expiresAt });
});

// ---------- Mods ----------
router.get('/mod/queue', requireMod, async (req, res) => {
  const snaps = await Snap.find({ expiresAt: { $gt: new Date() }, $or: [{ status: 'hidden' }, { reportCount: { $gt: 0 } }] })
    .sort({ status: 1, createdAt: -1 })
    .limit(50)
    .populate('author', 'handle');
  res.json({
    snaps: snaps.map((s) => ({
      id: String(s._id),
      imageUrl: s.image ? `/uploads/${s.image}` : null,
      caption: s.caption,
      text: s.text || '',
      bg: s.bg || 0,
      author: s.author?.handle ?? '[deleted]',
      status: s.status,
      hiddenReason: s.hiddenReason,
      reportCount: s.reportCount,
      createdAt: s.createdAt,
    })),
  });
});

router.post('/:id/mod', requireMod, async (req, res) => {
  const { action } = z.object({ action: z.enum(['restore', 'remove']) }).parse(req.body);
  assertObjectId(req.params.id);
  const snap = await Snap.findById(req.params.id);
  if (!snap) throw new HttpError(404, 'Not found');
  if (action === 'remove') await removeSnap(snap);
  else await Snap.updateOne({ _id: snap._id }, { $set: { status: 'live', hiddenReason: null, reportCount: 0 } });
  res.json({ ok: true });
});

/** Scheduler job: delete expired snaps and their files. */
export async function cleanupExpiredSnaps(now = new Date()) {
  const expired = await Snap.find({ expiresAt: { $lte: now } }, { image: 1 }).limit(500).lean();
  for (const s of expired) await removeSnap(s);
  return expired.length;
}

export default router;
