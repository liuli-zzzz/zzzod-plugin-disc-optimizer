import type { DiscData as Card, FastOptimizationRequest } from '../types/precomputed'
import { arrange, fitsFour, indexPicks, pairSlots, type SlotPick } from './arrange'
import { FastEvaluator } from './evaluator'
import { TopBuilds } from './ranking'
import { createPropArray } from '../types/property-index'

export interface Shortlist {
  four:string[]
  two:string[]
  current?:string[]
  suggested?:string[]
}

const byValue=(a:SlotPick<Card>,b:SlotPick<Card>)=>
  b.value-a.value || (a.id<b.id?-1:a.id>b.id?1:0)
const blank=(d:Card):Card=>({...d,setIdx:-1,setId:'',stats:createPropArray(),
  sparseStatsIdx:undefined,sparseStatsVal:undefined,isTargetSet:false})

/**
 * Capped, deterministic candidates. Additive estimates only propose layouts.
 * Every published score is from the complete six-disc evaluator.
 */
export function quickSearch(request:FastOptimizationRequest) {
  const start=performance.now()
  const {precomputed:p,quick:hints={four:[],two:[]}}=request
  if(request.totalWorkers!==1 || request.workerId!==0)throw Error('快速比较只需一个计算线程')
  const slots=p.discsBySlot
  if(slots.length!==6 || slots.some(s=>!s.length))throw Error('需要六个有盘的盘位')
  const ids=new Map(slots.flat().map((d,i)=>[d,i]))
  const ev=new FastEvaluator(p)
  const top=new TopBuilds(request.topN)
  const seen=new Set<string>()
  let valid=0
  function offer(cards:Card[]) {
    const key=cards.map(d=>ids.get(d)).join(',')
    if(seen.has(key))return
    seen.add(key)
    const score=ev.calculateDamage(cards)
    if(score!==null) {
      top.offer(score,cards)
      valid++
    }
  }
  function resolve(row?:string[]) {
    if(row?.length!==6)return
    const chosen=slots.map((slot,i)=>slot.find(d=>d.id===row[i]))
    if(chosen.every((d):d is Card=>!!d))return chosen
  }
  for(const candidate of [hints.current,hints.suggested]){
    const cards=resolve(candidate)
    if(cards)offer(cards)
  }
  const context=blank(slots[0][0])
  const neighbors=slots.map(()=>new Set<Card>())
  const replacements=pairSlots.map(()=>new Map<string,Card[]>())
  for(let pass=0;pass<2;pass++) {
    // Estimate once at bare panel and once around a plausible equipped panel.
    // The artificial context has no set ID and is never a selectable disc.
    const base=ev.calculateDamage([context])!
    const ranked=slots.map(row=>row.map(item=>({
      item,id:item.id,setId:item.setId,value:ev.calculateDamage([context,item])!-base,
    })).sort(byValue))
    const groups=indexPicks(ranked)
    const bonuses=new Map<string,number[]>()
    for(const [id,representatives] of groups) {
      const d=representatives.find(Boolean)!
      const sample={...blank(d.item),setIdx:d.item.setIdx,setId:id}
      const two=ev.calculateDamage([context,sample,sample])!-base
      const four=ev.calculateDamage([context,sample,sample,sample,sample])!-base
      bonuses.set(id,[0,0,two,two,four,four,four])
      representatives.forEach(({item},i)=>neighbors[i].add(item))
    }
    const bonus=(id:string,n:number)=>bonuses.get(id)![n]
    const plan=arrange(groups,p,bonus)
    if(!plan)break
    offer(plan)
    // Try the pair-heavy alternative even when four pieces are allowed.
    if(!p.targetSetId&&!p.allowedFour?.length&&(!p.pattern||p.pattern==='any'||p.pattern==='noFour')) {
      const pairs=arrange(groups,{...p,pattern:'threePairs'},bonus)
      if(pairs)offer(pairs)
    }
    const loose=ranked.map(row=>row[0].item)
    offer(loose)
    ranked.forEach((row,i)=>row.slice(0,12).forEach(({item})=>neighbors[i].add(item)))
    // Fifteen placements of the spare two slots, independent of warehouse size.
    // All wearable fours compete. Guides supply extra pairs, never a popularity filter.
    pairSlots.forEach(([a,b],index)=>{
      const pairs=groups.filter(([,g])=>g[a]&&g[b]).map(([id,g])=>({
        id,cards:[g[a].item,g[b].item],value:g[a].value+g[b].value+bonus(id,2),
      })).sort((x,y)=>y.value-x.value)
      const available=p.requiredPairs?.length?pairs.filter(row=>p.requiredPairs!.includes(row.id)):pairs
      for(const pair of [...available.slice(0,4),...pairs.filter(v=>hints.two.includes(v.id))])
        replacements[index].set(pair.cards.map(d=>ids.get(d)).join(','),pair.cards)
      for(const [id,g] of groups) {
        if(!fitsFour(id,p))continue
        if(!slots.every((_,i)=>i===a||i===b||g[i]))continue
        const cards=slots.map((_,i)=>i===a||i===b?loose[i]:g[i].item)
        if(!p.requiredPairs?.length&&p.pattern!=='fourTwo')offer(cards)
        let taken=0
        const focus=hints.four.includes(id)||id===p.targetSetId
        for(const pair of available) {
          if(pair.id===id)continue
          if(taken++>=3 && !(focus && hints.two.includes(pair.id)))continue
          cards[a]=pair.cards[0]
          cards[b]=pair.cards[1]
          offer(cards)
        }
      }
    })
    if(pass===0) {
      for(const card of plan)for(let i=0;i<context.stats.length;i++)context.stats[i]+=card.stats[i]
    }
  }
  // Two local improvement passes. Whole-pair moves can cross set thresholds.
  const refined=new Set<string>()
  for(let round=0;round<2;round++) {
    const leaders=top.results(row=>ev.createFullResult(row)).slice(0,8)
    for(const leader of leaders) {
      const cards=resolve(leader.discIds)!
      const key=cards.map(d=>ids.get(d)).join(',')
      if(refined.has(key))continue
      refined.add(key)
      for(let i=0;i<6;i++) {
        const old=cards[i]
        for(const d of neighbors[i]) {
          if(d===old)continue
          cards[i]=d
          offer(cards)
        }
        cards[i]=old
      }
      pairSlots.forEach(([a,b],i)=>{
        const x=cards[a],y=cards[b]
        for(const [u,v] of replacements[i].values()){
          cards[a]=u
          cards[b]=v
          offer(cards)
        }
        cards[a]=x
        cards[b]=y
      })
    }
  }
  const builds=top.results(row=>ev.createFullResult(row))
  const timeMs=performance.now()-start
  return {type:'result' as const,builds,stats:{valid,totalProcessed:seen.size,
    prunedCount:0,bounded:0,timeMs,averageSpeed:seen.size*1000/Math.max(.001,timeMs)}}
}
