import { test } from 'node:test';
import assert from 'node:assert/strict';
import session from '../api/session.js';
import insights from '../api/insights.js';
function response() {
  return { headers: {}, code: 200, body: null,
    setHeader(key, value) { this.headers[key] = value; },
    status(code) { this.code = code; return this; },
    json(body) { this.body = body; return this; } };
}
test('dados reais não são retornados para visitante sem sessão', async () => {
  const res = response();
  await insights({ method: 'GET', headers: {}, url: '/api/insights?since=2026-12-01&until=2026-12-02' }, res);
  assert.equal(res.code, 401);
  assert.equal(res.body.rows, undefined);
  assert.equal(res.headers['Cache-Control'], 'private, no-store');
});
test('login rejeita origem externa e aceita senha configurada pela origem correta', async () => {
  process.env.DASHBOARD_PASSWORD = 'test-only-password';
  process.env.SESSION_SECRET = 'test-only-session-secret-longer-than-32';
  const bad = response();
  await session({ method: 'POST', headers: { host: 'dashboard.test', origin: 'https://other.test' }, body: { password: process.env.DASHBOARD_PASSWORD } }, bad);
  assert.equal(bad.code, 403);
  const good = response();
  await session({ method: 'POST', headers: { host: 'dashboard.test', origin: 'https://dashboard.test' }, body: { password: process.env.DASHBOARD_PASSWORD } }, good);
  assert.equal(good.code, 200);
  assert.equal(good.body.authenticated, true);
  assert.ok(good.headers['Set-Cookie'].includes('HttpOnly; SameSite=Strict'));
  const signedIn = response();
  await session({ method: 'GET', headers: { cookie: good.headers['Set-Cookie'] } }, signedIn);
  assert.equal(signedIn.body.authenticated, true);
});
