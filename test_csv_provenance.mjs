import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

// Actual browser source modules and vendored Papa, exercised with a minimal
// DOM/file/download harness; no model weights or private transactions changed.
const read=name=>readFileSync(new URL(name,import.meta.url),'utf8')
const url=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64')
const m=JSON.parse(read('./webapp/model.json')),report=JSON.parse(read('./webapp/report.json'))
const papaModule={exports:{}}
runInNewContext(read('./webapp/papaparse.min.js'),{module:papaModule,exports:papaModule.exports})
globalThis.Papa=papaModule.exports
const toolsURL=url(read('./webapp/tools.js'))
const triageURL=url(read('./webapp/triage.mjs').replace("'./tools.js'",JSON.stringify(toolsURL)))
const triage=await import(triageURL), {readCSV,n,table,bar}=await import(toolsURL)
const rows=m.examples.map((values,i)=>Object.fromEntries([...m.cols.map((k,j)=>[k,values[j]]),['Class',String(i)]]))
const cols=[...m.cols,'Class','Note']
const pack=(r,note='')=>Papa.unparse({fields:cols,data:[[...m.cols.map(k=>r[k]),r.Class,note]]},{header:false})
const head=cols.join(',')
const simple=(r=rows[0])=>head+'\r\n'+pack(r)
const gapped='\ufeff'+head+'\r\n'+pack(rows[0],'one\ntwo')+'\r\n\r\n  \r\n'+pack(rows[1])
const file=s=>({size:Buffer.byteLength(s),text:async()=>s})
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return {file:{size:100,text:()=>promise},resolve,reject}}
let sequence=0
async function app(){
 const els=new Map(),downloads=[],blobs=new Map(),files=Object.fromEntries(m.cols.map(k=>[k,{value:''}]))
 let formReads=0
 const element=id=>{
  if(!els.has(id))els.set(id,{id,hidden:false,disabled:false,innerHTML:'',textContent:'',className:'',value:'',tagName:'DIV',insertAdjacentHTML(){}})
  return els.get(id)
 }
 const form=element('#tx');form.elements=files
 // Model native required numeric and Amount min/max constraints; actual browser
 // invalid submission is checked separately during staged Chromium testing.
 form.checkValidity=()=>m.cols.every(k=>String(files[k].value??'').trim()!==''&&Number.isFinite(Number(files[k].value))&&
  (k!=='Amount'||(+files[k].value>=0&&+files[k].value<=1e9)))
 const cap=element('#capacity');cap.checkValidity=()=>true;cap.valueAsNumber=100
 const slider=element('#limit');slider.value=String(m.threshold)
 globalThis.document={querySelector:element,createElement:()=>({click(){downloads.push({name:this.download,blob:blobs.get(this.href)})}})}
 globalThis.FormData=class{constructor(f){formReads++;return Object.entries(f.elements).map(([k,v])=>[k,v.value])}}
 globalThis.fetch=async name=>({ok:true,json:async()=>name==='model.json'?m:report})
 globalThis.URL.createObjectURL=blob=>{const name='blob:'+blobs.size;blobs.set(name,blob);return name}
 globalThis.URL.revokeObjectURL=()=>{}
 // The production helpers only use this timer to revoke the browser blob URL.
 const source=read('./webapp/app.js').replace("'./tools.js'",JSON.stringify(toolsURL)).replace("'./triage.mjs'",JSON.stringify(triageURL))
 await import(url(source)+'#'+(++sequence))
 const upload=f=>element('#file').onchange({target:{files:f?[f]:[]},currentTarget:element('#file'),preventDefault(){}})
 async function exported(button){
  assert.equal(element(button).disabled,false)
  assert.equal(element(button).hidden,false)
  element(button).onclick()
  const result=downloads.at(-1), text=await result.blob.text()
  return {name:result.name,text,rows:Papa.parse(text,{header:true,skipEmptyLines:true}).data}
 }
  const edit=(k,value)=>{files[k].value=value;form.oninput?.({target:files[k]})}
 const submit=async()=>{if(!form.checkValidity())return false;await form.onsubmit({preventDefault(){}});return true}
 return {element,upload,exported,edit,submit,formReads:()=>formReads,fields:files}
}
test('ordinary valid rows retain reference model scores, labels, and ranking',async()=>{
 const a=await app();await a.upload(file(head+'\r\n'+pack(rows[0])+'\r\n'+pack(rows[1])))
 const {rows:out}=await a.exported('#download')
 const reference=triage.rankRows(m,rows)
 assert.equal(out.length,reference.length)
 for(let i=0;i<out.length;i++){
  assert.equal(+out[i].row,reference[i].row)
  assert.equal(+out[i].score,reference[i].score)
  assert.ok(Math.abs(+out[i].score-m.expected[reference[i].row-1])<1e-12)
  assert.equal(+out[i].label,reference[i].label)
 }
})
test('risk CSV and operator queue both preserve source record identity',async()=>{
 const a=await app();await a.upload(file(gapped))
 a.element('#limit').value='0.001';await a.element('#limit').oninput({preventDefault(){}})
 const {rows:risk}=await a.exported('#download'), {rows:queue}=await a.exported('#queueSave')
 const expected=triage.rankRows(m,rows)
 assert.deepEqual(Array.from(risk,r=>+r.row),expected.map(r=>r.row===1?1:4))
 assert.deepEqual(Array.from(risk,r=>+r.score),expected.map(r=>r.score))
 assert.deepEqual(Array.from(queue,r=>+r.row),Array.from(risk).filter(r=>+r.score>=.001).map(r=>+r.row))
 assert.ok(queue.some(r=>+r.row===4))
})
test('invalid input identifies the original logical record, no result exported',async()=>{
 const a=await app();await a.upload(file(head+'\r\n'+pack(rows[0])+'\r\n\r\n'+pack({...rows[1],Class:'?'})))
 assert.match(a.element('#notice').textContent,/3-qator/)
 assert.equal(a.element('#download').hidden,true)
 assert.equal(a.element('#queueSave').disabled,true)
})
test('late earlier successful upload cannot replace newest completed upload',async()=>{
 const a=await app(),old=deferred(),waiting=a.upload(old.file)
 await a.upload(file(simple(rows[1])));old.resolve(simple(rows[0]));await waiting
 const {rows:result}=await a.exported('#download')
 assert.ok(Math.abs(+result[0].score-m.expected[1])<1e-12)
})
test('late earlier error cannot overwrite newest success notice or output',async()=>{
 const a=await app(),old=deferred(),waiting=a.upload(old.file)
 await a.upload(file(simple(rows[1])));old.reject(Error('old fixture error'));await waiting
 assert.equal(a.element('#notice').className,'')
 assert.ok(Math.abs(+((await a.exported('#download')).rows[0].score)-m.expected[1])<1e-12)
})
test('new pending and failed upload disable old risk and queue exports',async()=>{
 const a=await app();await a.upload(file(simple(rows[1])))
 const next=deferred(),pending=a.upload(next.file)
 assert.equal(a.element('#download').hidden,true);assert.equal(a.element('#queueSave').disabled,true)
 next.reject(Error('new fixture error'));await pending
 assert.equal(a.element('#download').hidden,true);assert.equal(a.element('#queueSave').disabled,true)
 assert.match(a.element('#notice').textContent,/new fixture error/)
})
test('file chooser cancellation does not replace valid results',async()=>{
 const a=await app();await a.upload(file(simple(rows[1])));await a.upload(null)
 assert.ok(Math.abs(+((await a.exported('#download')).rows[0].score)-m.expected[1])<1e-12)
})
test('source record parser preserves delimiters, BOM, quoted multiline and blank records',async()=>{
 for(const delim of [',',';','\t']){
  const encode=(r,note)=>Papa.unparse({fields:cols,data:[[...m.cols.map(k=>r[k]),r.Class,note]]},{header:false,delimiter:delim})
  const data='\ufeff '+cols.join(delim)+'\r\n'+encode(rows[0],'hello\nworld')+'\r\n\r\n'+encode(rows[1],'')
  const parsed=await readCSV(file(data),10000,{sourceRecords:true})
  assert.deepEqual(Array.from(parsed.recordNumbers),[1,3])
  assert.equal(parsed.rows[0].Note,'hello\nworld')
  assert.equal(+parsed.rows[1].Amount,rows[1].Amount)
 }
})
test('existing malformed, duplicate-header and size limits remain fail-closed',async()=>{
 const options={sourceRecords:true}
 for(const data of [head+'\r\n"unclosed',head+',Class\r\n'+pack(rows[0])+',1'])
  await assert.rejects(readCSV(file(data),10000,options))
 await assert.rejects(readCSV(file(head+'\r\n'+pack(rows[0])+'\r\n'+pack(rows[1])),1,options))
 await assert.rejects(readCSV({size:8000001,text:async()=>simple()},10000,options))
})
test('source indices must be ordered positive integers and never read from CSV fields',()=>{
 for(const numbers of [[1,1],[2,1],[0,1],[1,2.2],[1]])assert.throws(()=>triage.rankRows(m,rows,numbers))
 assert.deepEqual(triage.rankRows(m,rows.map(r=>({...r,row:'999'})),[1,4]).map(r=>r.row).sort((a,b)=>a-b),[1,4])
})

