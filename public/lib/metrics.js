export const PRODUCTS = [
  { id: 'toefl', name: 'TOEFL', short: 'TO', color: '#6366f1' },
  { id: 'escrevente', name: 'TJSP Escrevente', short: 'ES', color: '#159a78' },
  { id: 'oficial', name: 'TJSP Oficial de Justiça', short: 'OJ', color: '#d08b26' },
  { id: 'inss', name: 'INSS', short: 'IN', color: '#3b82c4' },
  { id: 'prf', name: 'PRF Administrativo', short: 'PR', color: '#4a6094' },
  { id: 'unmapped', name: 'Sem classificação', short: '?', color: '#82909e' }
];
export function classify(name) {
  const text = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ');
  const matches = [
    ['toefl', /\btoefl\b/.test(text)],
    ['escrevente', /\bescrevente\b/.test(text)],
    ['oficial', /\boficial\b/.test(text)],
    ['inss', /\binss\b/.test(text)],
    ['prf', /\bprf\b/.test(text)]
  ].filter(([, matches]) => matches);
  return matches.length === 1 ? matches[0][0] : 'unmapped';
}
export function validateRange(since, until) {
  const valid = value => /^\d{4}-\d{2}-\d{2}$/.test(value || '') &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
  if (!valid(since) || !valid(until) || since > until) throw new Error('Escolha um intervalo de datas válido.');
  if ((Date.parse(until) - Date.parse(since)) / 86400000 >= 366) throw new Error('Selecione no máximo 366 dias por consulta.');
  return { since, until };
}
export function datesBetween(since, until) {
  validateRange(since, until);
  const days = [];
  for (let time = Date.parse(since); time <= Date.parse(until); time += 86400000) days.push(new Date(time).toISOString().slice(0, 10));
  return days;
}
export function derive({ spend = 0, revenue = 0, purchases = 0 }, formula) {
  return { spend, revenue, purchases,
    profit: formula === 'revenue_minus_spend' ? revenue - spend : formula === 'spend_minus_revenue' ? spend - revenue : null,
    roas: spend > 0 ? revenue / spend : null,
    cpa: purchases > 0 ? spend / purchases : null };
}
export function sum(rows, formula) {
  return derive(rows.reduce((total, row) => ({ spend: total.spend + row.spend,
    revenue: total.revenue + row.revenue, purchases: total.purchases + row.purchases }),
  { spend: 0, revenue: 0, purchases: 0 }), formula);
}
export function aggregate(rows, formula, since, until) {
  const group = key => [...new Set(rows.map(row => row[key]))].map(id => ({
    id, name: key === 'campaignId' ? rows.find(row => row[key] === id).campaignName : PRODUCTS.find(p => p.id === id)?.name,
    ...sum(rows.filter(row => row[key] === id), formula)
  }));
  return { total: sum(rows, formula), products: group('product'), campaigns: group('campaignId'),
    daily: datesBetween(since, until).map(date => ({ date, ...sum(rows.filter(row => row.date === date), formula) })) };
}
export const FEE_POLICY = Object.freeze({ rate: 0.0749, fixed: 1.8 });
export function withFees(totals) {
  const fees = totals.revenue * FEE_POLICY.rate + totals.purchases * FEE_POLICY.fixed;
  return { ...totals, fees, netProfit: totals.profit === null ? null : totals.profit - fees };
}
export function reportWithFees(rows, since, until) {
  const report = aggregate(rows, 'revenue_minus_spend', since, until);
  report.products = report.products.map(withFees);
  report.campaigns = report.campaigns.map(withFees);
  report.total = withFees(report.total);
  report.daily = report.daily.map(withFees);
  return report;
}
