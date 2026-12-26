import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {rankRows,review} from './webapp/triage.mjs'
const m=JSON.parse(readFileSync(new URL('./webapp/model.json',import.meta.url)))
const rows=m.examples.map(x=>Object.fromEntries(m.cols.map((k,i)=>[k,x[i]])))
test('Browser matches both exported Python reference scores',()=>{
  const ranked=rankRows(m,rows)
  for (const r of ranked) assert.ok(Math.abs(m.expected[r.row-1]-r.score)<1e-12)
  assert.equal(review(ranked,m.threshold,5).metrics,undefined)
})
test('Labels do not affect rank, missing and invalid labels are rejected',()=>{
  const labeled=rows.map((r,i)=>({...r,Class:1-i}))
  assert.deepEqual(rankRows(m,labeled).map(x=>x.score),rankRows(m,rows).map(x=>x.score))
  assert.throws(()=>rankRows(m,[labeled[0],rows[1]]))
  assert.throws(()=>rankRows(m,[{...rows[0],Class:'1.5'}]))
  assert.throws(()=>rankRows(m,[{...rows[0],Amount:-2}]))
})
test('Both the threshold and review capacity affect measured recall',()=>{
  const ranked=[{score:.9,label:0},{score:.8,label:1},{score:.7,label:1}]
  assert.deepEqual(review(ranked,.7,2).metrics,{found:1,positives:2,falseAlarms:1,missed:1,precision:.5,recall:.5})
  assert.equal(review(ranked,.81,3).metrics.recall,0)
  assert.equal(review(ranked,1,2).metrics.precision,null)
  assert.equal(review(ranked.slice(0,1),0,2).metrics.recall,null)
})
