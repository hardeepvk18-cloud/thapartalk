import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Aggregator } from 'mingo';
import { scanText } from '../src/lib/automod.js';
import { hotScore, hotScoreExpr, crossedMilestone } from '../src/lib/ranking.js';
import { isAllowedEmail, hashEmail, generateHandle, HANDLE_REGEX } from '../src/lib/identity.js';
import { serializePost, serializeComment, badgesFor } from '../src/lib/serialize.js';
import { encodeCursor, decodeCursor } from '../src/lib/http.js';

const types = (text, opts) => scanText(text, opts).map((m) => m.type);

test('automod blocks Indian phone numbers in common formats', () => {
  for (const s of ['call 9876543210', '+91 98765 43210', '+91-9876543210', '098765-43210', 'num: 98765-432-10']) {
    assert.deepEqual(types(s), ['phone'], s);
  }
});

test('automod ignores ordinary numbers', () => {
  for (const s of ['scored 98 in DSA', 'room 1204', 'price ₹2500', 'year 2026', 'CGPA 8.75', '12345']) {
    assert.deepEqual(types(s), [], s);
  }
});

test('automod blocks roll numbers, emails, social handles and ID numbers', () => {
  assert.deepEqual(types('his roll no is 102203456'), ['roll']);
  assert.deepEqual(types('mail her at someone@thapar.edu'), ['email']);
  assert.deepEqual(types('insta: @some.person'), ['social']);
  assert.deepEqual(types('instagram.com/some_person'), ['social']);
  assert.deepEqual(types('aadhaar 2345 6789 0123'), ['aadhaar']);
});

test('automod phone exemption only lifts the phone rule', () => {
  assert.deepEqual(types('call 9876543210', { allowPhone: true }), []);
  assert.deepEqual(types('roll 102203456', { allowPhone: true }), ['roll']);
});

test('automod blocked terms match whole words, case-insensitively', () => {
  assert.deepEqual(types('I saw Rahul Verma today', { terms: ['rahul verma'] }), ['blocked_term']);
  assert.deepEqual(types('rahulvermafan', { terms: ['rahul verma'] }), []);
  assert.deepEqual(types('regex chars (a+b) ok', { terms: ['(a+b)'] }), ['blocked_term']);
});

test('automod returns the matched text so the client can highlight it', () => {
  const [m] = scanText('ping 9876543210 asap');
  assert.equal(m.text, '9876543210');
  assert.equal(m.index, 5);
});

test('hotScore: newer beats older at equal votes; more votes beat fewer at equal age', () => {
  const t = new Date('2026-10-01T00:00:00Z');
  const later = new Date(t.getTime() + 3600e3);
  assert.ok(hotScore(10, later) > hotScore(10, t));
  assert.ok(hotScore(100, t) > hotScore(10, t));
  assert.ok(hotScore(-10, t) < hotScore(0, t));
  // 12.5 hours of age is worth one order of magnitude of votes.
  assert.ok(Math.abs(hotScore(10, new Date(t.getTime() + 45000e3)) - hotScore(100, t)) < 1e-9);
});

test('hotScoreExpr computes the same value inside a Mongo pipeline as hotScore in JS', () => {
  const createdAt = new Date('2026-10-12T18:30:00Z');
  for (const score of [-7, -1, 0, 1, 2, 57, 1234]) {
    const [row] = new Aggregator([{ $set: { hot: hotScoreExpr() } }]).run([{ score, createdAt }]);
    assert.ok(Math.abs(row.hot - hotScore(score, createdAt)) < 1e-9, `score ${score}`);
  }
});

test('flag pipeline holds content exactly at the threshold', () => {
  const threshold = 5;
  const stages = [
    { $set: { flagCount: { $add: ['$flagCount', 1] } } },
    { $set: { status: { $cond: [{ $and: [{ $eq: ['$status', 'live'] }, { $gte: ['$flagCount', threshold] }] }, 'held', '$status'] } } },
  ];
  const run = (doc) => new Aggregator(stages).run([doc])[0];
  assert.equal(run({ flagCount: 3, status: 'live' }).status, 'live');
  assert.equal(run({ flagCount: 4, status: 'live' }).status, 'held');
  assert.equal(run({ flagCount: 9, status: 'removed' }).status, 'removed');
});

