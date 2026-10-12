// Full API flows against a real MongoDB.
// Uses MONGO_URL_TEST if set, otherwise downloads a throwaway MongoDB via mongodb-memory-server.
// If neither is possible (e.g. offline), the suite is skipped rather than failed.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';

let mongo = null;
let uri = process.env.MONGO_URL_TEST;
let skip = false;
if (!uri) {
  try {
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    mongo = await MongoMemoryServer.create();
    uri = mongo.getUri();
  } catch (err) {
    skip = `no MongoDB available (${err.message.split('\n')[0]})`;
  }
}

const { createApp } = await import('../src/app.js');
const { connectDb, seedBaseData } = await import('../src/db.js');
const { resetRateLimits } = await import('../src/middleware/rateLimit.js');
const { User } = await import('../src/models/User.js');
const { config } = await import('../src/config.js');

const app = createApp();

before(async () => {
  if (skip) return;
  await connectDb(uri);
  await mongoose.connection.db.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));
  await seedBaseData();
});

after(async () => {
  if (skip) return;
  await mongoose.disconnect();
  await mongo?.stop();
});

let counter = 0;
/** Signs up a fresh user through the real OTP flow and returns a supertest agent holding their session. */
async function newMember({ onboard = true } = {}) {
  resetRateLimits();
  const agent = request.agent(app);
  const email = `student${++counter}_be24@thapar.edu`;
  const r1 = await agent.post('/api/auth/request-otp').send({ email });
  assert.equal(r1.status, 200, JSON.stringify(r1.body));
  const r2 = await agent.post('/api/auth/verify-otp').send({ email, code: r1.body.devCode });
  assert.equal(r2.status, 200, JSON.stringify(r2.body));
  if (onboard) {
    const r3 = await agent.patch('/api/users/me').send({ acceptRules: true });
    assert.equal(r3.status, 200, JSON.stringify(r3.body));
  }
  agent.handle = r2.body.user.handle;
  agent.email = email;
  return agent;
}

async function makePost(agent, overrides = {}) {
  const res = await agent.post('/api/posts').send({ space: 'hostel-life', type: 'text', title: 'Mess food today?', body: 'Thoughts?', ...overrides });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.post;
}

const opts = { skip };

test('signup: OTP login, one-time code, onboarding gate', opts, async () => {
  const agent = request.agent(app);
  const email = 'fresh_be24@thapar.edu';
  const { body } = await agent.post('/api/auth/request-otp').send({ email });
  assert.match(body.devCode, /^\d{6}$/);

  const wrong = await agent.post('/api/auth/verify-otp').send({ email, code: body.devCode === '000000' ? '111111' : '000000' });
  assert.equal(wrong.status, 400);

  const ok = await agent.post('/api/auth/verify-otp').send({ email, code: body.devCode });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.user.onboarded, false);
  assert.equal(ok.body.user.email, undefined);

  const reuse = await request(app).post('/api/auth/verify-otp').send({ email, code: body.devCode });
  assert.equal(reuse.status, 400, 'a code works only once');

  const blocked = await agent.post('/api/posts').send({ space: 'hostel-life', type: 'text', title: 'hello there' });
  assert.equal(blocked.status, 403, 'must accept rules before posting');

  const noRules = await agent.patch('/api/users/me').send({ hostel: 'Hostel J' });
  assert.equal(noRules.status, 400);

  const done = await agent.patch('/api/users/me').send({ acceptRules: true, hostel: 'Hostel J' });
  assert.equal(done.body.user.onboarded, true);
});

test('the raw email is never stored', opts, async () => {
  const agent = await newMember();
  const raw = await mongoose.connection.db.collection('users').findOne({ handleLower: agent.handle.toLowerCase() });
  assert.ok(!JSON.stringify(raw).includes(agent.email));
  assert.ok(!JSON.stringify(raw).includes(agent.email.split('@')[0]));
});

test('handles are unique, case-insensitively', opts, async () => {
  const a = await newMember();
  const b = await newMember();
  const res = await b.patch('/api/users/me').send({ handle: a.handle.toUpperCase() });
  assert.equal(res.status, 409);
});

