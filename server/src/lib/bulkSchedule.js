// Parses the admin's bulk schedule box. One post per line:
//   2026-10-15 22:00 | ghost | hostel-life | Title | Body (optional)
//   2026-10-16 09:30 | campus-desk | events | Fest passes are out | poll: Yes / No / Already have one
// Times are IST. "as" is: me, ghost, or a desk slug. A last field starting with "poll:" makes a poll.

const LINE = /^(\d{4}-\d{2}-\d{2})\s+(\d{1,2}):(\d{2})$/;

export function parseBulkLines(text, { identities, spaces }) {
  const items = [];
  const errors = [];
  const lines = String(text || '').split(/\r?\n/);
  lines.forEach((raw, i) => {
    const line = raw.trim();
    if (!line || line.startsWith('#')) return;
    const n = i + 1;
    const parts = line.split('|').map((p) => p.trim());
    if (parts.length < 4) return errors.push({ line: n, message: 'Needs at least: time | as | flair | title' });
    const [when, as, space, title, ...rest] = parts;

    const m = LINE.exec(when);
    if (!m || Number(m[2]) > 23 || Number(m[3]) > 59) return errors.push({ line: n, message: `Time "${when}" should look like 2026-10-15 22:00` });
    const publishAt = new Date(`${m[1]}T${m[2].padStart(2, '0')}:${m[3]}:00+05:30`);
    if (Number.isNaN(publishAt.getTime())) return errors.push({ line: n, message: `"${when}" isn't a real date` });

    if (!identities.includes(as)) return errors.push({ line: n, message: `"${as}" should be one of: ${identities.join(', ')}` });
    if (!spaces.includes(space)) return errors.push({ line: n, message: `Unknown flair "${space}"` });

    // Titles and bodies may themselves contain "|", so everything after the title is the body.
    const last = rest.join(' | ');
    const pollMatch = /^poll:\s*(.+)$/i.exec(last);
    if (pollMatch) {
      const options = pollMatch[1].split('/').map((o) => o.trim()).filter(Boolean);
      if (options.length < 2 || options.length > 6) return errors.push({ line: n, message: 'A poll needs 2 to 6 options separated by /' });
      items.push({ line: n, publishAt, as, input: { space, type: 'poll', title, body: '', poll: { options, durationHours: 24 } } });
    } else {
      items.push({ line: n, publishAt, as, input: { space, type: 'text', title, body: last } });
    }
  });
  return { items, errors };
}
