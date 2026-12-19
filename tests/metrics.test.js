import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify, validateRange, aggregate, reportWithFees, withFees } from '../public/lib/metrics.js';
import { normalize, fetchInsights } from '../server/meta.js';
import { token, authenticated, passwordMatches } from '../server/auth.js';

test('classifica acentos, separadores e nomes ambíguos sem perder gasto', () => {
  assert.equal(classify('CBO_TOEFL_2027'), 'toefl');
  assert.equal(classify('[TJSP] Escrevente - campanha 2'), 'escrevente');
  assert.equal(classify('TJSP OFICIAL DE JUSTIÇA'), 'oficial');
  assert.equal(classify('inss | aquisição'), 'inss');
  assert.equal(classify('CBO_PRF_ADMINISTRATIVO_2027'), 'prf');
  assert.equal(classify('prf - campanha principal'), 'prf');
  assert.equal(classify('TJP escrevente - teste'), 'escrevente');
  assert.equal(classify('PRF / INSS'), 'unmapped');
  assert.equal(classify('INSS / TOEFL'), 'unmapped');
  assert.equal(classify('Remarketing geral'), 'unmapped');
});
test('ROAS e CPA do total são ponderados; os dias sem entrega permanecem', () => {
  const rows = [
    { date: '2026-12-01', campaignId: '1', campaignName: 'TOEFL', product: 'toefl', spend: 100, revenue: 300, purchases: 10 },
    { date: '2026-12-02', campaignId: '2', campaignName: 'Sem nome', product: 'unmapped', spend: 10, revenue: 0, purchases: 0 }
  ];
  const report = aggregate(rows, 'revenue_minus_spend', '2026-12-01', '2026-12-03');
  assert.equal(report.total.roas, 300 / 110);
  assert.equal(report.total.cpa, 11);
  assert.equal(report.total.profit, 190);
  assert.equal(report.daily.length, 3);
  assert.equal(report.daily[2].spend, 0);
  assert.equal(report.products.find(row => row.id === 'unmapped').spend, 10);
});
test('datas inválidas, invertidas e consultas grandes são rejeitadas', () => {
  assert.throws(() => validateRange('2026-02-30', '2026-03-01'));
  assert.throws(() => validateRange('2026-12-19', '2026-12-18'));
  assert.throws(() => validateRange('2025-01-01', '2026-01-02'));
  assert.doesNotThrow(() => validateRange('2026-12-19', '2026-12-19'));
});
test('taxas usam 7,49% do faturamento e R$ 1,80 por compra, independentemente do ticket', () => {
  const low = withFees({ spend: 10, revenue: 20, purchases: 1, profit: 10 });
  assert.ok(Math.abs(low.fees - 3.298) < 1e-9);
  const high = withFees({ revenue: 40, purchases: 1, profit: 30 });
  assert.ok(Math.abs(high.fees - 4.796) < 1e-9);
  const total = withFees({ revenue: 1000, purchases: 10, profit: 700 });
  assert.ok(Math.abs(total.fees - 92.9) < 1e-9);
  assert.ok(Math.abs(total.netProfit - 607.1) < 1e-9);
  const noSales = withFees({ revenue: 0, purchases: 0, profit: -10 });
  assert.equal(noSales.fees, 0);
  assert.equal(noSales.netProfit, -10);
});
test('taxas por produto fecham com o total e com os dias', () => {
  const rows = [
    { date: '2026-12-01', campaignId: '1', campaignName: 'TOEFL', product: 'toefl', spend: 100, revenue: 300, purchases: 10 },
    { date: '2026-12-02', campaignId: '2', campaignName: 'INSS', product: 'inss', spend: 40, revenue: 100, purchases: 10 }
  ];
  const report = reportWithFees(rows, '2026-12-01', '2026-12-02');
  assert.ok(Math.abs(report.total.fees - 65.96) < 1e-9);
  assert.ok(Math.abs(report.total.netProfit - 194.04) < 1e-9);
  assert.ok(Math.abs(report.daily.reduce((sum, day) => sum + day.netProfit, 0) - report.total.netProfit) < 1e-9);
  assert.ok(Math.abs(report.products.reduce((sum, product) => sum + product.fees, 0) - report.total.fees) < 1e-9);
});
test('normalização não duplica sinônimos do evento de compra', () => {
  const normalized = normalize({ spend: '12.4', campaign_name: 'TOEFL', actions: [{ action_type: 'purchase', value: '3' }, { action_type: 'offsite_conversion.fb_pixel_purchase', value: '3' }],
    action_values: [{ action_type: 'purchase', value: '90' }, { action_type: 'offsite_conversion.fb_pixel_purchase', value: '90' }] }, 'offsite_conversion.fb_pixel_purchase');
  assert.equal(normalized.revenue, 90); assert.equal(normalized.purchases, 3);
});
test('sessão exige senha válida, assinatura válida e prazo vigente', () => {
  process.env.DASHBOARD_PASSWORD = 'test-password-with-length';
  process.env.SESSION_SECRET = 'test-only-secret-with-more-than-32-characters';
  const now = Date.now();
  const valid = token(now);
  const req = { headers: { cookie: `lacuna_session=${valid}` } };
  assert.equal(passwordMatches('incorrect'), false);
  assert.equal(passwordMatches(process.env.DASHBOARD_PASSWORD), true);
  assert.equal(authenticated(req, now), true);
  assert.equal(authenticated(req, now + 28801000), false);
  assert.equal(authenticated({ headers: { cookie: `lacuna_session=${valid}x` } }, now), false);
  assert.equal(authenticated({ headers: {} }), false);
});
test('consulta paginação completa e mantém credencial fora da URL', async () => {
  process.env.META_ACCESS_TOKEN = 'test-only-token';
  process.env.META_AD_ACCOUNT_ID = '123456789';
  let calls = 0;
  const response = data => ({ ok: true, json: async () => data });
  const fetcher = async (url, options) => {
    calls++;
    assert.equal(url.searchParams.has('access_token'), false);
    assert.equal(options.headers.Authorization, 'Bearer test-only-token');
    if (calls === 1) return response({ name: 'Teste', currency: 'BRL', timezone_name: 'America/Sao_Paulo' });
    if (calls === 2) return response({ data: [{ date_start: '2026-12-01', campaign_name: 'TOEFL', spend: '10' }], paging: { next: 'not-followed', cursors: { after: 'cursor-2' } } });
    assert.equal(url.searchParams.get('after'), 'cursor-2');
    return response({ data: [{ date_start: '2026-12-01', campaign_name: 'INSS', spend: '20' }] });
  };
  const result = await fetchInsights('2026-12-01', '2026-12-01', fetcher);
  assert.equal(calls, 3); assert.equal(result.rows.length, 2);
  assert.equal(result.rows.reduce((sum, row) => sum + row.spend, 0), 30);
  assert.equal(JSON.stringify(result).includes('test-only-token'), false);
});