test('create post, read feed, auto-upvote', opts, async () => {
  const agent = await newMember();
  const post = await makePost(agent, { title: 'Feed test post' });
  assert.equal(post.score, 1);
  assert.equal(post.myVote, 1);
  assert.equal(post.author.handle, agent.handle);

  const feed = await agent.get('/api/posts?sort=new');
  assert.ok(feed.body.posts.some((p) => p.id === post.id));
});

test('automod rejects personal info with highlighted matches', opts, async () => {
  const agent = await newMember();
  const res = await agent.post('/api/posts').send({ space: 'hostel-life', type: 'text', title: 'Call him', body: 'his number is 98765 43210' });
  assert.equal(res.status, 422);
  assert.equal(res.body.matches[0].type, 'phone');
  assert.equal(res.body.matches[0].field, 'body');

  const sell = await agent.post('/api/posts').send({ space: 'buy-sell', type: 'text', title: 'Cooler ₹2500', body: 'call 9876543210' });
  assert.equal(sell.status, 201, 'sellers may share their number in Buy/Sell');

  const ghostSell = await agent.post('/api/posts').send({ space: 'buy-sell', type: 'text', title: 'Cycle ₹1500', body: 'call 9876543210', isGhost: true });
  assert.equal(ghostSell.status, 422, 'but not anonymously');
});

test('mods can block names; automod then rejects them', opts, async () => {
  const mod = await newMember();
  await User.updateOne({ handleLower: mod.handle.toLowerCase() }, { role: 'mod' });
  assert.equal((await mod.post('/api/mod/terms').send({ term: 'Rahul Verma' })).status, 201);
  const user = await newMember();
  const res = await user.post('/api/posts').send({ space: 'hostel-life', type: 'text', title: 'Saw rahul verma at the canteen' });
  assert.equal(res.status, 422);
  assert.equal(res.body.matches[0].type, 'blocked_term');
});

test('ghost posts hide the author everywhere, rate-limited per day', opts, async () => {
  const agent = await newMember();
  const viewer = await newMember();
  const ghost = await makePost(agent, { space: 'confessions', title: 'A ghost confession', isGhost: true });
  assert.equal(ghost.author, null);
  assert.equal(ghost.isMine, true);

  const seen = (await viewer.get(`/api/posts/${ghost.id}`)).body.post;
  assert.equal(seen.author, null);
  assert.equal(seen.isMine, false);
  assert.ok(!JSON.stringify(seen).includes(agent.handle));

  const profile = await viewer.get(`/api/users/${agent.handle}`);
  assert.ok(!profile.body.posts.some((p) => p.id === ghost.id), 'ghost posts are not on the profile');

  for (let i = 1; i < config.ghostPostsPerDay; i++) await makePost(agent, { space: 'confessions', title: `ghost ${i}`, isGhost: true });
  const over = await agent.post('/api/posts').send({ space: 'confessions', type: 'text', title: 'one too many', isGhost: true });
  assert.equal(over.status, 429);
});

test('votes: toggle, switch, idempotent, karma', opts, async () => {
  const author = await newMember();
  const voter = await newMember();
  const post = await makePost(author);
  const vote = (value) => voter.post('/api/votes').send({ targetType: 'post', targetId: post.id, value });

  assert.equal((await vote(1)).body.score, 2);
  assert.equal((await vote(1)).body.score, 2, 'same vote twice counts once');
  assert.equal((await vote(-1)).body.score, 0, 'switching up→down moves by 2');
  assert.equal((await vote(0)).body.score, 1, 'clearing restores');

  await vote(1);
  const me = await author.get('/api/auth/me');
  assert.equal(me.body.user.karma, 1, 'author karma follows other people’s votes only');
});

test('votes: concurrent duplicate requests count once', opts, async () => {
  const author = await newMember();
  const voter = await newMember();
  const post = await makePost(author);
  await Promise.all(Array.from({ length: 10 }, () => voter.post('/api/votes').send({ targetType: 'post', targetId: post.id, value: 1 })));
  const fresh = await voter.get(`/api/posts/${post.id}`);
  assert.equal(fresh.body.post.score, 2);
  assert.equal(fresh.body.post.myVote, 1);
});

