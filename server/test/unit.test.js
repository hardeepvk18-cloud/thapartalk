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
