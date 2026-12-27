import { PropertyType as T } from '../model/base'
import type { DriveDisk } from '../model/drive-disk'
import { pairSlots } from '../optimizer/core/arrange'
import { TWO_PIECE } from '../optimizer/core/set-rules'
import { attackTier, critSet, reaches, type RoleBase, type Panel } from './role-panel'
import { fufu } from './role-rules'
import type { candidates, Selection } from './inventory'
import type { Quality } from './priorities'

type Pool=ReturnType<typeof candidates>
type Part={attack:number;crit:number;impact:number;kept:number;discs:DriveDisk[]}
const empty:Part={attack:0,crit:0,impact:0,kept:0,discs:[]}
const key=(p:Part)=>p.discs.map(d=>d.id).join('\u0000')

/**
 * Hold four slots for the chosen set. In each group, equal crit/impact/kept
 * combinations only need the largest ATK. Crit above the set threshold is
 * immaterial, so it can be capped in the state key. Stats, never a linear
 * substat score, determine whether each attack tier is reachable.
 */
export function fufuPlan(pool:Pool,s:Selection,base:RoleBase,four:string,quality:(d:DriveDisk)=>Quality,
  preserve?:Panel) {
  if(s.pattern==='noFour'||s.pattern==='threePairs')return
  const baseAtk=base.stats.get(T.ATK_BASE)??0
  const val=(k:T)=>base.stats.get(k)??0
  const atkStart=baseAtk*(1+val(T.ATK_))+val(T.ATK)
  const critStart=val(T.CRIT_)
  const need=critSet(four)?Math.max(0,fufu.crit-critStart):0
  const input=pool.selected.map(row=>row.filter(d=>quality(d).fit))
  const cache=new Map<DriveDisk,Part>()
  function unit(d:DriveDisk) {
    let p=cache.get(d)
    if(!p) {
      const stats=d.getStats().out_of_combat
      p={attack:baseAtk*(stats.get(T.ATK_)??0)+(stats.get(T.ATK)??0),
        crit:stats.get(T.CRIT_)??0,impact:stats.get(T.IMPACT_)??0,
        kept:Number(pool.equipped[d.position-1]?.id===d.id),discs:[d]}
      cache.set(d,p)
    }
    return p
  }
  function retain(m:Map<string,Part>,p:Part) {
    const k=[Math.round(1e6*Math.min(need,p.crit)),Math.round(p.impact*1e6),p.kept].join('/')
    const prev=m.get(k)
    if(!prev||p.attack>prev.attack+1e-7||
      Math.abs(p.attack-prev.attack)<1e-7&&key(p)<key(prev))m.set(k,p)
  }
  const compressed=new Map<string,Part[]>()
  function column(i:number,id:string) {
    const k=i+'/'+id
    let items=compressed.get(k)
    if(!items) {
      const map=new Map<string,Part>()
      for(const d of input[i])if(!id||d.game_id===id)retain(map,unit(d))
      items=[...map.values()]
      compressed.set(k,items)
    }
    return items
  }
  function group(indices:number[],id:string) {
    let parts=[empty]
    for(const i of indices) {
      const next=new Map<string,Part>()
      const options=column(i,id)
      for(const p of parts)for(const d of options)retain(next,{
        attack:p.attack+d.attack,crit:p.crit+d.crit,impact:p.impact+d.impact,kept:p.kept+d.kept,
        discs:[...p.discs,...d.discs]})
      parts=[...next.values()]
      if(!parts.length)break
    }
    return parts
  }
  const pairs=new Set((s.pairs.length?s.pairs:input.flat().map(d=>d.game_id)).filter(id=>id!==four))
  // An unrestricted pair is also tried without a set bonus. If it turns out
  // to be a matching pair, its real bonus is evaluated by the matching pass.
  if(s.pattern==='any'&&!s.pairs.length)pairs.add('')
  let winner:DriveDisk[]|undefined
  let best:number[]=[]
  function better(rank:number[]) {
    for(let i=0;i<rank.length;i++)if(rank[i]!==best[i])return rank[i]>best[i]
    return false
  }
  const fourBonus=TWO_PIECE[four]??{}
  for(const slots of pairSlots) {
    const fixed=group([0,1,2,3,4,5].filter(i=>!slots.includes(i)),four)
    if(!fixed.length)continue
    for(const id of [...pairs].sort()){
      const pair=TWO_PIECE[id]??{}
      const a=atkStart+baseAtk*((fourBonus.ATK_??0)+(pair.ATK_??0))
      const c=critStart+(fourBonus.CRIT_??0)+(pair.CRIT_??0)
      const impact=(fourBonus.IMPACT_??0)+(pair.IMPACT_??0)
      const daze=val(T.DAZE_INC_)+(fourBonus.DAZE_INC_??0)+(pair.DAZE_INC_??0)
      if(preserve&&!reaches(daze,preserve.dazeBonus))continue
      for(const y of group(slots,id))for(const x of fixed){
        const attack=a+x.attack+y.attack
        const crit=c+x.crit+y.crit
        const ok=!critSet(four)||reaches(crit,fufu.crit)
        const impactBonus=x.impact+y.impact+impact
        if(preserve&&(!ok||attackTier(attack)<attackTier(preserve.attack)||
          !reaches(val(T.IMPACT)*(1+val(T.IMPACT_)+impactBonus),preserve.impact)))continue
        const rank=[Number(ok),attackTier(attack),ok?0:Math.round(crit*1e6),
          Math.round(impactBonus*1e6),daze,x.kept+y.kept,Number(!!id),
          Math.round(Math.min(fufu.cap,attack)*1e5)]
        if(winner&&!better(rank))continue
        best=rank
        winner=x.discs.concat(y.discs).sort((a,b)=>a.position-b.position)
      }
    }
  }
  return winner
}
