import {$,html,table,action,bar,load,readCSV,stat,notice,n,csv,pct} from './tools.js'
const m=await load('model.json'),report=await load('report.json')
html('#work',`<div class="split"><div class="panel stack"><h2>Tranzaksiya</h2>
<div class="row"><button class="light sm" id="safe">Oddiy namuna</button><button class="light sm" id="risk">Yuqori ball namunasi</button></div>
<small>Sun’iy misollar. V1–V28 anonim belgilar, ularni bankingizdagi oddiy ko‘chirmadan olib bo‘lmaydi. Karta raqami kiritmang.</small>
<form id="tx" class="stack"><label>Amount · summa<input name="Amount" type="number" min="0" max="1000000000" step="any" required></label>
<details><summary>V1 – V28 qiymatlari</summary><div class="fields">${m.cols.slice(0,-1).map(k=>`<label>${k}<input name="${k}" type="number" required step="any"></label>`).join('')}</div></details>
<button>Ballni hisoblash →</button></form>
<div role="status">Faol tekshiruv chegarasi · <output id="cut"></output></div>
<label>Maxsus slayder · <output id="slider-cut"></output><input id="limit" type="range" min="0.001" step=".001" max=".999" value="${m.threshold}" aria-describedby="slider-state"></label>
<small id="slider-state"></small><button type="button" id="apply-limit" class="light sm">Slayder chegarasini qo‘llash</button><button id="restore" class="light sm">Sinov chegarasiga qaytish</button></div>
<div class="panel stack"><div id="summary"></div><h2>Ballga ta’sir</h2><small>Har bir belgini alohida o‘quv to‘plamidagi o‘rtacha qiymatga almashtirganda ball qanchaga o‘zgaradi?</small><div id="importance"></div></div></div>
<div class="panel stack"><div class="between"><h2>Tekshiruv navbati</h2><button id="sample" class="light sm">Namuna CSV</button></div>
<label>V1–V28 va Amount · 10 000 qatorgacha<input type="file" id="file" accept=".csv"></label><small>Tarixiy tekshiruv uchun ixtiyoriy Class ustunida har bir qatorga 0 yoki 1 yozing. Bu ustun ballga ta’sir qilmaydi. Qator raqami — CSV sarlavhasidan keyingi asl yozuv tartibi (bo‘sh yozuvlar ham sanaladi, qo‘shtirnoq ichidagi yangi qator bitta yozuv).</small><div id="batch"></div><button id="download" hidden>Natijani CSV saqlash</button></div>
<div class="panel"><h2>Vaqt bo‘yicha test</h2><div class="grid3">${stat('Topilgan holatlar',m.hits+' / '+m.positives)+stat('Tekshiruvga ajratildi',m.flagged)+stat('Xato signallar',m.flagged-m.hits)}</div><br>${bar('Brauzer · Gradient boosting',m.ap)+bar('Lokal · Isolation Forest',report.metrics.anomaly_ap)+bar('Lokal · O‘xshashlik grafigi',report.metrics.graph_ap)+bar('Lokal · Birlashtirilgan',report.metrics.pr_auc)}<small>Average precision. Tarixiy natijalar o‘zgarmas. Slayder faqat joriy misollar va CSV uchun.</small></div>`)
const rows=m.examples.map(x=>Object.fromEntries(m.cols.map((k,i)=>[k,x[i]])))
let scored=[],cut=m.threshold,uploadId=0,txDirty=false,historicalCut=true
import {inputs,predict,rankRows,review,queueBoundary} from './triage.mjs'
const prob=x=>predict(m,x), input=r=>inputs(m,r)

$('#batch').insertAdjacentHTML('beforebegin',`<label>Bir smenada tekshirish mumkin bo‘lgan qatorlar<input id="capacity" type="number" value="25" min="1" max="10000" step="1" required></label><div id="workload" role="status"></div><p id="boundary-tie" role="status"></p><p id="verified" role="status"></p><button type="button" id="queueSave" class="compact" disabled>Navbat · CSV</button>`)
function selection(){
 const size=$('#capacity'),capacity=size.valueAsNumber
 const valid=size.checkValidity()&&Number.isInteger(capacity)&&capacity>=1&&capacity<=10000
 const result=review(scored,cut,valid?capacity:0)
 return {...result,valid,boundary:valid?queueBoundary(result.hits,result.take):null,capacity:valid?capacity:null,priorities:new Map(result.take.map((r,i)=>[r.row,i+1]))}
}
function boundaryFields(valid,boundary){
 return {queue_boundary_tied:valid?!!boundary:null,queue_boundary_score:boundary?.score??null,queue_boundary_candidates:boundary?.candidates??null,queue_boundary_slots:boundary?.slots??null}
}
function prioritize(){
 const {hits,take,metrics,valid,capacity,boundary}=selection()
 const rate=x=>x===null?'—':pct(x,2)
 $('#verified').textContent=valid&&metrics?
   `CSV · Navbatda topildi ${metrics.found} / ${metrics.positives} · Xato signal ${metrics.falseAlarms} · O‘tkazib yuborildi ${metrics.missed} · Precision ${rate(metrics.precision)} · Recall ${rate(metrics.recall)}`:''

 $('#boundary-tie').textContent=boundary?`Navbat chegarasida aynan teng ${boundary.candidates} ta ball bor; ${boundary.slots} ta joy qoldi. Ball bir xil bo‘lganda asl CSV qator tartibi tanlovni belgilaydi.`:''
 $('#queueSave').disabled=!take.length
 $('#workload').textContent=!valid?'1 dan 10 000 gacha butun son kiriting.':scored.length?
  `Navbatda ${take.length} ta · Sig‘madi ${hits.length-take.length} ta · Eng past tanlangan ball ${take.length?n(take.at(-1).score,5):'—'}`:'CSV yuklasangiz, chegaradan yuqori ballar bo‘yicha navbat tuziladi.'
 $('#queueSave').onclick=()=>csv('queue.csv',take.map((x,i)=>({priority:i+1,...x,threshold:cut,queue_capacity:capacity,...boundaryFields(valid,boundary)})))
}
$('#capacity').oninput=()=>{prioritize();renderBatch()}

