import {MAX_AMOUNT} from './finance.mjs';

export const DEFAULT_LOSS = 3_000_000;
export const DEFAULT_FORECAST_RATE = 15;

// Monetary inputs accept zero; an empty or partially entered value is invalid.
export function parseMoney(value) {
  const text=String(value??'').replace(/[\s\u00a0\u202f]/g,'').replace(',','.');
  if(!/^\d+(?:\.\d{1,2})?$/.test(text))return null;
  const amount=Number(text);
  return Number.isFinite(amount)&&amount>=0&&amount<=MAX_AMOUNT?amount:null;
}
export function sumAssets(current,additional) {
  if(![current,additional].every(value=>Number.isFinite(value)&&value>=0&&value<=MAX_AMOUNT))return null;
  // Inputs are in kopeks; addition must not accumulate decimal representation noise.
  const sum=(Math.round(current*100)+Math.round(additional*100))/100;
  return sum<=MAX_AMOUNT?sum:null;
}

// annualRate is effective annual yield. Growth is daily, on a fixed 365-day
// basis, consistent with the annual equivalent used in the historical chart.
export function recoveryEstimate(principal,loss,annualRate) {
  if(![principal,loss].every(value=>Number.isFinite(value)&&value>=0&&value<=MAX_AMOUNT)||!Number.isFinite(annualRate)||annualRate<10||annualRate>30)return null;
  if(loss===0)return {status:'covered',days:0,profit:0,previousProfit:0,finalValue:principal,principal,loss,annualRate};
  if(principal===0)return {status:'no-capital',days:null,principal,loss,annualRate};
  const dailyLog=Math.log1p(annualRate/100)/365;
  const rawDays=Math.log1p(loss/principal)/dailyLog;
  // Avoid adding a day when an exact boundary differs by a floating-point ulp.
  const days=Math.max(1,Math.ceil(rawDays-Math.max(1e-10,rawDays*Number.EPSILON*8)));
  const profit=principal*Math.expm1(days*dailyLog);
  const previousProfit=principal*Math.expm1((days-1)*dailyLog);
  return {status:'estimated',days,profit,previousProfit,finalValue:principal+profit,principal,loss,annualRate};
}

export function recoveryDate(start,days) {
  if(typeof start!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(start)||!Number.isInteger(days)||days<0)return null;
  const from=Date.parse(start+'T00:00:00Z');
  if(!Number.isFinite(from)||new Date(from).toISOString().slice(0,10)!==start)return null;
  const date=new Date(from+days*86400000);
  return Number.isFinite(date.getTime())?date.toISOString().slice(0,10):null;
}
