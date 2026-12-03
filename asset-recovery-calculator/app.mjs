import {createChart,LineSeries,ColorType,CrosshairMode,LineStyle,TickMarkType} from './vendor/lightweight-charts.mjs';
import {FUNDS,FUND_IDS} from './catalog.mjs';
import {snapshotHistory,liveHistory} from './history.mjs';
import {customRangeError,moscowDate,alignSeries} from './data.mjs';
import {fundRange,sharedWindow,instrumentStatistics,rankInstruments,historicalInvestment,DEFAULT_INVESTMENT} from './finance.mjs';
import {parseMoney,sumAssets,recoveryEstimate,recoveryDate,DEFAULT_LOSS,DEFAULT_FORECAST_RATE} from './recovery.mjs';

const $=id=>document.getElementById(id);
const el=(tag,cls,text)=>{const node=document.createElement(tag);if(cls)node.className=cls;if(text!=null)node.textContent=text;return node;};
const number=(value,decimals=2)=>Number.isFinite(value)?new Intl.NumberFormat('ru-RU',{minimumFractionDigits:decimals,maximumFractionDigits:decimals}).format(value):'—';
const money=(value,decimals=2)=>Number.isFinite(value)?number(value,decimals)+' ₽':'—';
const percent=value=>Number.isFinite(value)?(value>0?'+':'')+number(value)+'%':'—';
const date=value=>{
  if(value==null)return '—';
  const parsed=typeof value==='number'?new Date(value*1000):typeof value==='object'?new Date(Date.UTC(value.year,value.month-1,value.day)):new Date(value.slice(0,10)+'T00:00:00Z');
  return new Intl.DateTimeFormat('ru-RU',{timeZone:'UTC',day:'2-digit',month:'2-digit',year:'numeric'}).format(parsed);
};
const state={ids:[...FUND_IDS],range:'3m',custom:null,mode:'percent',amount:DEFAULT_INVESTMENT,loss:DEFAULT_LOSS,forecastRate:DEFAULT_FORECAST_RATE,fee:0,showIsin:false,history:null,loading:false,refreshing:false,refreshError:null,generation:0,window:null};
let spec=fundRange(state.range),series=new Map();
const chart=createChart($('chart'),{
  autoSize:true,layout:{background:{type:ColorType.Solid,color:'#ffffff'},textColor:'#718598',fontFamily:'Inter, sans-serif',fontSize:12,attributionLogo:false},
  grid:{vertLines:{visible:false},horzLines:{color:'#e6edf2',style:LineStyle.Dashed}},
  rightPriceScale:{borderVisible:false,minimumWidth:62,scaleMargins:{top:.08,bottom:.07}},
  timeScale:{borderVisible:false,rightOffset:1,fixLeftEdge:true,fixRightEdge:true,tickMarkFormatter:(time,type)=>{
    const d=typeof time==='number'?new Date(time*1000):typeof time==='string'?new Date(time+'T00:00:00Z'):new Date(Date.UTC(time.year,time.month-1,time.day));
    return new Intl.DateTimeFormat('ru-RU',{timeZone:'UTC',...(type===TickMarkType.Year?{year:'numeric'}:{day:'numeric',month:'short'})}).format(d);
  }},
  crosshair:{mode:CrosshairMode.Normal,vertLine:{style:LineStyle.Dashed,color:'#9e91b0',labelBackgroundColor:'#31203f'},horzLine:{style:LineStyle.Dashed,color:'#9e91b0',labelBackgroundColor:'#31203f'}},
  localization:{locale:'ru-RU',timeFormatter:date},handleScroll:{mouseWheel:true,pressedMouseMove:true,horzTouchDrag:true,vertTouchDrag:false},handleScale:{mouseWheel:true,pinch:true,axisPressedMouseMove:true},
});
let lastChartWidth=0;
const chartResize=new ResizeObserver(([entry])=>{
  if(Math.abs(entry.contentRect.width-lastChartWidth)<1)return;
  lastChartWidth=entry.contentRect.width;
  // autoSize updates the canvas first; then fit the selected period to its new
  // width. Resizing must not silently display only the first part of a range.
  requestAnimationFrame(()=>chart.timeScale().fitContent());
});
chartResize.observe($('chart'));

