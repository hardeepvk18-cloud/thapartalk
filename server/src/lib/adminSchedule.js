// Shared by the admin panel's bulk box and the `npm run schedule` script, so both check
// lines the same way.
import { DESKS } from '../constants.js';
import { User } from '../models/User.js';
import { Space } from '../models/Space.js';
import { ScheduledPost } from '../models/ScheduledPost.js';
import { HttpError } from './http.js';
import { postFields, refinePost, checkPostContent } from './publish.js';
import { parseBulkLines } from './bulkSchedule.js';

/** Who the admin can post as: themselves, anonymously from their own account, or a desk. */
export async function identities(admin) {
  const desks = await User.find({ desk: { $in: DESKS.map((d) => d.slug) } }, { handle: 1, desk: 1 }).lean();
  const bySlug = new Map(desks.map((d) => [d.desk, d]));
  return [
    { id: 'me', label: `${admin.handle} (you)`, user: admin, isGhost: false },
    { id: 'ghost', label: 'Anonymous (from your account)', user: admin, isGhost: true },
    ...DESKS.filter((d) => bySlug.has(d.slug)).map((d) => ({ id: d.slug, label: bySlug.get(d.slug).handle, user: bySlug.get(d.slug), isGhost: false })),
  ];
}

export async function resolveIdentity(admin, as) {
  const found = (await identities(admin)).find((i) => i.id === as);
  if (!found) throw new HttpError(400, 'Pick who to post as');
  const user = found.id === 'me' || found.id === 'ghost' ? admin : await User.findById(found.user._id);
  return { user, isGhost: found.isGhost };
}

/**
 * Checks every line and returns what would be saved. Nothing is written here.
 * past: 'error' (admin panel), 'skip', or 'now' (publish on the next scheduler tick).
 * Lines already scheduled (same title and time) are skipped, so running it twice is safe.
 */
export async function planBulk(admin, text, { now = new Date(), past = 'error' } = {}) {
  const ids = (await identities(admin)).map((i) => i.id);
  const spaces = (await Space.find({}, { slug: 1 }).lean()).map((s) => s.slug);
  const { items, errors } = parseBulkLines(text, { identities: ids, spaces });
  const keep = [];
  const skipped = [];

  for (const item of items) {
    try {
      postFields.superRefine(refinePost).parse({ ...item.input, isGhost: item.as === 'ghost' });
      await checkPostContent({ ...item.input, isGhost: item.as === 'ghost' });
    } catch (err) {
      errors.push({ line: item.line, message: err.issues ? err.issues.map((x) => x.message).join(', ') : err.message });
      continue;
    }
    if (item.publishAt < now) {
      if (past === 'error') {
        errors.push({ line: item.line, message: 'That time has already passed' });
        continue;
      }
      if (past === 'skip') {
        skipped.push({ line: item.line, title: item.input.title, reason: 'time already passed' });
        continue;
      }
    }
    const dupe = await ScheduledPost.exists({ 'payload.title': item.input.title, publishAt: item.publishAt, status: { $ne: 'cancelled' } });
    if (dupe) {
      skipped.push({ line: item.line, title: item.input.title, reason: 'already scheduled' });
      continue;
    }
    keep.push(item);
  }
  errors.sort((a, b) => a.line - b.line);

  const docs = [];
  if (!errors.length) {
    for (const item of keep) {
      const { user, isGhost } = await resolveIdentity(admin, item.as);
      docs.push({ author: user._id, createdBy: admin._id, payload: { ...item.input, isGhost, imageUrls: [] }, publishAt: item.publishAt });
    }
  }
  return { docs, errors, skipped, total: items.length };
}
