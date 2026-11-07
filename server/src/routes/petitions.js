// ThaparVoice petitions.
//   Public (no login): list, read, verify a report.  Members: create (goes to mod review), sign once.
//   Mods: approve/reject, post status updates (every signer is notified), hide a comment.
//   Any member can download the PDF report once a petition reaches its goal.
import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { Petition, Signature, PETITION_CATEGORIES, PETITION_UPDATE_TYPES } from '../models/Petition.js';
import { Notification } from '../models/misc.js';
import { HttpError, assertObjectId } from '../lib/http.js';
import { scanFields } from '../lib/automod.js';
import { automodError } from '../lib/publish.js';
import { notify } from '../lib/notify.js';
import { pushToUsers } from '../lib/push.js';
import { buildPetitionReport, foldSmallGroups, pdfSafe } from '../lib/petitionReport.js';
import { requireAuth, requireMember, requireMod, requireAdmin } from '../middleware/auth.js';
import { rateLimit } from '../middleware/rateLimit.js';

const router = Router();
const MILESTONES = [100, 250, 500, 750];
const isMod = (u) => !!u && ['mod', 'admin'].includes(u.role);

function serializePetition(p, { viewer, signed = false } = {}) {
  const reached = p.signatureCount >= p.goal;
  return {
    id: String(p._id),
    title: p.title,
    ask: p.ask,
    body: p.body,
    category: p.category,
    status: p.status,
    rejectReason: p.status === 'rejected' ? p.rejectReason || null : null,
    goal: p.goal,
    signatureCount: p.signatureCount,
    goalReachedAt: p.goalReachedAt || null,
    updates: (p.updates || []).map((u) => ({ type: u.type, text: u.text, at: u.at })),
    createdAt: p.createdAt,
    isMine: !!viewer && String(p.createdBy) === String(viewer._id),
    signed,
    // The code is printed on the PDF, so it only exists publicly once the PDF does.
    verifyCode: reached ? p.verifyCode : null,
    canDownload: reached && !!viewer?.onboarded,
  };
}

// ---------- Public ----------

router.get('/', async (req, res) => {
  const q = z.object({ sort: z.enum(['top', 'new']).default('top'), status: z.enum(['live', 'closed']).default('live') }).parse(req.query);
  const sort = q.sort === 'top' ? { signatureCount: -1, _id: -1 } : { _id: -1 };
  const rows = await Petition.find({ status: q.status }).sort(sort).limit(50);
  const signedSet = new Set();
  if (req.user) {
    const sigs = await Signature.find({ user: req.user._id, petition: { $in: rows.map((r) => r._id) } }, { petition: 1 }).lean();
    sigs.forEach((s) => signedSet.add(String(s.petition)));
  }
  res.json({ petitions: rows.map((p) => serializePetition(p, { viewer: req.user, signed: signedSet.has(String(p._id)) })) });
});

router.get('/mine', requireAuth, async (req, res) => {
  const rows = await Petition.find({ createdBy: req.user._id }).sort({ _id: -1 }).limit(20);
  res.json({ petitions: rows.map((p) => serializePetition(p, { viewer: req.user })) });
});

router.get('/review', requireMod, async (req, res) => {
  const rows = await Petition.find({ status: 'pending' }).sort({ _id: 1 }).limit(50);
  res.json({ petitions: rows.map((p) => serializePetition(p, { viewer: req.user })) });
});

router.get('/verify/:code', async (req, res) => {
  const code = z.string().regex(/^[A-F0-9]{8}$/).safeParse(req.params.code);
  const p = code.success ? await Petition.findOne({ verifyCode: code.data }) : null;
  if (!p || p.signatureCount < p.goal) throw new HttpError(404, 'No report matches that code');
  res.json({ petition: serializePetition(p) });
});

async function loadVisible(id, viewer) {
  const p = await Petition.findById(assertObjectId(id, 'petition'));
  // Pending and rejected petitions are only visible to their creator and to mods.
  if (!p || (!['live', 'closed'].includes(p.status) && !isMod(viewer) && String(p.createdBy) !== String(viewer?._id))) {
    throw new HttpError(404, "That petition doesn't exist");
  }
  return p;
}