function rankBadge(rank) {
  if(!rank)return null;
  const badge=el('span',`rank-badge rank-${rank}`);badge.title=`${rank} место по годовой доходности среди выбранных инструментов`;
  if(rank<=3){
    const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
    svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.6');svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');
    const path=document.createElementNS(ns,'path');
    path.setAttribute('d',rank===1?'M8 3h8v6a4 4 0 0 1-8 0V3ZM8 5H5v2a4 4 0 0 0 4 4m7-6h3v2a4 4 0 0 1-4 4m-3 2v5m-4 3h8m-7-3h6v3H9Z':'M12 3a6 6 0 1 1 0 12 6 6 0 0 1 0-12Zm-4 11-2 7 6-3 6 3-2-7');
    svg.append(path);badge.append(svg);
  }
  badge.append(el('span','',`${rank} место`));return badge;
}
function orderedFunds(stats) {
  const ranks=rankInstruments(stats);
  return [...FUNDS].sort((a,b)=>(ranks.get(a.id)??99)-(ranks.get(b.id)??99));
}
function renderControls(stats=new Map()) {
  const focused=document.activeElement?.dataset.fund;
  const ranks=rankInstruments(stats);
  const target=$('fund-toggles');target.replaceChildren();
  for(const fund of orderedFunds(stats)) {
    const selected=state.ids.includes(fund.id),stat=stats.get(fund.id);
    const button=el('button','fund-toggle');button.type='button';button.dataset.fund=fund.id;button.style.setProperty('--fund-color',fund.color);
    button.setAttribute('aria-pressed',String(selected));button.setAttribute('aria-label',`${fund.id} — ${fund.name}`);button.title=fund.name;
    const rank=ranks.get(fund.id);button.classList.toggle('is-leader',rank===1);button.dataset.rank=rank??'';
    const top=el('span','fund-toggle-top');
    const id=el('span','fund-id'),dot=el('i','fund-dot');dot.setAttribute('aria-hidden','true');id.append(dot,el('b','',fund.id));
    top.append(id);const badge=rankBadge(rank);if(badge)top.append(badge);
    const name=el('span','fund-title',fund.name);
    const code=el('small','isin',fund.isin);code.hidden=!state.showIsin;
    const values=el('span','legend-values');
    for(const [label,value] of [['За период',stat?.change],['Годовых',stat?.annual]]) {const item=el('span');item.append(el('small','',label),el('strong','',percent(value)));values.append(item);}
    const description=el('span','sr-only',rank?`${rank} место. `:'');description.id='rank-description-'+fund.id;button.setAttribute('aria-describedby',description.id);
    button.append(top,name,code,values,description);target.append(button);
  }
  if(focused)target.querySelector(`[data-fund="${focused}"]`)?.focus({preventScroll:true});
  document.querySelectorAll('[data-range]').forEach(button=>{const active=button.dataset.range===state.range;button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active));});
  document.querySelectorAll('[data-mode]').forEach(button=>{const active=button.dataset.mode===state.mode;button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active));});
  $('custom-toggle').classList.toggle('active',state.range==='custom');$('custom-toggle').setAttribute('aria-pressed',String(state.range==='custom'));
  $('refresh').disabled=state.refreshing;$('refresh').textContent=state.refreshing?'Обновляем…':'Обновить данные';
  $('chart').setAttribute('aria-busy',String(state.loading));

}
function renderResults(stats) {
  const target=$('fund-results');target.replaceChildren();
  const ranks=rankInstruments(stats);
  if(!state.ids.length){target.append(el('p','empty-results','Выберите хотя бы один инструмент.'));return;}
  for(const {id} of orderedFunds(stats).filter(fund=>state.ids.includes(fund.id))) {
    const fund=FUNDS.find(item=>item.id===id),stat=stats.get(id),card=el('article','result-card');
    card.style.setProperty('--fund-color',fund.color);card.style.setProperty('--fund-tint',fund.tint);
    const rank=ranks.get(id);card.dataset.fundResult=id;card.dataset.rank=rank??'';card.classList.toggle('is-leader',rank===1);
    const top=el('div','result-top'),name=el('div','result-name'),identity=el('div','result-identity');identity.append(el('b','ticker',id));const medal=rankBadge(rank);if(medal)identity.append(medal);name.append(identity,el('span','',fund.name));
    if(state.showIsin)name.append(el('small','isin',fund.isin));
    const badge=el('div','annual-badge');badge.append(el('strong','',percent(stat?.annual)),el('small','','годовых'));badge.title=`Годовой эквивалент результата за фактический период; база 365 дней.`;
    top.append(name,badge);card.append(top);
    const result=stat&&state.amount&&state.fee!==null?historicalInvestment(state.amount,stat.first.value,stat.last.value,state.fee,stat.managementFeePerUnit):null;
    if(!result)card.append(el('p','result-error',state.loading?'Загружаем котировки…':!stat?'Нет общих котировок для расчёта.':state.fee===null?'Проверьте комиссию в условиях расчёта.':!state.amount?'Укажите корректную сумму.':'Суммы недостаточно для покупки одного пая и комиссии.'));
    else {
      const income=el('div','result-income');income.append(el('small','','Доход за период'),el('strong',result.profit<0?'negative':'',(result.profit>0?'+':'')+money(result.profit)));
      const final=el('div','result-final');final.append(el('small','','Итоговая сумма'),el('strong','',money(result.finalValue)));card.append(income,final);
    }
    target.append(card);
  }
}
function render(fit=true) {
  const selected=state.ids.map(id=>state.history?.funds.find(fund=>fund.meta.id===id));
  state.window=selected.length&&selected.every(Boolean)?sharedWindow(selected.map(fund=>fund.points)):null;
  const stats=currentStats(),previous=!fit?chart.timeScale().getVisibleRange():null;
  for(const item of series.values())chart.removeSeries(item);series.clear();$('crosshair-tip').hidden=true;
  if(state.window&&!state.loading) {
    const values=state.window.datasets.map((points,index)=>{
      const first=points[0],stat=stats.get(state.ids[index]),display=state.mode==='percent'?stat.netPoints:points;
      return display.map(point=>({time:point.time,value:state.mode==='percent'?(point.value/first.value-1)*100:point.value}));
    });
    const aligned=alignSeries(values);
    state.ids.forEach((id,index)=>{
      const fund=FUNDS.find(item=>item.id===id),meta=selected[index].meta;
      const line=chart.addSeries(LineSeries,{color:fund.color,lineWidth:2,lastValueVisible:false,priceLineVisible:false,crosshairMarkerRadius:4,priceFormat:{type:'custom',minMove:state.mode==='percent'?.01:10**-meta.decimals,formatter:value=>state.mode==='percent'?number(value)+'%':number(value,Math.max(3,meta.decimals))}});
      line.setData(aligned[index]);series.set(id,line);
    });
    $('chart-overlay').hidden=true;
    if(previous){try{chart.timeScale().setVisibleRange(previous);}catch{chart.timeScale().fitContent();}}else chart.timeScale().fitContent();
    const source=state.history.source==='snapshot'?`сохранённая история MOEX ISS · загружена ${date(state.history.generatedAt)}`:'MOEX ISS · возможна задержка до 15 мин';
    $('actual-period').textContent=`Фактический период: ${date(state.window.from)} — ${date(state.window.till)} · ${source}`;
  } else {
    $('chart-overlay').hidden=false;
    $('chart-overlay').textContent=!state.ids.length?'Выберите инструменты для сравнения':state.loading?'Загружаем биржевую историю…':state.refreshError||'Нет общих торговых дат. Измените период или набор инструментов.';
    $('actual-period').textContent=`Выбранный период: ${date(spec.from)} — ${date(spec.till)}`;
  }
  const notices=[];
  if(state.history?.source==='snapshot'&&state.window)notices.push(state.refreshing?'Показана сохранённая биржевая история. Проверяем обновления…':'Прямое обновление недоступно. Расчёт построен по сохранённой биржевой истории с указанной датой.');
  else if(state.refreshError&&state.window)notices.push('Обновить котировки не удалось. Показаны данные последней успешной загрузки.');
  if(state.window) {
    if(state.window.from-Date.parse(spec.from+'T00:00:00Z')/1000>7*86400)notices.push(`Общая доступная история выбранных фондов начинается ${date(state.window.from)}. Расчёт выполнен с этой даты.`);
    if(Date.parse(spec.till+'T00:00:00Z')/1000-state.window.till>7*86400)notices.push(`Последняя общая котировка — ${date(state.window.till)}. За более поздние даты данных нет.`);
    if(state.window.from===state.window.till)notices.push('Доступна одна общая торговая дата. Годовой эквивалент не рассчитывается.');
  }
  $('chart-notice').hidden=!notices.length;$('chart-notice').textContent=notices.join(' ');
  renderControls(stats);renderResults(stats);
}
async function reload(fresh=false) {
  const generation=++state.generation;spec=fundRange(state.range,new Date(),state.custom);
  if(!state.ids.length){state.loading=false;state.refreshing=false;state.history=null;state.refreshError=null;render();return;}
  const ids=[...state.ids],requestSpec={...spec};
  const cached=state.history?.spec&&Object.entries(spec).every(([key,value])=>state.history.spec[key]===value)&&ids.every(id=>state.history.funds.some(fund=>fund.meta.id===id))?state.history:null;
  const fallback=cached||snapshotHistory(spec,ids);
  state.history=fallback?{...fallback,spec:requestSpec}:null;state.loading=!fallback;state.refreshing=true;state.refreshError=null;render();
  try{
    const history=await liveHistory(requestSpec,ids,{fresh});
    if(generation!==state.generation)return;
    state.history={...history,spec:requestSpec};
  }catch(error){if(generation!==state.generation)return;state.refreshError=error.message;}
  finally{if(generation===state.generation){state.loading=false;state.refreshing=false;render(!fallback);}}
}

