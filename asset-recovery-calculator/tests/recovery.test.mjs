import test from 'node:test';
import assert from 'node:assert/strict';
import {FUNDS,FUND_IDS} from '../catalog.mjs';
import {MARKET_SNAPSHOT} from '../market-snapshot.mjs';
import {snapshotHistory,liveHistory} from '../history.mjs';
import {sharedWindow,instrumentStatistics,historicalInvestment,fundRange} from '../finance.mjs';
import {parseMoney,sumAssets,recoveryEstimate,recoveryDate} from '../recovery.mjs';

const at=day=>Date.parse(day+'T00:00:00Z')/1000;
const point=(day,value)=>({time:at(day),value});

test('Money inputs distinguish zero from empty/invalid values and preserve kopeks',()=>{
  assert.equal(parseMoney('30 000 000'),30e6);
  assert.equal(parseMoney('1\u202f234\u00a0567,89'),1234567.89);
  assert.equal(parseMoney('0'),0);
  for(const input of ['', ' ', '-100','1e6','1.234','2,5,7','1000000000001'])assert.equal(parseMoney(input),null,input);
  assert.equal(sumAssets(.1,.2),.3);
  assert.equal(sumAssets(30e6,10e6),40e6);
  assert.equal(sumAssets(0,0),0);
  assert.equal(sumAssets(null,30e6),null);
  assert.equal(sumAssets(1e12,1),null);
});

test('An effective annual return reaches its exact annual loss boundary on day 365',()=>{
  for(const rate of [10,15,20,30]){
    const result=recoveryEstimate(30e6,30e6*rate/100,rate);
    assert.equal(result.days,365);
    assert.ok(Math.abs(result.profit-30e6*rate/100)<1e-7);
    assert.ok(result.previousProfit<30e6*rate/100);
  }
});

test('Recovery is the first whole day covering the loss, never rounded down',()=>{
  for(const principal of [.01,1000,30e6,1e12])for(const loss of [.01,100,3e6,1e12])for(const rate of [10,15.1,30]){
    const result=recoveryEstimate(principal,loss,rate);
    const tolerance=Math.max(.0000001,loss*1e-12);
    assert.ok(Number.isInteger(result.days)&&result.days>=1);
    assert.ok(result.profit+tolerance>=loss);
    assert.ok(result.previousProfit<loss);
    assert.ok(Math.abs((result.finalValue-principal)-result.profit)<Math.max(.001,principal*1e-14));
  }
  assert.equal(recoveryEstimate(30e6,3e6,15).days,249);
});

test('Both asset fields contribute to the forecast without deducting the loss again',()=>{
  const principal=sumAssets(20e6,10e6),withAddition=recoveryEstimate(principal,3e6,15);
  assert.equal(withAddition.principal,30e6);
  assert.deepEqual(withAddition,recoveryEstimate(30e6,3e6,15));
  assert.ok(withAddition.days<recoveryEstimate(20e6,3e6,15).days);
  assert.ok(recoveryEstimate(principal,3e6,30).days<withAddition.days);
  assert.ok(recoveryEstimate(principal,6e6,15).days>withAddition.days);
});

test('Zero loss, zero capital and malformed forecasts have explicit states',()=>{
  assert.equal(recoveryEstimate(30e6,0,15).days,0);
  assert.equal(recoveryEstimate(0,0,15).status,'covered');
  assert.equal(recoveryEstimate(0,3e6,15).status,'no-capital');
  for(const args of [[-1,10,15],[100,-1,15],[100,10,9.9],[100,10,30.1],[null,100,15],[100,null,15],[Infinity,100,15],[100,10,NaN]])assert.equal(recoveryEstimate(...args),null);
});

test('Recovery dates count calendar days across leap days and year changes',()=>{
  assert.equal(recoveryDate('2026-12-03',249),'2027-08-09');
  assert.equal(recoveryDate('2024-02-28',2),'2024-03-01');
  assert.equal(recoveryDate('2026-12-31',1),'2027-01-01');
  assert.equal(recoveryDate('2026-12-03',0),'2026-12-03');
  assert.equal(recoveryDate('2026-02-30',1),null);
  assert.equal(recoveryDate('2026-12-03',-1),null);
});

test('Only AMNR and AMFL are present, including in the real offline history',()=>{
  assert.deepEqual(FUND_IDS,['AMNR','AMFL']);
  assert.deepEqual(MARKET_SNAPSHOT.funds.map(f=>f.meta.id),FUND_IDS);
  for(const fund of FUNDS)assert.equal(MARKET_SNAPSHOT.funds.find(f=>f.meta.id===fund.id).meta.isin,fund.isin);
  const history=snapshotHistory({from:'2026-07-01',till:'2026-12-03',interval:24});
  assert.equal(history.funds.length,2);
  assert.ok(history.funds.every(f=>f.points.length>50));
  assert.equal(snapshotHistory({from:'2026-07-01',till:'2026-12-03',interval:24},['AKMM']),null);
});

test('Both historical scenarios apply the full combined capital to whole units',()=>{
  const principal=sumAssets(20e6,10e6);
  const window=sharedWindow([[point('2026-01-01',100),point('2026-04-01',105)],[point('2026-01-01',200),point('2026-04-01',212)]]);
  const stats=window.datasets.map(points=>instrumentStatistics(points));
  const results=stats.map(s=>historicalInvestment(principal,s.first.value,s.last.value,0));
  assert.equal(results[0].profit,1.5e6);
  assert.equal(results[1].profit,1.8e6);
  assert.ok(stats[1].annual>stats[0].annual);
  assert.equal(instrumentStatistics([point('2026-01-01',100)]).annual,null);
});

test('A partial live reply or wrong identity does not replace the two-fund comparison',async()=>{
  const spec={from:'2026-01-05',till:'2026-01-06',interval:24};
  const resolve=async id=>({id,isin:FUNDS.find(f=>f.id===id).isin});
  const load=async()=>[point('2026-01-05',100),point('2026-01-06',101)];
  await assert.rejects(liveHistory(spec,FUND_IDS,{resolve,load:async meta=>{if(meta.id==='AMFL')throw new Error('offline');return load();}}),/AMFL/);
  await assert.rejects(liveHistory(spec,['AMNR'],{resolve:async id=>({id,isin:'WRONG'}),load}),/ISIN/);
  const history=await liveHistory(spec,FUND_IDS,{resolve,load});
  assert.equal(history.funds.length,2);
});

test('Fixed July period and custom one-day period retain exact endpoints',()=>{
  assert.equal(fundRange('since-jul-2026',new Date('2026-12-03T12:00:00Z')).from,'2026-07-01');
  const range=fundRange('custom',new Date('2026-12-03T12:00:00Z'),{from:'2026-07-01',till:'2026-07-01'});
  assert.equal(range.from,range.till);
  assert.equal(range.interval,24);
});