test('vote pipeline updates ups, downs, score and hotScore together', () => {
  const createdAt = new Date('2026-10-12T00:00:00Z');
  const stages = [
    { $set: { ups: { $add: ['$ups', -1] }, downs: { $add: ['$downs', 1] }, score: { $add: ['$score', -2] } } },
    { $set: { hotScore: hotScoreExpr() } },
  ];
  const [row] = new Aggregator(stages).run([{ ups: 5, downs: 1, score: 4, createdAt }]);
  assert.deepEqual([row.ups, row.downs, row.score], [4, 2, 2]);
  assert.ok(Math.abs(row.hotScore - hotScore(2, createdAt)) < 1e-9);
});

test('milestones fire once when crossed', () => {
  assert.equal(crossedMilestone(9, 10), 10);
  assert.equal(crossedMilestone(10, 11), null);
  assert.equal(crossedMilestone(24, 25), 25);
});

test('only @thapar.edu emails are allowed', () => {
  assert.ok(isAllowedEmail('hsingh_be24@thapar.edu'));
  assert.ok(isAllowedEmail('  X@THAPAR.EDU '));
  assert.ok(!isAllowedEmail('x@gmail.com'));
  assert.ok(!isAllowedEmail('x@thapar.edu.evil.com'));
  assert.ok(!isAllowedEmail('x@evil.thapar.edu'));
  assert.ok(!isAllowedEmail('a@b@thapar.edu'));
});

test('email hash is stable, case-insensitive and does not contain the email', () => {
  const h = hashEmail('Someone@Thapar.edu');
  assert.equal(h, hashEmail('someone@thapar.edu'));
  assert.match(h, /^[a-f0-9]{64}$/);
  assert.ok(!h.includes('someone'));
});

test('generated handles pass handle validation', () => {
  for (let i = 0; i < 200; i++) assert.match(generateHandle(), HANDLE_REGEX);
});

test('cursor round-trips and rejects garbage', () => {
  const c = encodeCursor(1.2345678901234, '65f0c0ffee0000000000abcd');
  const d = decodeCursor(c);
  assert.equal(d.v, 1.2345678901234);
  assert.equal(String(d.id), '65f0c0ffee0000000000abcd');
  assert.equal(decodeCursor('not-a-cursor'), null);
  assert.equal(decodeCursor(Buffer.from('{"v":1,"id":{"$ne":null}}').toString('base64url')), null);
});

const viewer = { _id: 'u1' };
const author = { _id: 'u2', handle: 'SleepyOwl_42', avatarSeed: 'abc', karma: 60, role: 'user', isOG: true, emailHash: 'secret' };
const basePost = {
  _id: 'p1', space: 'confessions', author, type: 'text', title: 'T', body: 'B', imageUrls: [],
  status: 'live', commentCount: 0, score: 1, createdAt: new Date(),
};

test('ghost posts never expose the author', () => {
  const out = serializePost({ ...basePost, isGhost: true }, { viewer });
  assert.equal(out.author, null);
  assert.equal(out.isMine, false);
  assert.ok(!JSON.stringify(out).includes('SleepyOwl_42'));
  assert.ok(!JSON.stringify(out).includes('u2'));
});

test('named posts expose only public author fields', () => {
  const out = serializePost(basePost, { viewer });
  assert.deepEqual(Object.keys(out.author).sort(), ['avatarSeed', 'badges', 'handle', 'karma']);
  assert.ok(!JSON.stringify(out).includes('secret'));
  assert.deepEqual(out.author.badges, ['OG', 'Regular']);
});

test('ghost author still sees their own post as theirs', () => {
  assert.equal(serializePost({ ...basePost, isGhost: true }, { viewer: { _id: 'u2' } }).isMine, true);
});

test('removed posts hide their content', () => {
  const out = serializePost({ ...basePost, status: 'removed', removedRule: 1 }, { viewer });
  assert.equal(out.body, '');
  assert.equal(out.author, null);
  assert.equal(out.removedRule, 1);
});

