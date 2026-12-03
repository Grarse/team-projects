import {moscowDate,rangeSpec} from './data.mjs';

export const MAX_AMOUNT = 1_000_000_000_000;
export const DEFAULT_INVESTMENT = 30_000_000;

export function fundRange(range, now = new Date(), custom = null) {
  if (range === 'since-jul-2026') return { from:'2026-07-01', till:moscowDate(now), interval:24 };
  return { ...rangeSpec(range, now, custom), interval: 24 };
}

export function sharedWindow(datasets) {
  if (!datasets.length || datasets.some(points => !points.length)) return null;
  const sets = datasets.slice(1).map(points => new Set(points.map(p => p.time)));
  const shared = datasets[0].filter(point => sets.every(times => times.has(point.time)));
  if (!shared.length) return null;
  const from = shared[0].time, till = shared.at(-1).time;
  return { from, till, datasets: datasets.map(points => points.filter(p => p.time >= from && p.time <= till)) };
}

export function annualizedChange(firstPrice,lastPrice,firstTime,lastTime) {
  if(!Number.isFinite(firstPrice)||firstPrice<=0||!Number.isFinite(lastPrice)||lastPrice<0||!Number.isFinite(firstTime)||!Number.isFinite(lastTime)||lastTime<=firstTime)return null;
  const days=(lastTime-firstTime)/86400;
  // Effective annual equivalent of the observed price change, 365-day basis.
  // Log differences avoid precision loss for very small period returns.
  const value=Math.expm1((Math.log(lastPrice)-Math.log(firstPrice))*365/days)*100;
  return Number.isFinite(value)?value:null;
}
// Daily accrual on the market value of unchanged holdings. The first close is
// the purchase; charge subsequent calendar days, including the final close.
// Accrued fees are paid at period end, so no daily sale/reinvestment is assumed.

export function managementFeeSeries(points, annualRate = 0) {
  if (!Number.isFinite(annualRate) || annualRate < 0 || annualRate > 100) throw new RangeError('Invalid annual management fee');
  if (!Array.isArray(points) || points.some((p,i)=>!Number.isFinite(p.value)||p.value<=0||!Number.isInteger(p.time)||p.time%86400!==0||(i&&p.time<=points[i-1].time))) throw new RangeError('Daily ordered positive prices are required');
  if (!points.length) return { points:[], feePerUnit:0, days:0 };
  let accrued=0;
  const adjusted=[{...points[0]}];
  for (let i=1;i<points.length;i++) {
    const previous=points[i-1], current=points[i];
    if (annualRate) for (let day=previous.time+86400;day<=current.time;day+=86400) {
      const year=new Date(day*1000).getUTCFullYear();
      const daysInYear=(Date.UTC(year+1,0,1)-Date.UTC(year,0,1))/86400000;
      // Missing/closed dates carry the last known close; never interpolate or
      // use the next trading day's quote for earlier calendar days.
      const price=day===current.time?current.value:previous.value;
      accrued+=price*annualRate/100/daysInYear;
    }
    adjusted.push({...current,value:current.value-accrued});
  }
  return { points:adjusted, feePerUnit:accrued, days:(points.at(-1).time-points[0].time)/86400 };
}

export function instrumentStatistics(points, annualManagementFee = 0) {
  if (!points?.length) return null;
  const adjusted=managementFeeSeries(points,annualManagementFee);
  const first=points[0],last=points.at(-1),netLast=adjusted.points.at(-1);
  return {first,last,netPoints:adjusted.points,managementFeePerUnit:adjusted.feePerUnit,
    managementFeeRate:annualManagementFee,days:adjusted.days,
    change:(netLast.value/first.value-1)*100,
    annual:annualizedChange(first.value,netLast.value,first.time,last.time)};
}

export function rankInstruments(stats) {
  // Equal displayed rates share a place (competition ranking: 1,1,3,4).
  const rounded=value=>Math.sign(value)*Math.round((Math.abs(value)+1e-10)*100);
  const ordered=[...stats].filter(([,s])=>Number.isFinite(s?.annual)).sort((a,b)=>rounded(b[1].annual)-rounded(a[1].annual));
  const ranks=new Map();let previous=null,rank=0;
  ordered.forEach(([id,stat],index)=>{const key=rounded(stat.annual);if(key!==previous)rank=index+1;ranks.set(id,rank);previous=key;});
  return ranks;
}

export function historicalInvestment(amount, startPrice, endPrice, fee = 1, managementFeePerUnit = 0) {
  if (!Number.isFinite(amount) || amount <= 0 || amount > MAX_AMOUNT || !Number.isFinite(fee) || fee < 0 || !Number.isFinite(startPrice) || startPrice <= 0 || !Number.isFinite(endPrice) || endPrice <= 0 || !Number.isFinite(managementFeePerUnit) || managementFeePerUnit < 0) return null;
  // Prices may have fractions of a kopek. Integer arithmetic prevents an extra
  // or missing unit at an exact purchase boundary on large corporate amounts.
  const scale = 100_000_000n;
  const scaled = value => BigInt(Math.round(value * 100_000_000));
  const budget = BigInt(Math.round(amount * 100)) * 1_000_000n;
  const commission = scaled(fee), first = scaled(startPrice), last = scaled(endPrice);
  if (budget <= commission || first <= 0n || last <= 0n) return null;
  const count = (budget - commission) / first;
  if (count < 1n) return null;
  const cash = budget - count * first - commission;
  const end = cash + count * last - commission;
  const money = value => Number(value) / Number(scale);
  const managementFee=Number(count)*managementFeePerUnit;
  const finalValue=money(end)-managementFee,profit=money(end-budget)-managementFee;
  return { units:Number(count), residual:money(cash), finalValue, profit, managementFee,
    netChange:profit/amount*100, priceChange:(endPrice/startPrice-1)*100, fees:fee*2 };
}

export function validDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value + 'T00:00:00Z')) && new Date(value + 'T00:00:00Z').toISOString().slice(0,10) === value;
}
