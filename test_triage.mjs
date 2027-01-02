import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {rankRows,review,queueBoundary} from './webapp/triage.mjs'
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

test('tie boundary is exact, capacity-only, and independent of labels',()=>{
 const ranked=[{score:.99,label:1},{score:.9,label:0},{score:.9,label:1},{score:.9,label:0},{score:.8,label:1}]
 function run(cut,cap){const {hits,take}=review(ranked,cut,cap);return queueBoundary(hits,take)}
 assert.deepEqual(run(.8,2),{score:.9,candidates:3,slots:1})
 assert.deepEqual(run(.8,3),{score:.9,candidates:3,slots:2})
 for(const [cut,cap] of [[.8,0],[1,1],[.8,1],[.8,4],[.8,5],[.95,2]])assert.equal(run(cut,cap),null)
 const same=[{score:.9},{score:.9},{score:.9}]
 assert.deepEqual(queueBoundary(same,same.slice(0,2)),{score:.9,candidates:3,slots:2})
 const near=[{score:.900001},{score:.900000}]
 assert.equal(queueBoundary(near,near.slice(0,1)),null)
 const a=rankRows(m,[{...rows[1],Class:0},{...rows[1],Class:1},{...rows[0],Class:1}])
 const b=rankRows(m,[{...rows[1],Class:1},{...rows[1],Class:0},{...rows[0],Class:1}])
 for(const r of [a,b]){
   const one=review(r,m.threshold,1),two=review(r,m.threshold,2)
   assert.deepEqual(queueBoundary(one.hits,one.take),{score:r[0].score,candidates:2,slots:1})
   assert.equal(queueBoundary(two.hits,two.take),null)
 }
 assert.deepEqual(a.map(r=>r.score),b.map(r=>r.score))
 assert.equal(review(a,m.threshold,1).metrics.precision,0)
 assert.equal(review(b,m.threshold,1).metrics.precision,1)
 assert.equal(review(a,m.threshold,2).metrics.recall,review(b,m.threshold,2).metrics.recall)
})