function assertSingle(a,cut){
 const x=triage.inputs(m,Object.fromEntries(m.cols.map(k=>[k,a.fields[k].value]))),p=triage.predict(m,x)
 const expected='<small>Model balli · 0 dan 1 gacha</small><b class="big">'+n(p,5)+'</b>'+
  bar(p>=cut?'Tekshiruvga ajrating':'Chegaradan past',p,'')+'<small>Bu ball firibgarlikning kalibrlangan ehtimoli emas.</small>'
 const factors=x.map((v,i)=>{const replaced=x.slice();replaced[i]=0;return [m.cols[i],triage.predict(m,replaced)-p]})
  .sort((a,b)=>Math.abs(b[1])-Math.abs(a[1]))
 assert.equal(a.element('#summary').innerHTML,expected)
 assert.equal(a.element('#importance').innerHTML,table(['Belgi','Ball farqi'],factors.slice(0,5).map(([k,v])=>[k,(v>0?'+':'')+n(v,6)])))
 return p
}
function pendingSingle(a){
 assert.equal(a.element('#summary').innerHTML,'Qiymatlar o‘zgardi. Ballni qayta hisoblang.')
 assert.equal(a.element('#importance').innerHTML,'')
}
function invalidSingle(a){
 assert.equal(a.element('#summary').innerHTML,'Tranzaksiya qiymatlarini tekshiring.')
 assert.equal(a.element('#importance').innerHTML,'')
}
const threshold=async(a,value)=>{
 a.element('#limit').value=String(value)
 await a.element('#limit').oninput({preventDefault(){}})
}
test('sample, threshold and restore keep the original exact scores and factors',async()=>{
 const a=await app()
 assert.ok(Math.abs(assertSingle(a,m.threshold)-m.expected[0])<1e-12)
 a.element('#risk').onclick()
 assert.ok(Math.abs(assertSingle(a,m.threshold)-m.expected[1])<1e-12)
 await threshold(a,.999);assert.ok(Math.abs(assertSingle(a,.999)-m.expected[1])<1e-12)
 a.element('#restore').onclick();assert.ok(Math.abs(assertSingle(a,m.threshold)-m.expected[1])<1e-12)
})
test('all 29 numeric input edits invalidate prior results until valid submit',async()=>{
 const a=await app()
 for(const k of m.cols){
  a.element('#safe').onclick()
  const before=a.formReads()
  a.edit(k,Number(a.fields[k].value)+.125)
  pendingSingle(a);assert.equal(a.formReads(),before,k)
  assert.equal(await a.submit(),true,k)
  assert.equal(a.formReads(),before+1,k)
  assertSingle(a,m.threshold)
 }
})
test('all 29 blank fields and invalid limits clear old result without scoring',async()=>{
 const a=await app()
 for(const [k,value] of [...m.cols.map(k=>[k,'']),['Amount',-1],['Amount',1e9+1],['V1','Infinity'],['V2','NaN']]){
  a.element('#risk').onclick()
  const before=a.formReads()
  a.edit(k,value)
  invalidSingle(a);assert.equal(await a.submit(),false,k)
  await threshold(a,.999);invalidSingle(a)
  a.element('#restore').onclick();invalidSingle(a)
  assert.equal(a.formReads(),before,k)
 }
})
test('dirty valid form is not scored by threshold changes or restore; sample and submit recover',async()=>{
 const a=await app()
 a.edit('V3',2);const before=a.formReads();pendingSingle(a)
 await threshold(a,.75);pendingSingle(a)
 a.element('#restore').onclick();pendingSingle(a)
 assert.equal(a.formReads(),before)
 await threshold(a,.5);pendingSingle(a)
 assert.equal(await a.submit(),true);assertSingle(a,.5)
 a.edit('Amount','');invalidSingle(a)
 a.element('#risk').onclick()
 assert.ok(Math.abs(assertSingle(a,.5)-m.expected[1])<1e-12)
})
test('valid batch CSV scores and complete exports survive dirty single-form edits',async()=>{
 const a=await app()
 await a.upload(file(gapped));await threshold(a,.001)
 const original=await a.exported('#download'),queue=await a.exported('#queueSave')
 const reads=a.formReads();a.edit('V28',2);pendingSingle(a)
 assert.deepEqual(await a.exported('#download'),original)
 assert.deepEqual(await a.exported('#queueSave'),queue)
 await threshold(a,.5);pendingSingle(a)
 const reranked=await a.exported('#download'),requeued=await a.exported('#queueSave')
 assert.deepEqual(reranked.rows.map(r=>[r.row,r.score,r.label]),original.rows.map(r=>[r.row,r.score,r.label]))
 assert.equal(requeued.rows.length,1);assert.equal(+requeued.rows[0].row,4)
 assert.ok(Math.abs(+requeued.rows[0].score-m.expected[1])<1e-12)
 assert.equal(a.formReads(),reads)
})
test('dirty form remains pending through async batch success, stale results and errors',async()=>{
 const a=await app();a.edit('V3',2);const reads=a.formReads()
 const old=deferred(),waiting=a.upload(old.file)
 pendingSingle(a);assert.equal(a.element('#download').hidden,true)
 await a.upload(file(simple(rows[1])));pendingSingle(a)
 old.resolve(simple(rows[0]));await waiting;pendingSingle(a)
 assert.ok(Math.abs(+((await a.exported('#download')).rows[0].score)-m.expected[1])<1e-12)
 const oldError=deferred(),previous=a.upload(oldError.file)
 await a.upload(file(simple(rows[1])));oldError.reject(Error('old fixture error'));await previous
 pendingSingle(a);assert.equal(a.element('#notice').className,'')
 const current=deferred(),now=a.upload(current.file);current.reject(Error('current fixture error'));await now
 pendingSingle(a);assert.equal(a.element('#download').hidden,true);assert.equal(a.element('#queueSave').disabled,true)
 a.edit('Amount','');invalidSingle(a)
 await a.upload(file(simple(rows[1])));invalidSingle(a)
 assert.ok(Math.abs(+((await a.exported('#download')).rows[0].score)-m.expected[1])<1e-12)
 assert.equal(a.formReads(),reads)
})