chart.subscribeCrosshairMove(param=>{
  const tip=$('crosshair-tip'),bounds=$('chart').getBoundingClientRect();
  if(!param.time||!param.point||param.point.x<0||param.point.y<0||param.point.x>bounds.width||param.point.y>bounds.height){tip.hidden=true;return;}
  tip.replaceChildren(el('b','',date(param.time)));
  for(const fund of FUNDS){const line=series.get(fund.id),point=line&&param.seriesData.get(line);if(!point||!Number.isFinite(point.value))continue;const row=el('p'),label=el('span','',fund.id);label.style.color=fund.color;row.append(label,el('span','',state.mode==='percent'?percent(point.value):money(point.value,4)));tip.append(row);}
  tip.hidden=false;tip.style.left=Math.max(4,Math.min(param.point.x+14,bounds.width-tip.offsetWidth-6))+'px';tip.style.top=Math.max(4,Math.min(param.point.y-90,bounds.height-tip.offsetHeight-6))+'px';
});
$('fund-toggles').addEventListener('click',event=>{const button=event.target.closest('[data-fund]');if(!button)return;const id=button.dataset.fund;state.ids=FUND_IDS.filter(item=>item===id?!state.ids.includes(item):state.ids.includes(item));void reload();});
document.querySelectorAll('[data-range]').forEach(button=>button.addEventListener('click',()=>{state.range=button.dataset.range;$('custom-form').hidden=true;$('custom-toggle').setAttribute('aria-expanded','false');void reload();}));
document.querySelectorAll('[data-mode]').forEach(button=>button.addEventListener('click',()=>{state.mode=button.dataset.mode;render(false);}));
$('show-isin').addEventListener('change',()=>{state.showIsin=$('show-isin').checked;render(false);});
$('refresh').addEventListener('click',()=>void reload(true));
$('custom-toggle').addEventListener('click',()=>{const open=$('custom-form').hidden;$('custom-form').hidden=!open;$('custom-toggle').setAttribute('aria-expanded',String(open));if(open){$('date-from').value=spec.from;$('date-till').value=spec.till;$('date-from').focus();}});
$('custom-form').addEventListener('submit',event=>{event.preventDefault();const custom={from:$('date-from').value,till:$('date-till').value},error=customRangeError(custom);$('date-error').hidden=!error;$('date-error').textContent=error||'';if(error)return;state.custom=custom;state.range='custom';void reload();});
for(const id of ['date-from','date-till'])$(id).max=moscowDate();
$('trade-fee').addEventListener('input',()=>{const text=$('trade-fee').value,fee=Number(text);state.fee=text!==''&&Number.isFinite(fee)&&fee>=0&&fee<=1e6?fee:null;$('fee-error').hidden=state.fee!==null;$('fee-error').textContent=state.fee===null?'Укажите комиссию от 0 до 1 000 000 ₽.':'';renderResults(currentStats());});
function currentStats(){const stats=new Map();state.window?.datasets.forEach((points,index)=>{const id=state.ids[index];stats.set(id,instrumentStatistics(points));});return stats;}

