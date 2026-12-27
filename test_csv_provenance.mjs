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
const triage=await import(triageURL), {readCSV}=await import(toolsURL)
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
 const element=id=>{
  if(!els.has(id))els.set(id,{id,hidden:false,disabled:false,innerHTML:'',textContent:'',className:'',value:'',tagName:'DIV',insertAdjacentHTML(){}})
  return els.get(id)
 }
 const form=element('#tx');form.elements=files;form.checkValidity=()=>true
 const cap=element('#capacity');cap.checkValidity=()=>true;cap.valueAsNumber=100
 const slider=element('#limit');slider.value=String(m.threshold)
 globalThis.document={querySelector:element,createElement:()=>({click(){downloads.push({name:this.download,blob:blobs.get(this.href)})}})}
 globalThis.FormData=class{constructor(f){return Object.entries(f.elements).map(([k,v])=>[k,v.value])}}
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
  return {name:result.name,rows:Papa.parse(text,{header:true,skipEmptyLines:true}).data}
 }
 return {element,upload,exported}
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