test('OP tag never unmasks a ghost post author', () => {
  const ghostPost = { ...basePost, isGhost: true };
  const named = serializeComment({ _id: 'c1', author, path: '000001', depth: 0, body: 'hi', status: 'live', score: 1 }, { viewer, post: ghostPost });
  assert.equal(named.isOP, false);
  const ghostComment = serializeComment({ _id: 'c2', author, isGhost: true, path: '000002', depth: 0, body: 'hi', status: 'live', score: 1 }, { viewer, post: ghostPost });
  assert.equal(ghostComment.isOP, true);
  assert.equal(ghostComment.author, null);
});

test('badges', () => {
  assert.deepEqual(badgesFor({ role: 'mod', isOG: false, karma: 1200 }), ['Mod', 'Legend']);
  assert.deepEqual(badgesFor({ role: 'user', isOG: false, karma: 0 }), ['Fresher']);
});

import { istDay, addDays, nextStreak, currentStreak, bankIndexFor, weekStartDay, activityPoints } from '../src/lib/campus.js';

test('IST day boundaries', () => {
  assert.equal(istDay(new Date('2026-10-12T18:29:00Z')), '2026-10-12'); // 23:59 IST
  assert.equal(istDay(new Date('2026-10-12T18:31:00Z')), '2026-10-13'); // 00:01 IST next day
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
});

test('streaks: same day holds, next day grows, a gap resets', () => {
  assert.deepEqual(nextStreak({ count: 3, day: '2026-10-12' }, '2026-10-12'), { count: 3, day: '2026-10-12' });
  assert.deepEqual(nextStreak({ count: 3, day: '2026-10-12' }, '2026-10-13'), { count: 4, day: '2026-10-13' });
  assert.deepEqual(nextStreak({ count: 9, day: '2026-10-10' }, '2026-10-13'), { count: 1, day: '2026-10-13' });
  assert.deepEqual(nextStreak({}, '2026-10-13'), { count: 1, day: '2026-10-13' });
  assert.equal(currentStreak({ count: 5, day: '2026-10-12' }, '2026-10-13'), 5, 'still alive until tonight');
  assert.equal(currentStreak({ count: 5, day: '2026-10-11' }, '2026-10-13'), 0);
});

test('question of the day walks the whole bank before repeating', () => {
  const seen = new Set();
  for (let i = 0; i < 30; i++) seen.add(bankIndexFor(addDays('2026-10-01', i), 30));
  assert.equal(seen.size, 30);
  assert.equal(bankIndexFor('2026-10-13', 30), bankIndexFor('2026-10-13', 30));
});

test('leaderboard week starts on Monday and points ignore downvotes', () => {
  assert.equal(weekStartDay('2026-10-13'), '2026-10-12'); // Tue → Mon
  assert.equal(weekStartDay('2026-10-12'), '2026-10-12'); // Mon
  assert.equal(weekStartDay('2026-10-18'), '2026-10-12'); // Sun → previous Mon
  assert.equal(activityPoints({ postScore: 10, posts: 2, commentScore: 3, comments: 4 }), 21);
});

// ---------- Admin bulk schedule parser ----------
import { parseBulkLines } from '../src/lib/bulkSchedule.js';
import { isReservedHandle } from '../src/lib/identity.js';

const bulkCtx = { identities: ['me', 'ghost', 'campus-desk'], spaces: ['hostel-life', 'events'] };

test('bulk schedule: parses text posts and polls with IST times', () => {
  const { items, errors } = parseBulkLines(
    [
      '# comments and blank lines are ignored',
      '',
      '2026-10-15 22:00 | ghost | hostel-life | Mess paneer was actually good | No complaints today',
      '2026-10-16 9:30 | campus-desk | events | Going to the fest? | poll: Yes / No / Maybe',
    ].join('\n'),
    bulkCtx,
  );
  assert.deepEqual(errors, []);
  assert.equal(items.length, 2);
  assert.equal(items[0].publishAt.toISOString(), '2026-10-15T16:30:00.000Z');
  assert.equal(items[0].as, 'ghost');
  assert.deepEqual(items[0].input, { space: 'hostel-life', type: 'text', title: 'Mess paneer was actually good', body: 'No complaints today' });
  assert.equal(items[1].publishAt.toISOString(), '2026-10-16T04:00:00.000Z');
  assert.deepEqual(items[1].input.poll, { options: ['Yes', 'No', 'Maybe'], durationHours: 24 });
});