function renderBatch(){
 const {hits,valid,priorities}=selection()
 html('#batch',scored.length?`<p>${scored.length} qatordan ${hits.length} tasi chegaraga yetdi. Haqiqiy navbat sig‘im bilan cheklangan. Eng yuqori 50 ta ball ko‘rsatiladi.</p><small>Risk CSV: review — chegaraga yetgan; queued — navbatga tanlangan; queue_priority — navbat tartibi; queue_capacity — sig‘im. queue_boundary_tied — sig‘im aynan teng ballar guruhini bo‘ldimi; score/candidates/slots — shu guruhning balli, hajmi va ajratilgan joylar. Sig‘im noto‘g‘ri bo‘lsa navbat maydonlari bo‘sh.</small>`+table(['Qator','Amount','Ball','Holat'],scored.slice(0,50).map(r=>[r.row,r.amount,n(r.score,5),r.score<cut?'Past':!valid?'Navbat noma’lum':priorities.has(r.row)?'Navbatda · '+priorities.get(r.row):'Chegaraga yetdi · sig‘madi'])):'')
 $('#download').hidden=!scored.length
}
function render(){
 prioritize()
 renderBatch()
 $('#cut').textContent=(historicalCut?'Sinov (aniq) · ':'Maxsus · ')+String(cut)
 $('#slider-cut').textContent=$('#limit').value
 $('#slider-state').textContent=historicalCut?'Slayder qiymati hozir faol emas. Uni suring yoki qo‘llash tugmasini bosing.':'Slayderdagi maxsus chegara faol.'
 $('#apply-limit').disabled=!historicalCut
 renderSingle()
}
function renderSingle(){
 if(!$('#tx').checkValidity()){
  html('#summary','Tranzaksiya qiymatlarini tekshiring.');html('#importance','');return
 }
 if(txDirty){
  html('#summary','Qiymatlar o‘zgardi. Ballni qayta hisoblang.');html('#importance','');return
 }
 const x=input(Object.fromEntries(new FormData($('#tx')))),p=prob(x)
 html('#summary',`<small>Model balli · 0 dan 1 gacha</small><b class="big">${n(p,5)}</b>${bar(p>=cut?'Tekshiruvga ajrating':'Chegaradan past',p,'')}<small>Bu ball firibgarlikning kalibrlangan ehtimoli emas.</small>`)
 const factors=x.map((a,i)=>{let v=x.slice();v[i]=0;return [m.cols[i],prob(v)-p]}).sort((a,b)=>Math.abs(b[1])-Math.abs(a[1]))
 html('#importance',table(['Belgi','Ball farqi'],factors.slice(0,5).map(([k,v])=>[k,(v>0?'+':'')+n(v,6)])))
}
function fill(i){for(let [k,v] of Object.entries(rows[i]))$('#tx').elements[k].value=v;txDirty=false;render()}
$('#tx').oninput=()=>{txDirty=true;renderSingle()}
$('#tx').onsubmit=action(()=>{if($('#tx').checkValidity())txDirty=false;render()});$('#safe').onclick=()=>fill(0);$('#risk').onclick=()=>fill(1)
function applyCustomCut(){historicalCut=false;cut=+$('#limit').value;render()}
$('#limit').oninput=action(applyCustomCut)
$('#apply-limit').onclick=()=>{notice('');applyCustomCut()}
$('#restore').onclick=()=>{historicalCut=true;$('#limit').value=cut=m.threshold;render()}
$('#sample').onclick=()=>csv('transactions.csv',rows)
$('#file').onchange=async e=>{
 const file=e.target.files[0]
 if(!file)return
 const id=++uploadId
 scored=[];render();notice('CSV yuklanmoqda.')
 try{
  const {rows,recordNumbers}=await readCSV(file,10000,{sourceRecords:true})
  if(id!==uploadId)return
  scored=rankRows(m,rows,recordNumbers);render();notice('CSV tekshirildi.')
 }catch(error){
  if(id===uploadId)notice(error.message,true)
 }
}
$('#download').onclick=()=>{
 const {valid,capacity,priorities,boundary}=selection()
 csv('risk.csv',scored.map(r=>({...r,review:r.score>=cut,threshold:cut,queued:valid?priorities.has(r.row):null,queue_priority:valid?priorities.get(r.row)??null:null,queue_capacity:capacity,...boundaryFields(valid,boundary)})))
}
fill(0)
