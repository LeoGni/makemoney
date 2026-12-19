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
test('taxas estimadas respeitam cada faixa e retornam intervalo quando mistas', () => {
  const low = withFees({ spend: 10, revenue: 20, purchases: 1, profit: 10 }, 'low');
  assert.ok(Math.abs(low.feeMin - 2.498) < 1e-9);
  assert.equal(low.feeMax, low.feeMin);
  const high = withFees({ revenue: 40, purchases: 1, profit: 30 }, 'high');
  assert.ok(Math.abs(high.feeMin - 4.996) < 1e-9);
  const mixed = withFees({ revenue: 60, purchases: 2, profit: 40 });
  assert.ok(Math.abs(mixed.feeMax - mixed.feeMin - 2) < 1e-9);
  assert.ok(Math.abs(mixed.netMax - mixed.netMin - 2) < 1e-9);
});
test('taxas por produto fecham com o total e com os dias', () => {
  const rows = [
    { date: '2026-12-01', campaignId: '1', campaignName: 'TOEFL', product: 'toefl', spend: 100, revenue: 300, purchases: 10 },
    { date: '2026-12-02', campaignId: '2', campaignName: 'INSS', product: 'inss', spend: 40, revenue: 100, purchases: 10 }
  ];
  const report = reportWithFees(rows, { toefl: 'high', inss: 'low' }, '2026-12-01', '2026-12-02');
  assert.ok(Math.abs(report.total.feeMin - 59.96) < 1e-9);
  assert.ok(Math.abs(report.total.netMin - 200.04) < 1e-9);
  assert.ok(Math.abs(report.daily.reduce((sum, day) => sum + day.netMin, 0) - report.total.netMin) < 1e-9);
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