test('bulk schedule: a body may contain the separator', () => {
  const { items } = parseBulkLines('2026-10-15 22:00 | me | events | Title | a | b', bulkCtx);
  assert.equal(items[0].input.body, 'a | b');
});

test('bulk schedule: reports every bad line with its number', () => {
  const { items, errors } = parseBulkLines(
    ['15/10 10pm | me | events | Bad time', '2026-10-15 22:00 | someone | events | Bad identity', '2026-10-15 22:00 | me | nope | Bad flair', '2026-10-15 22:00 | me | events', '2026-10-15 22:00 | me | events | Poll | poll: only one'].join('\n'),
    bulkCtx,
  );
  assert.equal(items.length, 0);
  assert.deepEqual(errors.map((e) => e.line), [1, 2, 3, 4, 5]);
});

test('students cannot take handles that look official', () => {
  for (const h of ['Campus_Desk', 'placementdesk', 'Admin_01', 'CampusTalk_Official', 'TheModerator']) assert.ok(isReservedHandle(h), h);
  for (const h of ['NightOwl_99', 'MidnightMaggi_21', 'TIET_Coder']) assert.ok(!isReservedHandle(h), h);
});

// ---------- Petition report ----------
import { foldSmallGroups, pdfSafe, buildPetitionReport, MIN_GROUP } from '../src/lib/petitionReport.js';

test('petition report folds small groups so no small set of signers stands out', () => {
  const rows = foldSmallGroups([
    { label: 'Hostel J', count: 220 },
    { label: 'Hostel K', count: MIN_GROUP },
    { label: 'Hostel Z', count: MIN_GROUP - 1 },
    { label: null, count: 4 },
  ]);
  assert.deepEqual(rows, [
    { label: 'Hostel J', count: 220 },
    { label: 'Hostel K', count: MIN_GROUP },
    { label: 'Other / not stated', count: MIN_GROUP - 1 + 4 },
  ]);
});

test('petition report text is safe for built-in PDF fonts', () => {
  assert.equal(pdfSafe('₹500 — “fair” 🙏'), 'Rs. 500 - "fair"');
});

test('petition report renders a PDF', async () => {
  const doc = buildPetitionReport({
    petition: { title: 'Test petition', ask: 'Do the thing', body: '', verifyCode: 'ABCD1234' },
    appName: 'CampusTalk', total: 1000, firstAt: new Date(), lastAt: new Date(),
    byYear: [{ label: '1st year', count: 1000 }], byHostel: [], comments: ['ok'], verifyUrl: 'http://x/petitions/verify/ABCD1234',
  });
  const chunks = [];
  for await (const c of doc) chunks.push(c);
  const pdf = Buffer.concat(chunks);
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
});

// ---------- Daily notification slots ----------
import { slotTime, payloadFor } from '../src/lib/pushSlots.js';

test('notification slots are 1 pm and 9 pm IST', () => {
  assert.equal(slotTime('2026-10-15', '13').toISOString(), '2026-10-15T07:30:00.000Z');
  assert.equal(slotTime('2026-10-15', '21').toISOString(), '2026-10-15T15:30:00.000Z');
});

test('notification payload links to the post and prefers the custom headline', () => {
  const post = { _id: 'abc', title: 'Post title' };
  assert.deepEqual(payloadFor(post, 'Custom'), { title: 'CampusTalk', body: 'Custom', url: '/p/abc', tag: 'daily-abc' });
  assert.equal(payloadFor(post).body, 'Post title');
});

// ---------- Launch extras ----------
import { cleanRef } from '../src/lib/analytics.js';
import { needsImageReview } from '../src/lib/publish.js';