test('hot feed ranks a heavily upvoted post above a newer quiet one', opts, async () => {
  const author = await newMember();
  const popular = await makePost(author, { space: 'academics', title: 'Popular one' });
  for (let i = 0; i < 6; i++) {
    const v = await newMember();
    await v.post('/api/votes').send({ targetType: 'post', targetId: popular.id, value: 1 });
  }
  await makePost(author, { space: 'academics', title: 'Quiet newer one' });
  const feed = await author.get('/api/posts?space=academics&sort=hot');
  assert.equal(feed.body.posts[0].id, popular.id);
});

test('feed pagination with cursors has no duplicates', opts, async () => {
  const agent = await newMember();
  for (let i = 0; i < 7; i++) {
    resetRateLimits();
    await makePost(agent, { space: 'courses', title: `Course review ${i}` });
  }
  const seen = new Set();
  let cursor = null;
  for (let page = 0; page < 5; page++) {
    const res = await agent.get(`/api/posts?space=courses&sort=new&limit=3${cursor ? `&cursor=${cursor}` : ''}`);
    for (const p of res.body.posts) {
      assert.ok(!seen.has(p.id), 'duplicate across pages');
      seen.add(p.id);
    }
    cursor = res.body.nextCursor;
    if (!cursor) break;
  }
  assert.equal(seen.size, 7);
});

test('nested comments come back in thread order with OP and ghost handling', opts, async () => {
  const op = await newMember();
  const other = await newMember();
  const post = await makePost(op);
  const c1 = (await other.post(`/api/posts/${post.id}/comments`).send({ body: 'first' })).body.comment;
  const c2 = (await other.post(`/api/posts/${post.id}/comments`).send({ body: 'second' })).body.comment;
  const r1 = (await op.post(`/api/posts/${post.id}/comments`).send({ body: 'reply to first', parentId: c1.id })).body.comment;
  const r2 = (await other.post(`/api/posts/${post.id}/comments`).send({ body: 'ghost reply', parentId: r1.id, isGhost: true })).body.comment;

  assert.equal(r1.depth, 1);
  assert.equal(r2.depth, 2);
  assert.equal(r1.isOP, true);
  assert.equal(r2.author, null);

  const list = (await other.get(`/api/posts/${post.id}/comments`)).body.comments.map((c) => c.id);
  assert.deepEqual(list, [c1.id, r1.id, r2.id, c2.id]);

  const notes = (await other.get('/api/notifications')).body.notifications;
  assert.ok(notes.some((n) => n.type === 'reply' && n.text.startsWith(op.handle)), 'reply notification sent');

  const p = (await op.get(`/api/posts/${post.id}`)).body.post;
  assert.equal(p.commentCount, 4);
});

test('deleting a comment keeps its replies', opts, async () => {
  const a = await newMember();
  const post = await makePost(a);
  const parent = (await a.post(`/api/posts/${post.id}/comments`).send({ body: 'parent' })).body.comment;
  await a.post(`/api/posts/${post.id}/comments`).send({ body: 'child', parentId: parent.id });
  assert.equal((await a.delete(`/api/comments/${parent.id}`)).status, 200);
  const list = (await a.get(`/api/posts/${post.id}/comments`)).body.comments;
  assert.equal(list[0].status, 'deleted');
  assert.equal(list[0].body, null);
  assert.equal(list[1].body, 'child');
});

test('polls: one vote per user, counts update', opts, async () => {
  const author = await newMember();
  const voter = await newMember();
  const post = await makePost(author, { type: 'poll', title: 'Best hostel?', poll: { options: ['A', 'B', 'J'], durationHours: 24 } });
  const r1 = await voter.post(`/api/posts/${post.id}/poll-vote`).send({ option: 2 });
  assert.equal(r1.status, 200);
  assert.equal(r1.body.post.poll.options[2].votes, 1);
  assert.equal(r1.body.post.poll.myVote, 2);
  const r2 = await voter.post(`/api/posts/${post.id}/poll-vote`).send({ option: 0 });
  assert.equal(r2.status, 409);
});