const moneyInputs=[['current-assets','current-error'],['additional-assets','additional-error'],['loss-amount','loss-error']];
function renderForecast() {
  const target=$('recovery-result');target.replaceChildren();
  const estimate=state.amount!==null&&state.loss!==null&&state.forecastRate!==null?recoveryEstimate(state.amount,state.loss,state.forecastRate):null;
  target.append(el('span','recovery-eyebrow','Срок покрытия убытка'));
  if(!estimate){target.append(el('strong','recovery-empty','Проверьте значения'),el('p','recovery-description','Укажите активы, убыток и доходность от 10% до 30% годовых.'));return;}
  if(estimate.status==='no-capital'){target.append(el('strong','recovery-empty','Нужны активы'),el('p','recovery-description','Без размещённых средств доход не начисляется. Укажите текущие или дополнительные активы.'));return;}
  const dayWord=value=>value%10===1&&value%100!==11?'день':value%10>=2&&value%10<=4&&!(value%100>=12&&value%100<=14)?'дня':'дней';
  const term=el('div','recovery-term');term.append(el('strong','',number(estimate.days,0)),el('span','',dayWord(estimate.days)));target.append(term);
  const now=new Date(),today=`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;
  const till=recoveryDate(today,estimate.days);
  target.append(el('p','recovery-description',estimate.days===0?'Убыток отсутствует — покрывать нечего.':`Ориентировочно к ${date(till)}${estimate.days>=30?' · ≈ '+number(estimate.days/365*12,1)+' мес.':''}`));
  const values=el('div','recovery-values');
  for(const [label,value] of [['Доход к этому дню','+'+money(estimate.profit)],['Общая стоимость активов',money(estimate.finalValue)]]){const row=el('div');row.append(el('span','',label),el('strong','',value));values.append(row);}
  target.append(values);
  if(estimate.days>0){const line=el('div','recovery-target');line.append(el('span','','Цель покрытия'),el('strong','',money(state.loss)));target.append(line);}
}
function updateAssets() {
  const values=moneyInputs.map(([id,errorId])=>{
    const value=parseMoney($(id).value),invalid=value===null;
    $(id).setAttribute('aria-invalid',String(invalid));$(errorId).hidden=!invalid;
    $(errorId).textContent=invalid?'Введите сумму от 0 до 1 000 000 000 000 ₽.':'';
    return value;
  });
  state.amount=sumAssets(values[0],values[1]);state.loss=values[2];
  const sumInvalid=values[0]!==null&&values[1]!==null&&state.amount===null;
  $('assets-error').hidden=!sumInvalid;$('assets-error').textContent=sumInvalid?'Общая сумма активов не должна превышать 1 000 000 000 000 ₽.':'';
  $('total-assets').textContent=money(state.amount,Number.isInteger(state.amount)?0:2);
  $('history-amount').textContent=money(state.amount,Number.isInteger(state.amount)?0:2);
  renderForecast();renderResults(currentStats());
}
for(const [id] of moneyInputs){
  $(id).addEventListener('input',updateAssets);
  $(id).addEventListener('blur',()=>{const value=parseMoney($(id).value);if(value!==null)$(id).value=number(value,Number.isInteger(value)?0:2);});
}
function updateForecastRate(value,fromSlider=false) {
  const valid=value!==''&&Number.isFinite(Number(value))&&Number(value)>=10&&Number(value)<=30;
  state.forecastRate=valid?Number(value):null;
  $('forecast-error').hidden=valid;$('forecast-error').textContent=valid?'':'Введите доходность от 10% до 30% годовых.';
  $('forecast-rate-number').setAttribute('aria-invalid',String(!valid));
  if(valid){
    // A numeric entry is synchronized to the slider's 0.1 percentage-point step.
    state.forecastRate=Math.round(state.forecastRate*10)/10;
    $('forecast-rate').value=String(state.forecastRate);
    if(fromSlider)$('forecast-rate-number').value=String(state.forecastRate);
    $('forecast-rate').style.setProperty('--range-progress',`${(state.forecastRate-10)/20*100}%`);
    $('forecast-rate').setAttribute('aria-valuetext',number(state.forecastRate,1)+'% годовых');
  }
  renderForecast();
}
$('forecast-rate').addEventListener('input',()=>updateForecastRate($('forecast-rate').value,true));
$('forecast-rate-number').addEventListener('input',()=>updateForecastRate($('forecast-rate-number').value));
$('forecast-rate-number').addEventListener('blur',()=>{if(state.forecastRate!==null)$('forecast-rate-number').value=String(state.forecastRate);});
updateAssets();updateForecastRate($('forecast-rate').value,true);void reload();