router.get('/:id', async (req, res) => {
  const p = await loadVisible(req.params.id, req.user);
  const [signed, comments] = await Promise.all([
    req.user ? Signature.exists({ petition: p._id, user: req.user._id }) : null,
    Signature.find({ petition: p._id, comment: { $nin: [null, ''] }, commentHidden: { $ne: true } }, { comment: 1, createdAt: 1 })
      .sort({ _id: -1 })
      .limit(40)
      .lean(),
  ]);
  res.json({
    petition: serializePetition(p, { viewer: req.user, signed: !!signed }),
    comments: comments.map((c) => ({ id: String(c._id), text: c.comment, at: c.createdAt })),
  });
});

// ---------- Members ----------

const createSchema = z.object({
  title: z.string().trim().min(10, 'Make the title a bit clearer (10+ characters)').max(120),
  ask: z.string().trim().min(10, 'Say exactly what should change').max(300),
  body: z.string().trim().max(5000).default(''),
  category: z.enum(PETITION_CATEGORIES),
});

router.post(
  '/',
  requireMember,
  rateLimit({ name: 'petition-create', windowMs: 24 * 60 * 60 * 1000, max: 3, message: 'You can start 3 petitions a day' }),
  async (req, res) => {
    const input = createSchema.parse(req.body);
    const matches = await scanFields({ title: input.title, ask: input.ask, body: input.body });
    if (matches.length) throw automodError(matches);
    let petition;
    for (let attempt = 0; attempt < 3 && !petition; attempt += 1) {
      try {
        petition = await Petition.create({ ...input, createdBy: req.user._id, verifyCode: crypto.randomBytes(4).toString('hex').toUpperCase() });
      } catch (err) {
        if (err.code !== 11000) throw err; // verify code collision: try another
      }
    }
    res.status(201).json({ petition: serializePetition(petition, { viewer: req.user }) });
  },
);

router.post(
  '/:id/sign',
  requireMember,
  rateLimit({ name: 'petition-sign', windowMs: 60 * 60 * 1000, max: 30 }),
  async (req, res) => {
    const { comment } = z.object({ comment: z.string().trim().max(280).optional() }).parse(req.body);
    const id = assertObjectId(req.params.id, 'petition');
    if (!(await Petition.exists({ _id: id, status: 'live' }))) throw new HttpError(404, 'This petition is not open for signatures');
    if (comment) {
      const matches = await scanFields({ comment });
      if (matches.length) throw automodError(matches);
    }

    try {
      await Signature.create({ petition: id, user: req.user._id, hostel: req.user.hostel || null, year: req.user.year || null, comment: comment || undefined });
    } catch (err) {
      if (err.code === 11000) throw new HttpError(409, "You've already signed this petition");
      throw err;
    }
    const p = await Petition.findOneAndUpdate({ _id: id }, { $inc: { signatureCount: 1 } }, { new: true });

    const count = p.signatureCount;
    if (count >= p.goal && !p.goalReachedAt) {
      // Conditional, so exactly one request records the moment the goal was reached.
      const first = await Petition.updateOne({ _id: id, goalReachedAt: null }, { $set: { goalReachedAt: new Date() } });
      if (first.modifiedCount) {
        notify(p.createdBy, { type: 'petition', text: `Your petition "${p.title.slice(0, 60)}" reached ${p.goal} signatures. The report PDF is ready.`, link: `/petitions/${id}` });
      }
    } else if (MILESTONES.includes(count)) {
      notify(p.createdBy, { type: 'petition', text: `Your petition "${p.title.slice(0, 60)}" has ${count} signatures 🔥`, link: `/petitions/${id}` });
    }
    res.status(201).json({ signatureCount: count, goal: p.goal, goalReached: count >= p.goal });
  },
);

router.get('/:id/report.pdf', requireMember, async (req, res) => {
  const p = await loadVisible(req.params.id, req.user);
  if (p.signatureCount < p.goal) throw new HttpError(403, `The report unlocks at ${p.goal} signatures`);

  const group = (field) => Signature.aggregate([{ $match: { petition: p._id } }, { $group: { _id: `$${field}`, count: { $sum: 1 } } }]);
  const [range, years, hostels, comments] = await Promise.all([
    Signature.aggregate([{ $match: { petition: p._id } }, { $group: { _id: null, first: { $min: '$createdAt' }, last: { $max: '$createdAt' }, total: { $sum: 1 } } }]),
    group('year'),
    group('hostel'),
    Signature.find({ petition: p._id, comment: { $nin: [null, ''] }, commentHidden: { $ne: true } }, { comment: 1 }).sort({ _id: -1 }).limit(15).lean(),
  ]);
  const stats = range[0] || { first: p.createdAt, last: new Date(), total: p.signatureCount };
  const toRows = (rows) => foldSmallGroups(rows.map((r) => ({ label: r._id, count: r.count })));

  const doc = buildPetitionReport({
    petition: p,
    appName: config.appName,
    total: stats.total,
    firstAt: stats.first,
    lastAt: stats.last,
    byYear: toRows(years),
    byHostel: toRows(hostels),
    comments: comments.map((c) => pdfSafe(c.comment)).filter(Boolean),
    verifyUrl: `${config.clientOrigin}/petitions/verify/${p.verifyCode}`,
  });
  const filename = `petition-${pdfSafe(p.title).toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 50)}.pdf`;
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  doc.pipe(res);
});

