import { createPropArray } from '../types/property-index'
import type { DiscData, PrecomputedData, OptimizationBuildResult, SparseDelta } from '../types/precomputed'
import { add, pack, compileEffect, Panel, type SetEffect } from './panel'
import { Combat } from './combat'
import type { UpperBounds } from './bounds'

/** One immutable input, one scratch space per search. No Vue or worker dependency. */
export class FastEvaluator {
  private readonly panel:Panel
  private readonly combat:Combat
  private readonly none:SetEffect
  private readonly effects:SetEffect[]=[]
  private readonly ids:string[]=[]
  private readonly pairs:(SparseDelta|undefined)[]=[]
  private readonly cards:DiscData[]=[]
  private readonly counts:Uint8Array
  private readonly frames=Array.from({length:7},()=>createPropArray())
  private depth=0
  private four=-1
  private pairCount=0
  private evaluated=false

  constructor(private readonly p:PrecomputedData) {
    this.panel=new Panel(p)
    this.combat=new Combat(p)
    this.frames[0].set(p.mergedStats)
    this.none=compileEffect(p,'')
    for (const slot of p.discsBySlot) for (const card of slot) {
      const i=card.setIdx, id=card.setId
      if (i<0) continue
      if(this.ids[i]!=null) {
        if(this.ids[i]!==id) throw Error('套装序号冲突')
        continue
      }
      this.ids[i]=id
      const target=id===p.targetSetId
      const two=target?p.targetSetTwoPiece:p.otherSetTwoPiece[id]
      const four=target?p.targetSetFourPieceBuff:p.autoFourPiece?.[id]
      if(two) this.pairs[i]=pack(two)
      if(four) this.effects[i]=compileEffect(p,id,four)
    }
    this.counts=new Uint8Array(this.ids.length)
  }

  beginIncrementalSearch() {
    this.depth=0
    this.counts.fill(0)
    this.four=-1
    this.pairCount=0
    this.evaluated=false
  }

  // Copies only 100 numbers per level. Pop is a pointer change, so repeated
  // visits to a threshold never inherit rounding errors from earlier siblings.
  pushDiscIncremental(card:DiscData) {
    this.evaluated=false
    const prev=this.frames[this.depth]
    this.cards[this.depth++]=card
    const next=this.frames[this.depth]
    next.set(prev)
    const idx=card.sparseStatsIdx, val=card.sparseStatsVal
    if(idx && val) {
      for(let j=0;j<idx.length;j++) next[idx[j]]+=val[j]
    } else {
      for(let j=0;j<next.length;j++) next[j]+=card.stats[j]
    }
    const i=card.setIdx
    if(i<0) return false
    const n=++this.counts[i]
    if(n===4) this.four=i
    if(n!==2) return false
    this.pairCount++
    const pair=this.pairs[i]
    if(pair) add(next,pair)
    return true
  }

  popDiscIncremental(card:DiscData) {
    this.evaluated=false
    if(!this.depth) throw Error('没有可撤销的驱动盘')
    if(this.cards[this.depth-1]!==card) {
      // A caller may swap a single slot without unwinding the later slots.
      const remaining=this.cards.slice(0,this.depth)
      const i=remaining.indexOf(card)
      if(i<0) throw Error('撤销的驱动盘未加入')
      remaining.splice(i,1)
      const old=this.pairCount
      this.beginIncrementalSearch()
      for(const c of remaining)this.pushDiscIncremental(c)
      return old!==this.pairCount
    }
    this.depth--
    const i=card.setIdx
    if(i<0) return false
    const n=--this.counts[i]
    if(n===3) this.four=-1
    if(n===1) this.pairCount--
    return n===1
  }

  below(bound:UpperBounds,cutoff:number) {
    return bound.below(this.frames[this.depth],this.counts,this.depth,cutoff)
  }

  private eligible() {
    const p=this.p,id=this.four<0?'':this.ids[this.four]
    if(p.targetSetId && p.targetSetId!==id) return false
    if(p.pattern==='threePairs' && this.pairCount!==3) return false
    if(p.pattern==='noFour' && this.four>=0) return false
    if(p.pattern==='fourTwo' && (this.four<0 || this.pairCount!==2)) return false
    if(p.allowedFour?.length && !p.allowedFour.includes(id))return false
    if(p.requiredPairs?.length) {
      for(const required of p.requiredPairs) {
        if(required!==id && this.counts[this.ids.indexOf(required)]>=2) return true
      }
      return false
    }
    return true
  }

  /** Hot loop. Includes resistance and every other zone, also for mixed-element skills. */
  score(detail=false):number|null {
    if (this.depth===6 && !this.eligible()) return null
    const effect=this.four<0 ? this.none : (this.effects[this.four]??this.none)
    this.evaluated=true
    return this.combat.score(this.panel.evaluate(this.frames[this.depth],effect),detail,effect.id)
  }

  private load(discs:DiscData[]) {
    this.beginIncrementalSearch()
    for(const d of discs)this.pushDiscIncremental(d)
  }

  calculateDamage(discs:DiscData[]) {
    this.load(discs)
    return this.score()
  }

  calculateDamageWithMultipliers(discs:DiscData[]) {
    this.load(discs)
    const damage=this.score(true)
    if(damage===null)return null
    const m=this.combat.detail(this.panel.stats).multipliers
    return {damage,multipliers:[this.panel.combat.atk,0,m.anomalyProfMult,m.accumulationZone,m.critZone,m.dmgBonus],
      snapshots:this.panel.snapshots()}
  }

  createFullResult(discs:DiscData[],_heapDamage=0,_heapMultipliers:number[]=[]):OptimizationBuildResult {
    if(discs.length!==6) throw Error('明细需要六个盘位，空位需显式占位')
    this.load(discs)
    const damage=this.score(true)
    if(damage===null)throw Error('这组盘不满足当前套装约束')
    if(!Number.isFinite(damage))throw Error('无法计算该组伤害，请检查数据')
    const fourPieceSet=this.four<0 ? null : this.ids[this.four]
    return {damage,discIds:discs.map(d=>d.id) as OptimizationBuildResult['discIds'],
      finalStats:this.panel.stats.slice(),snapshots:this.panel.snapshots(),
      ...this.combat.detail(this.panel.stats),actualTwoPieceStats:this.getDynamicTwoPieceBuffer(),
      setInfo:{fourPieceSet,twoPieceSets:this.getTwoPieceStats().map(x=>this.ids[x.setIdx])}}
  }

  getFixedMultipliersSnapshot(){return {...this.combat.factors}}
  getAccumulatorSnapshot(){return this.frames[this.depth].slice()}
  getEvalBufferSnapshot(){
    if(this.evaluated)return this.panel.stats.slice()
    const a=this.getAccumulatorSnapshot()
    add(a,(this.four<0 ? this.none : (this.effects[this.four]??this.none)).delta)
    return a
  }
  restoreEvalBuffer(){this.evaluated=false}
  getTwoPieceStats(){
    const result:{setIdx:number;count:number}[]=[]
    for(let i=0;i<this.counts.length;i++)if(this.counts[i]>=2 && i!==this.four)
      result.push({setIdx:i,count:this.counts[i]})
    return result
  }
  getDynamicTwoPieceBuffer(){
    const a=createPropArray()
    for(let i=0;i<this.counts.length;i++){
      const pair=this.pairs[i]
      if(this.counts[i]>=2 && pair)add(a,pair)
    }
    return a
  }
}
