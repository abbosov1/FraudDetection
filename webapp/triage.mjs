import {score} from './tools.js'

// Class is optional ground truth for historical review only. Never score it.
export function inputs(model, row) {
  return model.cols.map((key,i)=>{
    const value=Number(row[key])
    if(!String(row[key]??'').trim() || !Number.isFinite(value) ||
      (key==='Amount' && (value<0 || value>1e9))) throw Error(key+' qiymatini tekshiring')
    return ((key==='Amount'?Math.log1p(value):value)-model.mean[i])/model.sd[i]
  })
}
export const predict=(model,x)=>1/(1+Math.exp(-score(model,x)))

export function rankRows(model,rows,recordNumbers=rows.map((_,i)=>i+1)) {
  if(!Array.isArray(recordNumbers) || recordNumbers.length!==rows.length ||
    !rows.every((_,i)=>Number.isSafeInteger(recordNumbers[i])&&recordNumbers[i]>0&&(!i||recordNumbers[i]>recordNumbers[i-1])))
    throw Error('CSV qator raqamlari mos kelmaydi')
  const labeled=rows.some(r=>Object.hasOwn(r,'Class'))
  return rows.map((r,i)=>{
    try {
      const label=String(r.Class??'').trim()
      if(labeled && !['0','1'].includes(label)) throw Error('Class ustunida 0 yoki 1 kerak')
      const result={row:recordNumbers[i],amount:+r.Amount,score:predict(model,inputs(model,r))}
      if(labeled) result.label=Number(label)
      return result
    } catch(error) {throw Error(recordNumbers[i]+'-qator · '+error.message)}
  }).sort((a,b)=>b.score-a.score || a.row-b.row)
}

export function review(ranked,cut,capacity) {
  const hits=ranked.filter(row=>row.score>=cut)
  const take=hits.slice(0,capacity)
  if(!ranked.length || ranked[0].label===undefined) return {hits,take}
  const positives=ranked.reduce((sum,row)=>sum+row.label,0)
  const found=take.reduce((sum,row)=>sum+row.label,0)
  return {hits,take,metrics:{found,positives,missed:positives-found,
    falseAlarms:take.length-found,precision:take.length?found/take.length:null,
    recall:positives?found/positives:null}}
}