test('flags: auto-hold at threshold, logged publicly, mod removes with a rule', opts, async () => {
  const author = await newMember();
  const post = await makePost(author, { title: 'Spicy take' });

  const flaggers = [];
  for (let i = 0; i < config.flagThreshold; i++) flaggers.push(await newMember());
  for (const [i, f] of flaggers.entries()) {
    const res = await f.post('/api/flags').send({ targetType: 'post', targetId: post.id, reason: 'harassment' });
    assert.equal(res.status, 200);
    assert.equal(res.body.held, i === config.flagThreshold - 1);
  }
  assert.equal((await flaggers[0].post('/api/flags').send({ targetType: 'post', targetId: post.id, reason: 'spam' })).status, 404, 'held posts are out of circulation');

  const outsider = await newMember();
  assert.equal((await outsider.get(`/api/posts/${post.id}`)).status, 404, 'held posts are hidden from others');
  assert.equal((await author.get(`/api/posts/${post.id}`)).body.post.status, 'held', 'but visible to the author');

  const feed = await outsider.get('/api/posts?sort=new&limit=50');
  assert.ok(!feed.body.posts.some((p) => p.id === post.id));

  const mod = await newMember();
  await User.updateOne({ handleLower: mod.handle.toLowerCase() }, { role: 'mod' });
  const queue = await mod.get('/api/mod/queue');
  const item = queue.body.items.find((i) => i.id === post.id);
  assert.equal(item.flags.reasons.harassment, config.flagThreshold);
  assert.equal(item.author, author.handle);

  const noRule = await mod.post('/api/mod/action').send({ targetType: 'post', targetId: post.id, action: 'remove' });
  assert.equal(noRule.status, 400, 'removals must cite a rule');

  const removed = await mod.post('/api/mod/action').send({ targetType: 'post', targetId: post.id, action: 'remove', rule: 2, banDays: 1 });
  assert.equal(removed.status, 200);

  const log = (await request(app).get('/api/modlog')).body.entries;
  assert.equal(log[0].action, 'remove');
  assert.equal(log[0].rule, 2);
  assert.equal(log[0].banned, true);
  assert.ok(log.some((e) => e.action === 'auto_hold' && e.postId === post.id));

  const banned = await author.post('/api/posts').send({ space: 'hostel-life', type: 'text', title: 'am I banned' });
  assert.equal(banned.status, 403);

  const view = (await outsider.get(`/api/posts/${post.id}`)).body.post;
  assert.equal(view.status, 'removed');
  assert.equal(view.body, '');
});

test('mods never see who wrote a ghost post', opts, async () => {
  const author = await newMember();
  const ghost = await makePost(author, { space: 'confessions', title: 'Ghost to be flagged', isGhost: true });
  const f = await newMember();
  await f.post('/api/flags').send({ targetType: 'post', targetId: ghost.id, reason: 'other' });
  const mod = await newMember();
  await User.updateOne({ handleLower: mod.handle.toLowerCase() }, { role: 'mod' });
  const item = (await mod.get('/api/mod/queue')).body.items.find((i) => i.id === ghost.id);
  assert.equal(item.author, null);
  assert.ok(!JSON.stringify(item).includes(author.handle));
});

test('canteen reports: status, confirmations, flip resets, per-user cooldown', opts, async () => {
  const a = await newMember();
  const b = await newMember();
  const c = await newMember();
  const before = (await a.get('/api/canteens')).body.canteens.find((x) => x.slug === 'hostel-j');
  assert.equal(before.status, 'unknown');

  assert.equal((await a.post('/api/canteens/hostel-j/report').send({ status: 'open' })).body.canteen.confirmations, 1);
  assert.equal((await b.post('/api/canteens/hostel-j/report').send({ status: 'open' })).body.canteen.confirmations, 2);
  const flipped = (await c.post('/api/canteens/hostel-j/report').send({ status: 'closed' })).body.canteen;
  assert.deepEqual([flipped.status, flipped.confirmations], ['closed', 1]);
  assert.equal((await a.post('/api/canteens/hostel-j/report').send({ status: 'closed' })).status, 429);
});
