import { rows, candlePoints, moscowDate } from './data.mjs';
const BASE = 'https://iss.moex.com/iss/';
const cache = new Map(), pending = new Map();
let active = 0; const queue = [];
async function limited(action) {
  if (active >= 3) await new Promise(resolve => queue.push(resolve));
  active++;
  try { return await action(); } finally { active--; queue.shift()?.(); }
}
export async function request(path, params = {}, { ttl = 60000, fresh = false, timeout = 12000 } = {}) {
  const url = new URL(path, BASE);
  Object.entries({ 'iss.meta': 'off', ...params }).forEach(([key, value]) => url.searchParams.set(key, value));
  const key = url.href, hit = cache.get(key);
  if (!fresh && hit && Date.now() - hit.at < ttl) return hit.value;
  if (pending.has(key)) return pending.get(key);
  const promise = limited(async () => {
    for (let attempt = 0; attempt < 2; attempt++) {
      // AbortSignal.timeout is absent in some iOS browsers. A controller works
      // there too, and its timer is released after the response body is read.
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeout);
      try {
        const response = await fetch(url, { signal: controller.signal, cache: 'no-store', credentials: 'omit', headers: { Accept: 'application/json' } });
        if (!response.ok) {
          if (attempt === 0 && [429, 502, 503, 504].includes(response.status)) { await new Promise(resolve => setTimeout(resolve, 800)); continue; }
          throw new Error(`ISS вернул HTTP ${response.status}`);
        }
        const value = await response.json();
        if (!value || typeof value !== 'object') throw new Error('Неполный ответ ISS');
        cache.set(key, { at: Date.now(), value });
        if (cache.size > 180) cache.delete(cache.keys().next().value);
        return value;
      } catch (error) {
        if (controller.signal.aborted) error = new DOMException('Мосбиржа не ответила вовремя', 'TimeoutError');
        if (attempt === 0 && (error.name === 'TimeoutError' || error instanceof TypeError)) continue;
        throw error;
      } finally {
        clearTimeout(timer);
      }
    }
  });
  pending.set(key, promise);
  try { return await promise; } finally { pending.delete(key); }
}
const supported = new Set(['stock_shares', 'stock_bonds', 'stock_index', 'stock_etf', 'stock_ppif', 'stock_qnv', 'currency_selt', 'futures_forts']);
export const typeLabels = { stock_shares: 'Акция', stock_bonds: 'Облигация', stock_index: 'Индекс', stock_etf: 'Фонд', stock_ppif: 'Фонд', stock_qnv: 'Фонд', currency_selt: 'Валюта', futures_forts: 'Фьючерс' };
export async function searchInstruments(query) {
  const payload = await request('securities.json', { q: query, 'iss.only': 'securities', 'securities.columns': 'secid,shortname,name,isin,group,primary_boardid,is_traded' }, { ttl: 300000 });
  const term = query.toLowerCase();
  const score = item => item.secid.toLowerCase() === term ? 100 : item.shortname?.toLowerCase() === term ? 90 : item.shortname?.toLowerCase().startsWith(term) ? 70 : item.secid.toLowerCase().startsWith(term) ? 60 : item.shortname?.toLowerCase().includes(term) ? 30 : 0;
  return rows(payload.securities).filter(x => supported.has(x.group) && x.is_traded === 1).sort((a,b) => score(b) - score(a)).slice(0, 20);
}
export async function resolveInstrument(id) {
  if (!/^[A-Za-z0-9_.-]{1,40}$/.test(id)) throw new Error('Некорректный код инструмента');
  const payload = await request(`securities/${encodeURIComponent(id)}.json`, { 'iss.only': 'description,boards' }, { ttl: 86400000 });
  const description = Object.fromEntries(rows(payload.description).map(row => [row.name, row.value]));
  const boards = rows(payload.boards).filter(board => ['stock', 'currency', 'futures'].includes(board.engine) && ['shares', 'bonds', 'index', 'selt', 'forts'].includes(board.market) && board.is_traded === 1);
  boards.sort((a,b) => b.is_primary - a.is_primary);
  const board = boards[0];
  if (!board) throw new Error('Нет действующего режима торгов с поддерживаемой историей');
  const category = board.market === 'index' ? 'Индекс' : board.market === 'bonds' ? 'Облигация' : board.market === 'selt' ? 'Валюта' : board.market === 'forts' ? 'Фьючерс' : /etf|ppif|qnv/i.test(description.GROUP || description.TYPE || '') ? 'Фонд' : 'Акция / фонд';
  const currency = ({ RUB: '₽', SUR: '₽', RUR: '₽', USD: '$', EUR: '€', CNY: '¥' })[board.currencyid] || board.currencyid || '';
  const unit = board.market === 'bonds' ? '% ном.' : board.market === 'index' ? 'п.' : board.market === 'forts' ? 'ед.' : currency;
  const isin = typeof description.ISIN === 'string' && description.ISIN.trim() ? description.ISIN.trim() : null;
  const boardGroup = Number.isInteger(board.board_group_id) && board.board_group_id > 0 ? board.board_group_id : null;
  return { id, isin, name: description.SHORTNAME || description.NAME || id, engine: board.engine, market: board.market, board: board.boardid, boardGroup, decimals: Math.min(8, Math.max(0, board.decimals ?? 2)), category, unit };
}
export async function loadCandles(instrument, spec, fresh = false) {
  // Group candles preserve history when an instrument moves between boards
  // (for example, funds migrated from TQTF to TQBR on 2026-06-22).
  const scope = instrument.boardGroup ? `boardgroups/${instrument.boardGroup}` : `boards/${instrument.board}`;
  const path = `engines/${instrument.engine}/markets/${instrument.market}/${scope}/securities/${encodeURIComponent(instrument.id)}/candles.json`;
  const data = []; let start = 0;
  for (let page = 0; page < 40; page++) {
    const payload = await request(path, { from: spec.from, till: spec.till, interval: spec.interval, start, 'iss.only': 'candles' }, { fresh });
    const block = payload.candles;
    if (!Array.isArray(block?.data) || !Array.isArray(block?.columns)) throw new Error('ISS не вернул таблицу свечей');
    if (!block.data.length) return candlePoints({ columns: block.columns, data }, spec.interval);
    data.push(...block.data); start += block.data.length;
    if (block.data.length < 500) return candlePoints({ columns: block.columns, data }, spec.interval);
  }
  throw new Error('Слишком много точек. Выберите более короткий период.');
}
