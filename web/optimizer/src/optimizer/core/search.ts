import type { DiscData, FastOptimizationRequest } from '../types/precomputed'
import { FastEvaluator } from './evaluator'
import { UpperBounds,canBound } from './bounds'
import { TopBuilds } from './ranking'

export interface SearchProgress {
  type:'progress'
  processedCount:number
  totalCombinations:number
  prunedCount:number
  currentBest:null
  speed:number
  estimatedTimeRemaining:number
}

/** The same exact search runs in the browser Worker and the headless audit. */
export function search(request:FastOptimizationRequest,onProgress?:(event:SearchProgress)=>void) {
  const start=performance.now()
  const {precomputed:p,topN,workerId,totalWorkers}=request
  if(!Number.isSafeInteger(totalWorkers)||!Number.isSafeInteger(workerId)||workerId<0||workerId>=totalWorkers)
    throw Error('无效的搜索分片')
  const slots=p.discsBySlot
  if(slots.length!==6 || slots.some(s=>s.length===0))throw Error('没有可用的驱动盘组合，检查空盘位和固定条件')
  const order=[0,1,2,3,4,5].sort((i,j)=>slots[i].length-slots[j].length)
  if(totalWorkers>1) order.unshift(order.pop()!)
  const groups=order.map(i=>slots[i])
  const size=groups[0].length
  groups[0]=groups[0].slice(Math.floor(size*workerId/totalWorkers),Math.floor(size*(workerId+1)/totalWorkers))
  const suffix=[1,1,1,1,1,1,1]
  const possible=[0,0,0,0,0,0,0]
  for (let i=5;i>=0;i--) {
    suffix[i]=suffix[i+1]*groups[i].length
    possible[i]=possible[i+1]+Number(groups[i].some(d=>d.setId===p.targetSetId))
  }
  const total=suffix[0]
  if(!Number.isSafeInteger(total)) throw Error('组合数超出精确计数范围，请先限定主属性或固定盘位')
  const constrain=request.prune!==false && !!p.targetSetId
  const evaluator=new FastEvaluator(p)
  const top=new TopBuilds(topN)
  const bound=request.prune!==false && (request.bound??total>200000) && canBound(p)
    ? new UpperBounds(p,groups) : undefined
  let bounded=0
  const current:DiscData[]=new Array(6)
  let processed=0, pruned=0, valid=0, last=start
  const interval=Math.max(1024,request.progressInterval||10000)
  let next=interval
  function report(done=false) {
    const count=processed+pruned
    next=count+interval
    const now=performance.now()
    if(!done && now-last<120) return
    last=now
    const speed=count*1000/Math.max(now-start,.001)
    onProgress?.({type:'progress',processedCount:count,totalCombinations:total,currentBest:null,
      speed,estimatedTimeRemaining:speed?(total-count)/speed:0,prunedCount:pruned})
  }
  function visit(depth:number,matched:number) {
    const group=groups[depth],slot=order[depth], child=depth+1
    for(let i=0;i<group.length;i++) {
      const card=group[i]
      const n=matched+Number(card.setId===p.targetSetId)
      if(constrain && n+possible[child]<4) {
        pruned+=suffix[child]
      } else {
        current[slot]=card
        evaluator.pushDiscIncremental(card)
        if(depth===5) {
          const damage=evaluator.score()
          if (damage!==null) {
            top.offer(damage,current)
            valid++
          }
          processed++
        } else if(bound && suffix[child]>=3 && evaluator.below(bound,top.cutoff)) {
          pruned+=suffix[child]
          bounded+=suffix[child]
        } else visit(child,n)
        evaluator.popDiscIncremental(card)
      }
      if(onProgress && processed+pruned>=next) report()
    }
  }
  visit(0,0)
  const builds=top.results(discs=>evaluator.createFullResult(discs))
  report(true)
  const timeMs=performance.now()-start
  return {type:'result' as const, builds,
    stats:{totalProcessed:processed,prunedCount:pruned,bounded,valid,timeMs,
      averageSpeed:processed*1000/Math.max(.001,timeMs)}}
}
