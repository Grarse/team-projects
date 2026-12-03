import {FUNDS, FUND_IDS} from './catalog.mjs';
import {resolveInstrument, loadCandles} from './moex.mjs';
import {validDate} from './finance.mjs';
import {MARKET_SNAPSHOT} from './market-snapshot.mjs';

export function validPoints(points) {
  if(!Array.isArray(points)||!points.length)return false;
  return points.every((point,index)=>Number.isInteger(point.time)&&point.time%86400===0&&Number.isFinite(point.value)&&point.value>0&&(!index||point.time>points[index-1].time));
}
function validRequest(spec,ids) {
  return spec?.interval===24&&validDate(spec.from)&&validDate(spec.till)&&spec.from<=spec.till&&Array.isArray(ids)&&ids.length>0&&new Set(ids).size===ids.length&&ids.every(id=>FUND_IDS.includes(id));
}
export function snapshotHistory(spec,ids=FUND_IDS,snapshot=MARKET_SNAPSHOT) {
  if(!validRequest(spec,ids)||snapshot?.version!==2||!Number.isFinite(Date.parse(snapshot.generatedAt)))return null;
  const from=Date.parse(spec.from+'T00:00:00Z')/1000;
  const till=Math.min(Date.parse(spec.till+'T00:00:00Z'),Date.parse(snapshot.generatedAt))/1000;
  const funds=[];
  for(const id of ids) {
    const fund=snapshot.funds?.find(item=>item.meta?.id===id);
    if(!fund||fund.meta.isin!==FUNDS.find(item=>item.id===id).isin||!validPoints(fund.points))return null;
    const points=fund.points.filter(point=>point.time>=from&&point.time<=till);
    if(!points.length)return null;
    funds.push({meta:fund.meta,points});
  }
  return {funds,source:'snapshot',generatedAt:snapshot.generatedAt};
}
export async function liveHistory(spec,ids=FUND_IDS,{fresh=false,resolve=resolveInstrument,load=loadCandles}={}) {
  if(!validRequest(spec,ids))throw new Error('Некорректный диапазон или список инструментов');
  const from=Date.parse(spec.from+'T00:00:00Z')/1000,till=Date.parse(spec.till+'T00:00:00Z')/1000;
  const results=await Promise.allSettled(ids.map(async id=>{
    const meta=await resolve(id);
    if(meta.id!==id||meta.isin!==FUNDS.find(item=>item.id===id).isin)throw new Error('ISIN не совпадает с выбранным инструментом');
    const points=(await load(meta,spec,fresh)).map(({time,value})=>({time,value}));
    if(!validPoints(points)||points.some(point=>point.time<from||point.time>till))throw new Error('Нет корректных дневных котировок в выбранном диапазоне');
    return {meta,points};
  }));
  const errors=results.flatMap((result,index)=>result.status==='rejected'?[`${ids[index]}: ${result.reason instanceof TypeError||['TimeoutError','AbortError'].includes(result.reason?.name)?'нет связи с Мосбиржей':result.reason?.message||'ошибка загрузки'}`]:[]);
  if(errors.length)throw new Error(errors.join('. '));
  return {funds:results.map(result=>result.value),source:'live',generatedAt:new Date().toISOString()};
}
