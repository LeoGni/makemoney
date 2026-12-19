import { createHmac, timingSafeEqual } from 'node:crypto';
export function configured() {
  return (process.env.DASHBOARD_PASSWORD?.length || 0) >= 12 && (process.env.SESSION_SECRET?.length || 0) >= 32;
}
function equal(a, b) {
  const key = process.env.SESSION_SECRET || 'unconfigured';
  return timingSafeEqual(createHmac('sha256', key).update(a).digest(), createHmac('sha256', key).update(b).digest());
}
export function passwordMatches(password) {
  return configured() && typeof password === 'string' && equal(password, process.env.DASHBOARD_PASSWORD);
}
function sign(value) { return createHmac('sha256', process.env.SESSION_SECRET).update(value).digest('hex'); }
export function token(now = Date.now()) {
  const expires = String(Math.floor(now / 1000) + 28800);
  return `${expires}.${sign(expires)}`;
}
export function authenticated(req, now = Date.now()) {
  if (!configured()) return false;
  const value = (req.headers.cookie || '').split(';').map(s => s.trim()).find(s => s.startsWith('lacuna_session='))?.slice(15);
  if (!value) return false;
  const [expires, signature, extra] = value.split('.');
  return !extra && /^\d+$/.test(expires) && Number(expires) > now / 1000 &&
    typeof signature === 'string' && equal(signature, sign(expires));
}
export function cookie(value, clear = false) {
  return `lacuna_session=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${clear ? 0 : 28800}${process.env.VERCEL ? '; Secure' : ''}`;
}
export function json(res, status, payload) {
  res.setHeader('Cache-Control', 'private, no-store');
  return res.status(status).json(payload);
}
export function sameOrigin(req) {
  if (!req.headers.origin) return false;
  try { return new URL(req.headers.origin).host === req.headers.host; } catch { return false; }
}