test('default threshold is exact while native rounded custom control requires explicit selection', async()=>{
 const a=await app()
 // Browser range sanitization reproduced here with a stub; Chromium test
 // checks the actual native value and boundary score/export transitions.
 a.element('#limit').value='0.199'
 assert.equal(a.element('#cut').textContent,'Sinov (aniq) · '+String(m.threshold))
 assert.equal(a.element('#apply-limit').disabled,false)
 a.element('#apply-limit').onclick()
 assert.equal(a.element('#cut').textContent,'Maxsus · 0.199')
 assert.equal(a.element('#slider-cut').textContent,'0.199')
 assert.equal(a.element('#apply-limit').disabled,true)
 const fixture=JSON.parse(read('./threshold_fixture.json'))
 await a.upload(file(simple({...fixture.row,Class:'1'})))
 const risk=await a.exported('#download'), queue=await a.exported('#queueSave')
 assert.equal(+risk.rows[0].score,fixture.score)
 assert.equal(+risk.rows[0].threshold,fixture.custom)
 assert.equal(risk.rows[0].review,'true')
 assert.equal(+queue.rows[0].threshold,fixture.custom)
 a.element('#restore').onclick()
 assert.equal(a.element('#cut').textContent,'Sinov (aniq) · '+String(m.threshold))
 assert.equal(a.element('#apply-limit').disabled,false)
 assert.equal(a.element('#queueSave').disabled,true)
 const reset=await a.exported('#download')
 assert.equal(+reset.rows[0].score,fixture.score)
 assert.equal(+reset.rows[0].threshold,m.threshold)
 assert.equal(reset.rows[0].review,'false')
})

