import { PROP_IDX as P,createPropArray } from '../types/property-index'
import type { PrecomputedData, DiscData, SparseDelta } from '../types/precomputed'
import { Panel, compileEffect, pack, add, type SetEffect } from './panel'
import { Combat } from './combat'

/**
 * Only use an upper bound for a monotone objective. A negative conversion,
 * unknown contribution, or buildup window falls back to exact enumeration.
 * A future scoring rule needs an explicit monotonicity review here.
 */
export function canBound(p:PrecomputedData) {
  const f=p.fixedMultipliers
  if(p.specialAnomalyConfig || p.skillsParams.some(s=>s.anomalyBuildup!==0 || !(s.ratio>=0)))return false
  if(p.conversionBuffs.some(c=>!(c.ratio>=0) || (c.maxValue!=null && !(c.maxValue>=0))))return false
  const resist=(i:number)=>i===P.ANOM_BUILDUP_RES_||i===P.ELECTRIC_ANOM_BUILDUP_RES_
  // Only fixed, exactly enumerated effects may reduce resistance. Optimistic
  // maxima on discs and two-piece bonuses must never discard a negative value.
  if(p.grace&&p.conversionBuffs.some(c=>resist(c.toPropIdx)))return false
  const positive=(a:Float64Array)=>a.every((n,i)=>Number.isFinite(n)&&(p.grace&&resist(i)?n===0:n>=0))
  const fixed=(a:Float64Array)=>a.every((n,i)=>Number.isFinite(n)&&(p.grace&&resist(i)?n<=0:n>=0))
  if(![f.distanceMult,f.defenseParams.levelBase,f.defenseParams.enemyDef,1+f.stunVulnerability,
       1+f.baseDmgTakenInc].every(n=>n>=0 && Number.isFinite(n)))return false
  if(![p.mergedStats,p.targetSetTwoPiece,...Object.values(p.otherSetTwoPiece)].every(positive))return false
  if(![p.mergedBuff,p.targetSetFourPieceBuff,...Object.values(p.autoFourPiece??{})].every(fixed))return false
  return p.discsBySlot.every(slot=>slot.every(d=>positive(d.stats)))
}

function maximize(a:Float64Array,b:Float64Array) {
  for(let j=0;j<a.length;j++)a[j]=Math.max(a[j],b[j])
}

function sum(a:Float64Array,b:Float64Array) {
  const result=a.slice()
  for(let j=0;j<a.length;j++)result[j]+=b[j]
  return result
}

// Each cell is an element-wise upper envelope, not a build. It can combine
// the attack of one disc with the crit damage of another. When a four-piece
// set is required, impossible choices of its remaining slots are excluded.
function envelopes(groups:DiscData[][],target:string) {
  const table:(Float64Array|undefined)[][]=Array.from({length:7},()=>[])
  table[6][0]=createPropArray()
  for(let depth=5;depth>=0;depth--) {
    for (const match of [false,true]) {
      if(!target && match) continue
      const cards=groups[depth].filter(s=>(!!target && s.setId===target)===match)
      if(!cards.length)continue
      const best=createPropArray()
      for(const card of cards)maximize(best,card.stats)
      for(let needed=0;needed<=(target?4:0);needed++) {
        const rest=table[depth+1][Math.max(0,needed-Number(match))]
        if(!rest)continue
        const dest=table[depth][needed]??=createPropArray()
        maximize(dest,sum(rest,best))
      }
    }
  }
  return table.map(row=>row.map(cell=>cell&&pack(cell)))
}

export class UpperBounds {
  private readonly panel:Panel
  private readonly combat:Combat
  private readonly suffix:ReturnType<typeof envelopes>
  private readonly future:Uint8Array[]=[]
  private readonly effects:(SetEffect|undefined)[]=[]
  private readonly none:SetEffect
  private readonly pairs:(SparseDelta|undefined)[]=[]
  private readonly bestPair=createPropArray()
  private readonly upper=createPropArray()
  private readonly target:number
  private readonly ids:string[]=[]
  private readonly canSkipFour:boolean

  constructor(private readonly p:PrecomputedData,groups:DiscData[][]) {
    this.suffix=envelopes(groups,p.targetSetId)
    this.combat=new Combat(p)
    this.panel=new Panel(p)
    this.none=compileEffect(p,'')
    this.canSkipFour=!p.targetSetId && !p.allowedFour?.length && p.pattern!=='fourTwo'
    for(const slot of groups)for(const d of slot)this.ids[d.setIdx]=d.setId
    this.target=this.ids.indexOf(p.targetSetId)
    for(let i=0;i<this.ids.length;i++) {
      const id=this.ids[i]
      if(!id)continue
      const two=i===this.target?p.targetSetTwoPiece:p.otherSetTwoPiece[id]
      if(two) this.pairs[i]=pack(two)
      const four=i===this.target?p.targetSetFourPieceBuff:p.autoFourPiece?.[id]
      if(four)this.effects[i]=compileEffect(p,id,four)
    }
    this.future[6]=new Uint8Array(this.ids.length)
    for(let depth=5;depth>=0;depth--) {
      const row=this.future[depth]=this.future[depth+1].slice()
      const possible=new Set(groups[depth].map(s=>s.setIdx))
      for(const idx of possible)row[idx]++
    }
  }

  /** Never prune a tie. Leave margin for summation order and 1e-7 score buckets. */
  below(frame:Float64Array,counts:Uint8Array,depth:number,cutoff:number):boolean {
    if(!Number.isFinite(cutoff))return false
    const {target:t,p,upper:a}=this
    const needed=t<0?0:Math.max(0,4-counts[t])
    const extra=this.suffix[depth][needed]
    if(!extra)return true
    a.set(frame)
    add(a,extra)
    const future=this.future[depth]
    const margin=1e-6+Math.abs(cutoff)*1e-11
    this.bestPair.fill(0)
    let otherPair=false
    for(let i=0;i<future.length;i++) {
      const two=this.pairs[i]
      if(i!==t && counts[i]>=2)otherPair=true
      if(!two || counts[i]>=2 || counts[i]+future[i]<2)continue
      if(t<0 || i===t) add(a,two)
      else {
        // At most one other pair can coexist with a specified four-piece.
        for(let j=0;j<two.idx.length;j++) {
          const k=two.idx[j]
          this.bestPair[k]=Math.max(this.bestPair[k],two.val[j])
        }
      }
    }
    if(t>=0 && !otherPair)for(let i=0;i<a.length;i++)a[i]+=this.bestPair[i]
    if(t>=0)return this.value(a,this.effects[t]??this.none)<cutoff-margin
    if(this.canSkipFour && this.value(a,this.none)>=cutoff-margin)return false
    for(let i=0;i<future.length;i++) {
      if(counts[i]+future[i]<4)continue
      if(p.allowedFour?.length && !p.allowedFour.includes(this.ids[i]))continue
      if(this.value(a,this.effects[i]??this.none)>=cutoff-margin)return false
    }
    return true
  }

  private value(a:Float64Array,effect:SetEffect) {
    const n=this.combat.score(this.panel.evaluate(a,effect),false,effect.id)
    return Number.isFinite(n)?n:Infinity
  }
}
