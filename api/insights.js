import { authenticated, json } from '../server/auth.js';
import { fetchInsights } from '../server/meta.js';
import { validateRange, PRODUCTS } from '../public/lib/metrics.js';
export default async function handler(req, res) {
  if (req.method !== 'GET') return json(res, 405, { error: 'Método não permitido.' });
  if (!authenticated(req)) return json(res, 401, { error: 'Entre com a senha do dashboard para consultar os dados reais.' });
  const url = new URL(req.url, 'http://localhost');
  const since = url.searchParams.get('since'), until = url.searchParams.get('until');
  try { validateRange(since, until); } catch (error) { return json(res, 400, { error: error.message }); }
  try {
    const tiers = JSON.parse(process.env.FEE_TIERS || '{}');
    if (!tiers || typeof tiers !== 'object' || Array.isArray(tiers) || Object.entries(tiers).some(([key, value]) =>
      !PRODUCTS.some(product => product.id === key) || !['low', 'high', 'unknown'].includes(value)))
      return json(res, 503, { error: 'Revise FEE_TIERS na configuração da Vercel.' });
    const data = await fetchInsights(since, until);
    if (data.account.currency !== 'BRL') return json(res, 422, { error: 'As taxas informadas são em reais. Esta conta usa outra moeda; configure a conversão antes de calcular o lucro após taxas.' });
    return json(res, 200, { ...data, tiers, mode: 'live' });
  } catch (error) {
    if (error instanceof SyntaxError) return json(res, 503, { error: 'FEE_TIERS precisa conter um objeto JSON válido.' });
    return json(res, 502, { error: error.message });
  }
}
