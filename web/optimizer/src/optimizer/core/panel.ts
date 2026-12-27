import { PROP_IDX as P, createPropArray } from '../types/property-index'
import type { PrecomputedData, SparseDelta } from '../types/precomputed'
import { initialConversion } from './sharp'
import { converted,scaleInitial } from './combat-math'
import { applyThresholds, type SetContext } from './set-rules'

export function pack(a:Float64Array):SparseDelta {
  const keys:number[]=[]
  for(let i=0;i<a.length;i++)if(a[i]!==0) keys.push(i)
  return {idx:Int16Array.from(keys),val:Float64Array.from(keys,i=>a[i])}
}

export function add(a:Float64Array,d:SparseDelta) {
  for(let i=0;i<d.idx.length;i++) a[d.idx[i]]+=d.val[i]
}

export type SetEffect = {
  id:string
  context?:SetContext
  /** Combat-only percentages multiply the initial panel, not the base white stat. */
  buff:Float64Array
  delta:SparseDelta
}

export function compileEffect(p:PrecomputedData,id:string,extra?:Float64Array):SetEffect {
  const buff=p.mergedBuff.slice()
  if(extra) add(buff,pack(extra))
  const context=id && p.setContext
    ? {...p.setContext,window:p.setWindows?.[id] ?? (id===p.targetSetId?p.setContext.window:undefined)}
    : p.setContext
  return {id,context,buff,delta:pack(buff)}
}

const baseSnapshot=()=>({atk:0,hp:0,def:0,impact:0,mastery:0,crit:0,cd:0,prof:0})

/** Per-search scratch. No rollback relies on subtracting floats. */
export class Panel {
  readonly stats=createPropArray()
  readonly initial=baseSnapshot()
  readonly combat=baseSnapshot()
  private readonly source=createPropArray()
  private readonly sheer:boolean

  constructor(private readonly p:PrecomputedData) {
    this.sheer=p.skillsParams.some(s=>s.isMingpo || s.isPenetration)
  }

  evaluate(base:Float64Array,effect:SetEffect) {
    const a=this.stats, x=this.initial, y=this.combat, b=effect.buff
    x.atk=base[P.ATK_BASE]*(1+base[P.ATK_])+base[P.ATK]
    x.hp=base[P.HP_BASE]*(1+base[P.HP_])+base[P.HP]
    x.def=base[P.DEF_BASE]*(1+base[P.DEF_])+base[P.DEF]
    x.impact=base[P.IMPACT]*(1+base[P.IMPACT_])
    x.mastery=scaleInitial(base[P.ANOM_MAS],base[P.ANOM_MAS_BASE],base[P.ANOM_MAS_])
    x.prof=base[P.ANOM_PROF]
    x.crit=base[P.CRIT_]
    x.cd=base[P.CRIT_DMG_]

    a.set(base)
    if(this.p.sharp) a[P.CRIT_]+=initialConversion(x.cd,this.p.sharp)
    add(a,effect.delta)
    a[P.ATK]=y.atk=x.atk*(1+b[P.ATK_])+b[P.ATK]
    a[P.HP]=y.hp=x.hp*(1+b[P.HP_])+b[P.HP]
    a[P.DEF]=y.def=x.def*(1+b[P.DEF_])+b[P.DEF]
    a[P.IMPACT]=y.impact=x.impact*(1+b[P.IMPACT_])+b[P.IMPACT]
    a[P.ANOM_MAS]=y.mastery=x.mastery*(1+b[P.ANOM_MAS_])+b[P.ANOM_MAS]
    a[P.ENER_REGEN]=scaleInitial(base[P.ENER_REGEN],base[P.BASE_ENER_REGEN],base[P.ENER_REGEN_])*
      (1+b[P.ENER_REGEN_])+b[P.ENER_REGEN]
    if (effect.id) applyThresholds(effect.id,effect.context,x.def,a)
    y.crit=a[P.CRIT_]
    y.cd=a[P.CRIT_DMG_]
    y.prof=a[P.ANOM_PROF]
    if (this.sheer) a[P.SHEER_FORCE]+=y.hp*.1+y.atk*.3
    const list=this.p.conversionBuffs
    if (list.length>0) {
      this.source.set(a)
      for(const c of list) {
        const value=converted(this.source[c.fromPropIdx],c.ratio,c.threshold,c.maxValue)
        a[c.toPropIdx]+=value
        // An increase in a combat percentage changes the resolved stat exactly once.
        switch(c.toPropIdx) {
          case P.ATK_: a[P.ATK]+=value*x.atk; break
          case P.DEF_: a[P.DEF]+=value*x.def; break
          case P.HP_: a[P.HP]+=value*x.hp; break
          case P.IMPACT_: a[P.IMPACT]+=value*x.impact; break
          case P.ANOM_MAS_: a[P.ANOM_MAS]+=value*x.mastery; break
        }
      }
    }
    return a
  }

  snapshots() {
    const a=this.stats
    const x=this.initial
    return { snapshot1:{...x}, snapshot2:{...this.combat},
      convertedInitial:this.p.sharp ? {...x,crit:x.crit+initialConversion(x.cd,this.p.sharp)} : undefined,
      snapshot3:{atk:a[P.ATK],hp:a[P.HP],def:a[P.DEF],impact:a[P.IMPACT],crit:a[P.CRIT_],
        cd:a[P.CRIT_DMG_],mastery:a[P.ANOM_MAS],prof:a[P.ANOM_PROF]} }
  }
}
