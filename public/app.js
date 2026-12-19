import { PRODUCTS, reportWithFees, validateRange } from './lib/metrics.js';
import { demo } from './lib/demo.js';
const $ = selector => document.querySelector(selector);
const state = { mode: 'demo', product: 'all', tab: 'offers', data: null, since: '', until: '', busy: false, timer: null };
const escape = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const num = value => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(value);
function money(value) { return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: state.data?.account.currency || 'BRL' }).format(value); }
function range(low, high) { return Math.abs(high - low) < .005 ? money(low) : `${money(low)} a ${money(high)}`; }
const dateLabel = date => new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short' }).format(new Date(`${date}T12:00:00Z`));
function today() { return new Intl.DateTimeFormat('en-CA', { timeZone: state.data?.account.timezone || 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); }
const shift = (date, days) => new Date(Date.parse(date) + days * 86400000).toISOString().slice(0, 10);
function preset(value) {
  const end = today();
  if (value === 'custom') return;
  $('#until').value = value === 'yesterday' ? shift(end, -1) : end;
  $('#since').value = value === 'month' ? `${end.slice(0, 7)}-01` : value === 'yesterday' ? shift(end, -1) : value === 'today' ? end : shift(end, 1 - Number(value));
}
function error(message = '') { $('#error-banner').hidden = !message; $('#error-banner').textContent = message; }
function selectProduct(product, campaigns = false) {
  state.product = product;
  $('#product-select').value = product;
  if (campaigns) state.tab = 'campaigns';
  render();
}
function render() {
  if (!state.data) return;
  const rows = state.data.rows.filter(row => state.product === 'all' || row.product === state.product);
  const report = reportWithFees(rows, state.data.tiers, state.since, state.until);
  const totals = report.total;
  const isDemo = state.mode === 'demo';
  $('#demo-banner').hidden = !isDemo;
  $('#mode-badge').textContent = isDemo ? 'Demonstração' : 'Dados da Meta';
  $('#mode-badge').classList.toggle('live', !isDemo);
  $('#access-button').textContent = isDemo ? 'Acessar dados reais' : 'Sair';
  $('#page-title').textContent = state.product === 'all' ? 'Visão geral' : PRODUCTS.find(p => p.id === state.product).name;
  $('#period-label').textContent = `${dateLabel(state.since)} — ${dateLabel(state.until)} · ${state.product === 'all' ? 'Todas as ofertas' : PRODUCTS.find(p => p.id === state.product).name}`;
  $('#sync-label').textContent = isDemo ? 'Dados fictícios · prévia' : `Última consulta: ${new Date(state.data.updatedAt).toLocaleTimeString('pt-BR', { timeZone: state.data.account.timezone, hour: '2-digit', minute: '2-digit' })}`;
  const uncertain = totals.feeMax - totals.feeMin >= .005;
  const cards = [
    { label: 'Lucro após taxas · estimado', symbol: '$', value: range(totals.netMin, totals.netMax), sub: uncertain ? 'Intervalo: faixa de preço pendente' : 'Compras − investimento − taxas', primary: true, range: uncertain },
    { label: 'Investimento', symbol: '◷', value: money(totals.spend), sub: 'Total gasto em anúncios' },
    { label: 'Valor de compras', symbol: '▧', value: money(totals.revenue), sub: `<strong>${num(totals.purchases)} compras</strong> atribuídas pela Meta` },
    { label: 'ROAS', symbol: '↗', value: totals.roas === null ? '—' : `${num(totals.roas)}x`, sub: `CPA: <strong>${totals.cpa === null ? '—' : money(totals.cpa)}</strong>` }
  ];
  $('#cards').innerHTML = cards.map(card => `<article class="card ${card.primary ? 'primary-card' : ''}"><div class="card-label">${card.label}<span class="card-symbol" aria-hidden="true">${card.symbol}</span></div><div class="card-value ${card.range ? 'range' : ''} ${card.primary && totals.netMax < 0 ? 'negative' : ''}">${card.value}</div><div class="card-sub">${card.sub}</div></article>`).join('');
  $('#product-nav').innerHTML = PRODUCTS.filter(p => p.id !== 'unmapped' || state.data.rows.some(row => row.product === 'unmapped')).map(p => `<button class="product-nav-item ${state.product === p.id ? 'active' : ''}" data-product="${p.id}"><i class="product-dot ${p.id}"></i>${p.name}</button>`).join('');
  $('#overview-nav').classList.toggle('active', state.tab === 'offers' && state.product === 'all');
  $('#campaign-nav').classList.toggle('active', state.tab === 'campaigns');
  $('#offers-tab').classList.toggle('selected', state.tab === 'offers');
  $('#campaigns-tab').classList.toggle('selected', state.tab === 'campaigns');
  $('#table-title').textContent = state.tab === 'offers' ? 'Desempenho por oferta' : 'Desempenho por campanha';
  $('#table-description').textContent = state.tab === 'offers' ? 'Cada produto, com seus próprios números.' : 'Compare os resultados das campanhas no período.';
  $('#name-column').textContent = state.tab === 'offers' ? 'Produto' : 'Campanha';
  let tableRows = state.tab === 'offers' ? PRODUCTS.filter(p => state.product === 'all' || p.id === state.product).filter(p => p.id !== 'unmapped' || report.products.some(row => row.id === p.id)).map(p => report.products.find(row => row.id === p.id) || { ...p, spend: 0, purchases: 0, revenue: 0, roas: null, cpa: null, feeMin: 0, feeMax: 0, netMin: 0, netMax: 0 }) : report.campaigns.sort((a, b) => b.netMin - a.netMin);
  function cells(row) { return `<td>${money(row.spend)}</td><td>${num(row.purchases)}</td><td>${money(row.revenue)}</td><td><span class="roas-pill">${row.roas === null ? '—' : `${num(row.roas)}x`}</span></td><td>${row.cpa === null ? '—' : money(row.cpa)}</td><td>${range(row.feeMin, row.feeMax)}</td><td class="${row.netMax < 0 ? 'negative' : row.netMin >= 0 ? 'positive' : ''}"><strong>${range(row.netMin, row.netMax)}</strong></td>`; }
  $('#table-body').innerHTML = tableRows.length ? tableRows.map(row => {
    const product = PRODUCTS.find(p => p.id === row.id);
    const title = state.tab === 'offers' ? `<div class="product-cell"><span class="product-avatar ${product.id}">${product.short}</span><span>${product.name}<small>${new Set(rows.filter(item => item.product === product.id).map(item => item.campaignId)).size} campanhas com dados</small></span></div>` : escape(row.name);
    return `<tr ${state.tab === 'offers' ? `data-product="${row.id}" tabindex="0"` : ''}><td>${title}</td>${cells(row)}</tr>`;
  }).join('') : '<tr><td colspan="8" class="empty">Nenhuma campanha com dados neste período.</td></tr>';
  $('#table-foot').innerHTML = `<tr><td>Total do filtro</td>${cells(totals)}</tr>`;
  $('#count-label').textContent = `${tableRows.length} ${state.tab === 'offers' ? (tableRows.length === 1 ? 'oferta' : 'ofertas') : (tableRows.length === 1 ? 'campanha' : 'campanhas')} · ${isDemo ? 'dados fictícios' : 'dados da Meta'}`;
  $('#account-note').textContent = `${state.data.account.name} · ${state.data.account.currency} · Fuso: ${state.data.account.timezone}${isDemo ? '' : ` · ${state.data.attribution} · Evento: ${state.data.actionType} · Data de conversão: ${state.data.reportTime}`}`;
  $('#fees-note').textContent = `Lucro antes das taxas: ${money(totals.profit)}. Taxas estimadas: ${range(totals.feeMin, totals.feeMax)}. ${uncertain ? 'Há faixas de preço mistas ou não definidas; o intervalo considera R$ 1 a R$ 2 por compra. ' : ''}Estimativa sobre compras atribuídas pela Meta; não inclui outros custos, reembolsos ou arredondamento individual do checkout.`;
  drawChart(report.daily, uncertain);
}
function drawChart(days, uncertain) {
  const width = 1000, height = 245, left = 70, right = 24, top = 23, bottom = 40;
  const points = days.flatMap(day => [day.spend, day.netMin, day.netMax]);
  const min = Math.min(0, ...points), max = Math.max(1, ...points);
  const span = max - min || 1;
  const lower = min < 0 ? min - span * .08 : 0, upper = max + span * .15;
  const x = i => days.length === 1 ? (width + left - right) / 2 : left + i / (days.length - 1) * (width - left - right);
  const y = value => top + (upper - value) / (upper - lower) * (height - top - bottom);
  const coords = field => days.map((day, i) => `${x(i)},${y(day[field])}`).join(' ');
  let svg = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Investimento e lucro estimado por dia"><title>Evolução diária do período selecionado</title>`;
  for (let i = 0; i <= 4; i++) {
    const value = lower + (upper - lower) * i / 4;
    svg += `<line class="grid" x1="${left}" x2="${width - right}" y1="${y(value)}" y2="${y(value)}"/><text x="${left - 12}" y="${y(value) + 4}" text-anchor="end">${num(Math.round(value))}</text>`;
  }
  if (days.length > 1) {
    if (uncertain) svg += `<polygon class="profit-range" points="${coords('netMax')} ${days.map((day, i) => `${x(i)},${y(day.netMin)}`).reverse().join(' ')}"/>`;
    else svg += `<polygon class="profit-area" points="${x(0)},${y(0)} ${coords('netMin')} ${x(days.length - 1)},${y(0)}"/>`;
  }
  svg += `<polyline class="spend-line" points="${coords('spend')}"/><polyline class="profit-line" points="${coords('netMin')}"/>`;
  const step = Math.max(1, Math.ceil(days.length / 7));
  days.forEach((day, i) => {
    if (i % step === 0 || i === days.length - 1) svg += `<text x="${x(i)}" y="${height - 11}" text-anchor="middle">${dateLabel(day.date)}</text>`;
    svg += `<circle cx="${x(i)}" cy="${y(day.netMin)}" r="${days.length > 45 ? 1.8 : 3.2}"><title>${dateLabel(day.date)}: lucro ${range(day.netMin, day.netMax)}; gasto ${money(day.spend)}</title></circle>`;
  });
  $('#chart').innerHTML = svg + '</svg>';
  $('#chart-caption').textContent = `${state.data.account.currency} · ${uncertain ? 'A linha verde mostra o limite inferior do lucro; a faixa mostra o intervalo estimado.' : 'Passe o cursor sobre os pontos para ver os valores do dia.'}`;
}
async function request(url, options) {
  const response = await fetch(url, options);
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error || 'Não foi possível carregar os dados.'), { status: response.status });
  return data;
}
async function load() {
  if (state.busy) return;
  const since = $('#since').value, until = $('#until').value;
  try { validateRange(since, until); } catch (e) { error(e.message); return; }
  state.busy = true; error();
  $('#refresh-button').disabled = true; $('#filters button').disabled = true;
  $('#sync-label').textContent = 'Consultando dados…';
  try {
    const data = state.mode === 'demo' ? demo(since, until) : await request(`/api/insights?since=${encodeURIComponent(since)}&until=${encodeURIComponent(until)}`);
    state.data = data; state.since = since; state.until = until;
    render();
  } catch (e) {
    error(e.message); $('#sync-label').textContent = 'Falha na atualização · os números exibidos são da última consulta bem-sucedida';
    if (e.status === 401) $('#access-dialog').showModal();
  } finally { state.busy = false; $('#refresh-button').disabled = false; $('#filters button').disabled = false; }
}
for (const product of PRODUCTS) $('#product-select').add(new Option(product.name, product.id));
$('#preset').addEventListener('change', event => preset(event.target.value));
for (const field of ['#since', '#until']) $(field).addEventListener('change', () => { $('#preset').value = 'custom'; });
$('#filters').addEventListener('submit', event => { event.preventDefault(); state.product = $('#product-select').value; load(); });
$('#refresh-button').addEventListener('click', load);
$('#product-select').addEventListener('change', event => selectProduct(event.target.value));
$('#product-nav').addEventListener('click', event => { const button = event.target.closest('[data-product]'); if (button) selectProduct(button.dataset.product); });
function drilldown(event) { const row = event.target.closest('tr[data-product]'); if (row) { selectProduct(row.dataset.product, true); $('#results-panel').scrollIntoView({ behavior: 'smooth', block: 'start' }); } }
$('#table-body').addEventListener('click', drilldown);
$('#table-body').addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); drilldown(event); } });
$('#overview-nav').addEventListener('click', () => { state.tab = 'offers'; selectProduct('all'); });
$('#campaign-nav').addEventListener('click', () => { state.tab = 'campaigns'; render(); $('#results-panel').scrollIntoView({ behavior: 'smooth' }); });
$('#offers-tab').addEventListener('click', () => { state.tab = 'offers'; render(); });
$('#campaigns-tab').addEventListener('click', () => { state.tab = 'campaigns'; render(); });
$('#rules-button').addEventListener('click', () => $('#rules-dialog').showModal());
document.querySelectorAll('.dialog-close').forEach(button => button.addEventListener('click', () => button.closest('dialog').close()));
$('#access-button').addEventListener('click', async () => {
  if (state.mode === 'demo') { $('#access-dialog').showModal(); return; }
  try { await request('/api/session', { method: 'DELETE' }); state.mode = 'demo'; await load(); }
  catch (e) { error(e.message); }
});
$('#login-form').addEventListener('submit', async event => {
  event.preventDefault(); const button = $('#login-form button[type="submit"]'); button.disabled = true; $('#login-error').textContent = '';
  try {
    await request('/api/session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: $('#password').value }) });
    $('#password').value = ''; $('#access-dialog').close(); state.mode = 'live';
    // Elimina a demonstração antes da primeira consulta real para não confundir origens.
    state.data = { rows: [], tiers: {}, mode: 'live', account: { name: 'Consulta pendente', currency: 'BRL', timezone: 'America/Sao_Paulo' }, updatedAt: new Date().toISOString(), attribution: '', actionType: '', reportTime: '' };
    render(); await load();
  } catch (e) { $('#login-error').textContent = e.message; }
  finally { button.disabled = false; }
});
preset('7');
await load();
try {
  const session = document.documentElement.dataset.preview ? { authenticated: false } : await request('/api/session');
  if (session.authenticated) { state.mode = 'live'; state.data.rows = []; render(); await load(); }
} catch { /* A demonstração também funciona em hospedagem estática. */ }
state.timer = setInterval(() => { if (state.mode === 'live' && !document.hidden && !$('dialog[open]')) load(); }, 300000);
if (document.documentElement.dataset.preview) {
  $('#access-button').textContent = 'Prévia · sem conexão';
  $('#access-button').disabled = true;
}
