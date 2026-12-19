import { PRODUCTS, datesBetween } from './metrics.js';
export function demo(since, until) {
  const rows = [];
  // Valores fictícios para a prévia; não configuram os preços das ofertas reais.
  const prices = { toefl: 37.9, escrevente: 29.9, inss: 19.9, prf: 29.9 };
  datesBetween(since, until).forEach((date) => {
    const seed = Math.floor(Date.parse(date) / 86400000);
    PRODUCTS.filter(product => Object.hasOwn(prices, product.id)).forEach((product, i) => {
      for (let campaign = 0; campaign < 2; campaign++) {
        const wave = (Math.sin(seed * 1.7 + i * 3 + campaign * 4) + 1) / 2;
        const purchases = Math.round(3 + wave * (i === 0 ? 12 : 7));
        const spend = Math.round((42 + wave * 65 + i * 4) * 100) / 100;
        rows.push({ date, campaignId: `demo-${product.id}-${campaign}`, campaignName: `[DEMO] ${product.name} | ${campaign ? 'Teste de criativos' : 'Principal'}`,
          product: product.id, spend, purchases, revenue: Math.round(purchases * prices[product.id] * 100) / 100 });
      }
    });
  });
  return { rows, tiers: { toefl: 'high', escrevente: 'high', oficial: 'unknown', inss: 'low', prf: 'high' },
    mode: 'demo', account: { name: 'Conta de demonstração', currency: 'BRL', timezone: 'America/Sao_Paulo' },
    attribution: 'Simulação', updatedAt: new Date().toISOString() };
}
