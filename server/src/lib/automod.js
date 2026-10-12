import { config } from '../config.js';
import { BlockedTerm } from '../models/misc.js';

// Anti-doxxing filters. Each rule returns the matched snippets so the client can highlight them
// and the user can edit instead of guessing what got blocked.

const RULES = [
  {
    type: 'phone',
    label: 'phone number',
    // Indian mobile numbers: optional +91 / 0 prefix, 10 digits starting 6-9, spaces or dashes allowed.
    regex: /(?<!\d)(?:\+?91[\s-]?|0)?[6-9](?:[\s-]?\d){9}(?!\d)/g,
  },
  {
    type: 'aadhaar',
    label: 'ID number',
    regex: /(?<!\d)[2-9]\d{3}[\s-]?\d{4}[\s-]?\d{4}(?!\d)/g,
  },
  {
    type: 'email',
    label: 'email address',
    regex: /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi,
  },
  {
    type: 'social',
    label: 'social media handle',
    regex: /(?:instagram\.com\/|snapchat\.com\/add\/|(?:insta(?:gram)?|snap(?:chat)?|ig)\s*(?:id|handle)?\s*[:\-]\s*@?)[\w.]{3,30}/gi,
  },
];

function rollRule() {
  return { type: 'roll', label: 'roll number', regex: new RegExp(config.rollNumberRegex, 'g') };
}

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Scan text for personal information.
 * @param {string} text
 * @param {{ allowPhone?: boolean, terms?: string[] }} options
 * @returns {{ type: string, label: string, text: string, index: number }[]}
 */
export function scanText(text, { allowPhone = false, terms = [] } = {}) {
  if (!text) return [];
  const rules = [...RULES, rollRule()];
  if (terms.length) {
    rules.push({
      type: 'blocked_term',
      label: 'blocked name or term',
      regex: new RegExp(`(?<![\\p{L}\\p{N}])(?:${terms.map(escapeRegex).join('|')})(?![\\p{L}\\p{N}])`, 'giu'),
    });
  }

  const matches = [];
  for (const rule of rules) {
    if (allowPhone && rule.type === 'phone') continue;
    for (const m of text.matchAll(rule.regex)) {
      matches.push({ type: rule.type, label: rule.label, text: m[0].trim(), index: m.index, end: m.index + m[0].length });
    }
  }

  // Drop matches nested inside an earlier, longer one (e.g. digits inside a phone number).
  matches.sort((a, b) => a.index - b.index || b.end - a.end);
  const result = [];
  let lastEnd = -1;
  for (const m of matches) {
    if (m.index >= lastEnd) {
      result.push({ type: m.type, label: m.label, text: m.text, index: m.index });
      lastEnd = m.end;
    }
  }
  return result;
}

// Blocked terms are read from the DB and cached for a minute.
let termCache = { at: 0, terms: [] };
export async function getBlockedTerms() {
  if (Date.now() - termCache.at < 60_000) return termCache.terms;
  const rows = await BlockedTerm.find({}, { term: 1 }).lean();
  termCache = { at: Date.now(), terms: rows.map((r) => r.term) };
  return termCache.terms;
}
export function clearTermCache() {
  termCache = { at: 0, terms: [] };
}

/** Scan several named fields; returns [] when everything is clean. */
export async function scanFields(fields, options = {}) {
  const terms = await getBlockedTerms();
  const found = [];
  for (const [field, value] of Object.entries(fields)) {
    for (const m of scanText(value, { ...options, terms })) found.push({ field, ...m });
  }
  return found;
}
