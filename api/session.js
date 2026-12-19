import { authenticated, configured, cookie, json, passwordMatches, sameOrigin, token } from '../server/auth.js';
const attempts = new Map();
export default async function handler(req, res) {
  if (req.method === 'GET') return json(res, 200, { authenticated: authenticated(req), configured: configured() });
  if (!['POST', 'DELETE'].includes(req.method)) return json(res, 405, { error: 'Método não permitido.' });
  if (!sameOrigin(req)) return json(res, 403, { error: 'Origem inválida.' });
  if (req.method === 'DELETE') {
    res.setHeader('Set-Cookie', cookie('', true));
    return json(res, 200, { ok: true });
  }
  if (!configured()) return json(res, 503, { error: 'Configure DASHBOARD_PASSWORD e SESSION_SECRET na Vercel antes de acessar os dados reais.' });
  const ip = req.headers['x-real-ip'] || req.socket?.remoteAddress || 'unknown';
  const now = Date.now();
  for (const [key, entry] of attempts) if (entry.until <= now) attempts.delete(key);
  const entry = attempts.get(ip) || { count: 0, until: now + 900000 };
  if (entry.count >= 8) return json(res, 429, { error: 'Muitas tentativas. Aguarde 15 minutos.' });
  entry.count++;
  attempts.set(ip, entry);
  let body;
  try { body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body; } catch { return json(res, 400, { error: 'Dados inválidos.' }); }
  if (!passwordMatches(body?.password)) return json(res, 401, { error: 'Senha incorreta.' });
  attempts.delete(ip);
  res.setHeader('Set-Cookie', cookie(token()));
  return json(res, 200, { authenticated: true });
}
