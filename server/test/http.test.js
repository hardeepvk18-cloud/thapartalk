// HTTP-layer checks that don't need a database: routing, auth guards, validation, CSRF guard.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';

const app = createApp();

test('health check', async () => {
  const res = await request(app).get('/api/health');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { ok: true });
});

test('unknown API route is a JSON 404', async () => {
  const res = await request(app).get('/api/nope');
  assert.equal(res.status, 404);
  assert.equal(res.body.error, 'Not found');
});

test('protected routes require login', async () => {
  for (const path of ['/api/canteens', '/api/notifications', '/api/posts/saved']) {
    const res = await request(app).get(path);
    assert.equal(res.status, 401, path);
  }
  const res = await request(app).post('/api/votes').send({ targetType: 'post', targetId: 'x', value: 1 });
  assert.equal(res.status, 401);
});

test('mod routes reject non-mods', async () => {
  const res = await request(app).get('/api/mod/queue');
  assert.equal(res.status, 403);
});

test('OTP request rejects non-college emails before touching the DB', async () => {
  const res = await request(app).post('/api/auth/request-otp').send({ email: 'someone@gmail.com' });
  assert.equal(res.status, 400);
  assert.match(res.body.error, /thapar\.edu/);
});

test('OTP verify validates code format', async () => {
  const res = await request(app).post('/api/auth/verify-otp').send({ email: 'a@thapar.edu', code: '12' });
  assert.equal(res.status, 400);
});

test('cross-site POSTs are rejected', async () => {
  const res = await request(app).post('/api/auth/logout').set('Origin', 'https://evil.example');
  assert.equal(res.status, 403);
});

test('same-site POSTs are allowed', async () => {
  const res = await request(app).post('/api/auth/logout').set('Origin', 'http://localhost:5173');
  assert.equal(res.status, 200);
});

test('a forged session cookie is ignored', async () => {
  const res = await request(app).get('/api/notifications').set('Cookie', 'tt_session=not.a.jwt');
  assert.equal(res.status, 401);
});

test('security headers are set', async () => {
  const res = await request(app).get('/api/health');
  assert.ok(res.headers['content-security-policy']);
  assert.equal(res.headers['x-powered-by'], undefined);
});

test('in development any localhost port passes the origin check; other sites do not', async () => {
  const { checkOrigin } = await import('../src/middleware/origin.js');
  const run = (origin) => {
    let status = 200;
    const req = { method: 'POST', get: (h) => (h === 'origin' ? origin : 'localhost:4000') };
    const res = { status: (s) => ((status = s), { json: () => {} }) };
    checkOrigin(req, res, () => {});
    return status;
  };
  assert.equal(run('http://localhost:5175'), 200);
  assert.equal(run('http://127.0.0.1:5173'), 200);
  assert.equal(run('https://evil.example'), 403);
  assert.equal(run('http://localhost.evil.example'), 403);
});
