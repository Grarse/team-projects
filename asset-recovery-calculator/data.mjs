// Pure transformations shared by the interface and its contract tests.
export function rows(block) {
  if (!Array.isArray(block?.columns) || !Array.isArray(block?.data)) return [];
  return block.data.map(row => Object.fromEntries(block.columns.map((column, index) => [column, row[index]])));
}
export function candlePoints(block, interval) {
  const daily = [24, 7, 31, 4].includes(interval);
  const unique = new Map();
  for (const row of rows(block)) {
    if (typeof row.close !== 'number' || !Number.isFinite(row.close) || typeof row.begin !== 'string') continue;
    const iso = daily ? row.begin.slice(0, 10) + 'T00:00:00Z' : row.begin.replace(' ', 'T') + '+03:00';
    const time = Date.parse(iso) / 1000;
    if (Number.isFinite(time)) unique.set(time, { time, value: row.close, high: row.high, low: row.low, begin: row.begin, end: row.end });
  }
  return [...unique.values()].sort((a, b) => a.time - b.time);
}
export function commonStart(datasets) {
  const nonempty = datasets.filter(data => data.length);
  if (!nonempty.length) return null;
  const rest = nonempty.slice(1).map(data => new Set(data.map(point => point.time)));
  return nonempty[0].find(point => rest.every(set => set.has(point.time)))?.time ?? null;
}
export function comparison(datasets, mode) {
  const baseTime = commonStart(datasets);
  if (mode === 'percent' && baseTime === null) return { baseTime, error: 'У инструментов нет общей даты в этом периоде. Выберите другой период или уберите инструмент.', data: datasets.map(() => []) };
  const result = datasets.map(points => {
    if (mode === 'price') return points.map(p => ({ time: p.time, value: p.value }));
    const base = points.find(p => p.time === baseTime)?.value;
    if (!Number.isFinite(base) || base === 0) return [];
    return points.filter(p => p.time >= baseTime).map(p => ({ time: p.time, value: (p.value / base - 1) * 100 }));
  });
  const invalid = mode === 'percent' && result.some((data, i) => datasets[i].length && !data.length);
  return { baseTime, data: result, error: invalid ? 'Процентное изменение недоступно: начальная цена одного из инструментов равна нулю.' : null };
}
export function alignSeries(datasets) {
  const times = [...new Set(datasets.flatMap(data => data.map(p => p.time)))].sort((a, b) => a - b);
  return datasets.map(data => { const lookup = new Map(data.map(p => [p.time, p.value])); return times.map(time => lookup.has(time) ? { time, value: lookup.get(time) } : { time }); });
}
export function moscowDate(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Moscow', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}
export function customRangeError(value, now = new Date()) {
  const validDate = text => typeof text === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(text) && Number.isFinite(Date.parse(text + 'T12:00:00Z')) && new Date(text + 'T12:00:00Z').toISOString().slice(0, 10) === text;
  if (!validDate(value?.from) || !validDate(value?.till)) return 'Укажите корректные даты начала и конца периода.';
  if (value.from > value.till) return 'Дата начала не может быть позже даты окончания.';
  if (value.till > moscowDate(now)) return 'Дата окончания не может быть позже сегодняшнего дня.';
  return null;
}
export function rangeSpec(range, now = new Date(), customRange = null) {
  const today = moscowDate(now);
  if (range === 'custom') {
    const error = customRangeError(customRange, now);
    if (error) throw new Error(error);
    const days = (Date.parse(customRange.till) - Date.parse(customRange.from)) / 86400000;
    return { from: customRange.from, till: customRange.till, interval: days === 0 ? 1 : days <= 7 ? 10 : days <= 31 ? 60 : 24 };
  }
  const end = new Date(today + 'T12:00:00Z'); const start = new Date(end);
  const interval = { '1d': 1, '1w': 10, '1m': 60, '3m': 24, '6m': 24, ytd: 24, '1y': 24, all: 31 }[range] ?? 24;
  if (range === 'all') start.setUTCFullYear(2000, 0, 1);
  else if (range === 'ytd') start.setUTCMonth(0, 1);
  else if (range === '1d' || range === '1w') start.setUTCDate(start.getUTCDate() - (range === '1w' ? 7 : 0));
  else {
    // Calendar months/years, clamped at month end (Mar 31 -> Feb 28/29).
    const day = start.getUTCDate(), months = { '1m': 1, '3m': 3, '6m': 6, '1y': 12 }[range] ?? 3;
    start.setUTCDate(1); start.setUTCMonth(start.getUTCMonth() - months);
    const lastDay = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0)).getUTCDate();
    start.setUTCDate(Math.min(day, lastDay));
  }
  return { from: start.toISOString().slice(0, 10), till: today, interval };
}
export const intervalNames = { 1: 'Минутные данные', 10: 'Интервал 10 минут', 60: 'Часовые данные', 24: 'Дневные данные', 31: 'Месячные данные' };
export function validSavedState(value) {
  if (!value || !Array.isArray(value.ids)) return null;
  const customRange = customRangeError(value.customRange) ? null : { from: value.customRange.from, till: value.customRange.till };
  const range = value.range === 'custom' && customRange ? 'custom' : ['1d','1w','1m','3m','6m','ytd','1y','all'].includes(value.range) ? value.range : '3m';
  return { ids: [...new Set(value.ids.filter(id => typeof id === 'string' && /^[A-Za-z0-9_.-]{1,40}$/.test(id)))].slice(0, 8), range, mode: value.mode === 'price' ? 'price' : 'percent', showIsin: value.showIsin === true, customRange };
}
