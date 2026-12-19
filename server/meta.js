import { classify, validateRange } from '../public/lib/metrics.js';
const cache = new Map();
export function normalize(row, actionType) {
  const value = list => Number((list || []).find(item => item.action_type === actionType)?.value || 0);
  // Nunca somar purchase e offsite_conversion: podem representar a mesma compra.
  const spend = Number(row.spend || 0), revenue = value(row.action_values), purchases = value(row.actions);
  if (![spend, revenue, purchases].every(Number.isFinite)) throw new Error('A Meta retornou valores inválidos.');
  return { date: row.date_start, campaignId: row.campaign_id, campaignName: row.campaign_name,
    product: classify(row.campaign_name || ''), spend, revenue, purchases };
}
export async function fetchInsights(since, until, fetcher = fetch) {
  validateRange(since, until);
  const accountId = (process.env.META_AD_ACCOUNT_ID || '').replace(/^act_/, '');
  const accessToken = process.env.META_ACCESS_TOKEN;
  if (!/^\d+$/.test(accountId) || !accessToken) throw new Error('Configure META_AD_ACCOUNT_ID e META_ACCESS_TOKEN na Vercel.');
  const version = process.env.META_API_VERSION || 'v27.0';
  if (!/^v\d+\.\d+$/.test(version)) throw new Error('Versão da API inválida.');
  const actionType = process.env.META_PURCHASE_ACTION_TYPE || 'offsite_conversion.fb_pixel_purchase';
  const reportTime = process.env.META_ACTION_REPORT_TIME || 'impression';
  if (!['impression', 'conversion', 'mixed'].includes(reportTime)) throw new Error('Configuração de data das conversões inválida.');
  const key = JSON.stringify([accountId, since, until, actionType, reportTime, version]);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 60000) return hit.value;
  const deadline = AbortSignal.timeout(48000);
  async function get(path, params = {}) {
    const url = new URL(`https://graph.facebook.com/${version}/act_${accountId}${path}`);
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, typeof value === 'object' ? JSON.stringify(value) : String(value));
    let response;
    try { response = await fetcher(url, { headers: { Authorization: `Bearer ${accessToken}` }, signal: deadline }); }
    catch { throw new Error('A consulta à Meta demorou ou não pôde ser concluída. Tente um período menor.'); }
    let data;
    try { data = await response.json(); } catch { throw new Error('A Meta retornou uma resposta inválida.'); }
    if (!response.ok || data.error) {
      if (data.error?.code === 190) throw new Error('A autorização da Meta expirou ou foi revogada. Atualize META_ACCESS_TOKEN na Vercel.');
      if ([10, 200].includes(data.error?.code)) throw new Error('A autorização não tem acesso a esta conta. Verifique os ativos e a permissão ads_read.');
      throw new Error('Não foi possível consultar a Meta. Verifique o acesso ou tente um período menor.');
    }
    return data;
  }
  const account = await get('', { fields: 'name,currency,timezone_name' });
  const params = { fields: 'campaign_id,campaign_name,date_start,spend,actions,action_values', level: 'campaign',
    time_increment: 1, time_range: { since, until }, use_unified_attribution_setting: true,
    action_report_time: reportTime, limit: 500 };
  const rows = [], cursors = new Set();
  for (let page = 0; ; page++) {
    if (page >= 80) throw new Error('O período gerou dados demais. Reduza o intervalo para concluir a consulta.');
    const data = await get('/insights', params);
    rows.push(...(data.data || []).map(row => normalize(row, actionType)));
    if (!data.paging?.next) break;
    const cursor = data.paging?.cursors?.after;
    if (!cursor || cursors.has(cursor)) throw new Error('Não foi possível concluir todas as páginas do relatório. Tente novamente.');
    cursors.add(cursor);
    params.after = cursor;
  }
  const value = { rows, account: { name: account.name, currency: account.currency, timezone: account.timezone_name },
    updatedAt: new Date().toISOString(), actionType, reportTime, attribution: 'Configuração de atribuição dos conjuntos de anúncios' };
  for (const [key, item] of cache) if (Date.now() - item.at > 60000) cache.delete(key);
  if (cache.size > 40) cache.clear();
  cache.set(key, { at: Date.now(), value });
  return value;
}