test('risk export distinguishes threshold eligibility from actual capacity-limited queue',async()=>{
 const a=await app(),fixture=JSON.parse(read('./threshold_fixture.json'))
 const data=head+'\r\n'+pack(rows[0])+'\r\n\r\n'+pack({...fixture.row,Class:'1'})+'\r\n'+pack(rows[1])
 await a.upload(file(data));await threshold(a,.199)
 const cap=a.element('#capacity')
 const set=v=>{cap.valueAsNumber=v;cap.oninput()}
 set(1)
 let risk=(await a.exported('#download')).rows,queue=(await a.exported('#queueSave')).rows
 assert.deepEqual(Array.from(risk,r=>[r.row,r.review,r.queued,r.queue_priority,r.queue_capacity]),[['4','true','true','1','1'],['3','true','false','','1'],['1','false','false','','1']])
 assert.deepEqual(Array.from(queue,r=>[r.row,r.priority,r.queue_capacity]),[['4','1','1']])
 assert.match(a.element('#batch').innerHTML,/Navbatda · 1/)
 assert.match(a.element('#batch').innerHTML,/Chegaraga yetdi · sig‘madi/)
 const original=Array.from(risk,r=>[r.row,r.amount,r.score,r.label,r.review,r.threshold])
 set(2)
 risk=(await a.exported('#download')).rows;queue=(await a.exported('#queueSave')).rows
 assert.deepEqual(Array.from(queue,r=>[r.row,r.priority,r.queue_capacity]),[['4','1','2'],['3','2','2']])
 assert.deepEqual(Array.from(risk,r=>[r.row,r.amount,r.score,r.label,r.review,r.threshold]),original)
 assert.deepEqual(Array.from(risk,r=>[r.queued,r.queue_priority]),[['true','1'],['true','2'],['false','']])
 for(const invalid of [0,1.5,10001,NaN]){
  set(invalid)
  assert.equal(a.element('#queueSave').disabled,true)
  assert.equal(a.element('#verified').textContent,'')
  assert.match(a.element('#batch').innerHTML,/Navbat noma’lum/)
  risk=(await a.exported('#download')).rows
  assert.ok(risk.every(r=>r.queued===''&&r.queue_priority===''&&r.queue_capacity===''))
  assert.deepEqual(Array.from(risk,r=>[r.row,r.amount,r.score,r.label,r.review,r.threshold]),original)
 }
 set(1);a.element('#restore').onclick()
 risk=(await a.exported('#download')).rows
 assert.deepEqual(Array.from(risk,r=>[r.review,r.queued]),[['true','true'],['false','false'],['false','false']])
 await a.upload(file(m.cols.join(',')+'\r\n'+m.cols.map(k=>rows[1][k]).join(',')))
 risk=(await a.exported('#download')).rows
 assert.equal(risk[0].label,undefined);assert.equal(risk[0].queued,'true')
})