test('referral tags are cleaned to a short safe slug', () => {
  assert.equal(cleanRef('Reddit'), 'reddit');
  assert.equal(cleanRef('wa-petition'), 'wa-petition');
  assert.equal(cleanRef('<script>'), null);
  assert.equal(cleanRef(''), null);
  assert.equal(cleanRef('x'.repeat(41)), null);
});

test('new accounts’ first two photo posts wait for review; mods, admins and desks never do', () => {
  const img = { type: 'image' };
  assert.equal(needsImageReview({ role: 'user', imagesApproved: 0 }, img), true);
  assert.equal(needsImageReview({ role: 'user', imagesApproved: 1 }, img), true);
  assert.equal(needsImageReview({ role: 'user', imagesApproved: 2 }, img), false);
  assert.equal(needsImageReview({ role: 'mod', imagesApproved: 0 }, img), false);
  assert.equal(needsImageReview({ role: 'user', desk: 'campus-desk' }, img), false);
  assert.equal(needsImageReview({ role: 'user', imagesApproved: 0 }, { type: 'text' }), false);
});

// ---------- Thapar Pact ----------
import { compatibility, eligible, buildPairs, ageOn, cycleIdFor, revealAtFor, nextCycleId, previousCycleId } from '../src/lib/pact.js';

const sub = (user, gender, lookingFor, answers, extra = {}) => ({ user, gender, lookingFor, year: '3rd year', yearPref: 'any', answers, ...extra });
const same = (v) => Array(30).fill(v);

test('pact: identical answers score 100, opposite ends score 0', () => {
  assert.equal(compatibility({ answers: same(3) }, { answers: same(3) }).score, 100);
  assert.equal(compatibility({ answers: same(1) }, { answers: same(5) }).score, 0);
  const half = compatibility({ answers: same(1) }, { answers: same(3) });
  assert.equal(half.score, 50);
  assert.equal(half.cats.values, 50);
});

test('pact: both people must be looking for each other, and year preference is respected', () => {
  const a = sub('a', 'man', 'women', same(3));
  const b = sub('b', 'woman', 'men', same(3));
  const c = sub('c', 'woman', 'women', same(3));
  assert.equal(eligible(a, b), true);
  assert.equal(eligible(a, c), false);
  assert.equal(eligible(a, { ...b, year: '1st year', yearPref: 'near' }), false);
  assert.equal(eligible(a, { ...b, year: '2nd year', yearPref: 'near' }), true);
});

test('pact: skewed ratio — men stay capped, women absorb more, nobody matchable is left out', () => {
  const men = Array.from({ length: 8 }, (_, i) => sub(`m${i}`, 'man', 'women', same(1 + (i % 5))));
  const women = Array.from({ length: 3 }, (_, i) => sub(`w${i}`, 'woman', 'men', same(1 + (i % 5))));
  const pairs = buildPairs([...men, ...women]);
  const count = new Map();
  for (const p of pairs) for (const u of [p.a.user, p.b.user]) count.set(u, (count.get(u) || 0) + 1);
  const byUser = new Map([...men, ...women].map((s) => [s.user, s]));
  for (const s of [...men, ...women]) assert.ok((count.get(s.user) || 0) >= 1, `${s.user} matched`);
  for (const [u, c] of count) if (byUser.get(u).gender === 'man') assert.ok(c <= 4, `${u} (man) stays capped`);
  assert.ok(pairs.some((p) => p.score === 100), 'identical answers pair up');
});

test('pact: age, monthly cycles and the 1st-of-month 8 pm reveal', () => {
  assert.equal(ageOn('2008-10-16', '2026-10-15'), 17);
  assert.equal(ageOn('2008-10-15', '2026-10-15'), 18);
  assert.equal(cycleIdFor(new Date('2026-10-31T19:00:00Z')), '2026-11', 'IST is already 1 Nov');
  assert.equal(nextCycleId('2026-12'), '2027-01');
  assert.equal(previousCycleId('2027-01'), '2026-12');
  assert.equal(revealAtFor('2026-10').toISOString(), '2026-11-01T14:30:00.000Z');
});