// ---------- Mods ----------

// Admin only: permanently remove a petition and all of its signatures. Irreversible.
router.delete('/:id', requireAdmin, async (req, res) => {
  const id = assertObjectId(req.params.id, 'petition');
  const petition = await Petition.findById(id);
  if (!petition) throw new HttpError(404, 'This petition no longer exists');
  const sigs = await Signature.deleteMany({ petition: id });
  await Petition.deleteOne({ _id: id });
  res.json({ ok: true, removedSignatures: sigs.deletedCount });
});

router.post('/:id/review', requireMod, async (req, res) => {
  const { decision, reason } = z
    .object({ decision: z.enum(['approve', 'reject']), reason: z.string().trim().max(300).optional() })
    .refine((v) => v.decision === 'approve' || (v.reason && v.reason.length >= 5), { message: 'Give the creator a reason', path: ['reason'] })
    .parse(req.body);
  const p = await Petition.findOneAndUpdate(
    { _id: assertObjectId(req.params.id, 'petition'), status: 'pending' },
    { $set: { status: decision === 'approve' ? 'live' : 'rejected', rejectReason: decision === 'reject' ? reason : undefined, reviewedBy: req.user.handle } },
    { new: true },
  );
  if (!p) throw new HttpError(404, 'Already reviewed');
  notify(p.createdBy, {
    type: 'petition',
    text: decision === 'approve' ? `Your petition "${p.title.slice(0, 60)}" is live. Share it!` : `Your petition "${p.title.slice(0, 60)}" wasn't approved: ${reason}`,
    link: `/petitions/${p._id}`,
  });
  res.json({ petition: serializePetition(p, { viewer: req.user }) });
});

const UPDATE_LABEL = { submitted: 'Submitted to the college', responded: 'The college responded', resolved: 'Resolved', update: 'Update' };

router.post('/:id/updates', requireMod, async (req, res) => {
  const { type, text } = z.object({ type: z.enum(PETITION_UPDATE_TYPES), text: z.string().trim().min(5).max(1000) }).parse(req.body);
  const set = type === 'resolved' ? { status: 'closed' } : {};
  const p = await Petition.findOneAndUpdate(
    { _id: assertObjectId(req.params.id, 'petition'), status: { $in: ['live', 'closed'] } },
    { $push: { updates: { type, text, by: req.user.handle, at: new Date() } }, $set: set },
    { new: true },
  );
  if (!p) throw new HttpError(404, "That petition doesn't exist");

  // Tell every signer: this is what brings people back to the platform.
  const signers = await Signature.find({ petition: p._id }, { user: 1 }).lean();
  const docs = [...new Set([String(p.createdBy), ...signers.map((s) => String(s.user))])].map((user) => ({
    user, type: 'petition', text: `${UPDATE_LABEL[type]}: "${p.title.slice(0, 60)}"`, link: `/petitions/${p._id}`,
  }));
  for (let i = 0; i < docs.length; i += 1000) await Notification.insertMany(docs.slice(i, i + 1000), { ordered: false });
  pushToUsers(docs.map((d) => d.user), { title: 'ThaparVoice', body: docs[0]?.text, url: `/petitions/${p._id}`, tag: `petition-${p._id}` }, 'petitions').catch((err) =>
    console.error('push failed', err.message),
  );

  res.json({ petition: serializePetition(p, { viewer: req.user }), notified: docs.length });
});

router.post('/:id/comments/:sigId/hide', requireMod, async (req, res) => {
  const r = await Signature.updateOne(
    { _id: assertObjectId(req.params.sigId, 'comment'), petition: assertObjectId(req.params.id, 'petition') },
    { $set: { commentHidden: true } },
  );
  if (!r.matchedCount) throw new HttpError(404, "That comment doesn't exist");
  res.json({ ok: true });
});

export default router;
