import {writeFile,rename} from 'node:fs/promises';
import {FUNDS} from '../catalog.mjs';
import {resolveInstrument,loadCandles} from '../moex.mjs';
import {moscowDate} from '../data.mjs';
import {validPoints} from '../history.mjs';
const generatedAt=new Date().toISOString(),spec={from:'2000-01-01',till:moscowDate(),interval:24},funds=[];
for(const fund of FUNDS) {
  const meta=await resolveInstrument(fund.id);
  if(meta.isin!==fund.isin)throw new Error('ISIN mismatch: '+fund.id);
  const points=(await loadCandles(meta,spec,true)).map(({time,value})=>({time,value}));
  if(points.length<100||!validPoints(points))throw new Error('Incomplete daily history: '+fund.id);
  funds.push({meta,points});
  console.log(`${fund.id} / ${meta.isin}: ${points.length} genuine daily closes; ${new Date(points[0].time*1000).toISOString().slice(0,10)} — ${new Date(points.at(-1).time*1000).toISOString().slice(0,10)}`);
}
const target=new URL('../market-snapshot.mjs',import.meta.url),temporary=new URL('../market-snapshot.mjs.tmp',import.meta.url);
await writeFile(temporary,'// Genuine MOEX ISS daily closes. Refresh with npm run refresh:market.\nexport const MARKET_SNAPSHOT = '+JSON.stringify({version:2,generatedAt,funds})+';\n');
await rename(temporary,target);