test('exact tied boundary warning and CSV receipt follow real queue and upload lifecycle',async()=>{
 const a=await app(),cap=a.element('#capacity'),warning=a.element('#boundary-tie')
 const set=v=>{cap.valueAsNumber=v;cap.oninput()}
 const fixture=(first,second)=>head+'\r\n'+pack({...rows[1],Class:first})+'\r\n\r\n'+pack({...rows[1],Class:second})+'\r\n'+pack({...rows[0],Class:1})
 set(1);await a.upload(file(fixture(0,1)))
 assert.match(warning.textContent,/aynan teng 2 ta ball.*1 ta joy/)
 assert.match(a.element('#verified').textContent,/Precision 0%/)
 const before=(await a.exported('#download')).rows
 let queue=(await a.exported('#queueSave')).rows
 assert.equal(queue[0].row,'1')
 assert.deepEqual(Array.from(before,r=>[r.queue_boundary_tied,r.queue_boundary_candidates,r.queue_boundary_slots,r.queue_boundary_score]),Array.from(before,()=>['true','2','1',before[0].score]))
 assert.equal(queue[0].queue_boundary_tied,'true')
 await a.upload(null);assert.match(warning.textContent,/aynan teng/)
 await a.upload(file(fixture(1,0)))
 const after=(await a.exported('#download')).rows
 assert.deepEqual(Array.from(before,r=>[r.row,r.score,r.review,r.queued]),Array.from(after,r=>[r.row,r.score,r.review,r.queued]))
 assert.match(a.element('#verified').textContent,/Precision 100%/)
 set(2);assert.equal(warning.textContent,'')
 assert.ok((await a.exported('#download')).rows.every(r=>r.queue_boundary_tied==='false'&&r.queue_boundary_score===''&&r.queue_boundary_candidates===''&&r.queue_boundary_slots===''))
 set(NaN);assert.equal(warning.textContent,'')
 assert.ok((await a.exported('#download')).rows.every(r=>r.queue_boundary_tied===''&&r.queue_boundary_score===''&&r.queue_boundary_candidates===''&&r.queue_boundary_slots===''))
 set(1);assert.match(warning.textContent,/aynan teng/)
 const stale=deferred(),pending=a.upload(stale.file);assert.equal(warning.textContent,'')
 await a.upload(file(simple(rows[1])));stale.resolve(fixture(1,0));await pending
 assert.equal(warning.textContent,'')
 await a.upload(file(fixture(1,'')));assert.equal(warning.textContent,'')
 assert.equal(a.element('#download').hidden,true)
 const unlabel=m.cols.join(',')+'\r\n'+[rows[1],rows[1]].map(r=>m.cols.map(k=>r[k]).join(',')).join('\r\n')
 await a.upload(file(unlabel));assert.match(warning.textContent,/aynan teng/)
 assert.equal(a.element('#verified').textContent,'')
})
