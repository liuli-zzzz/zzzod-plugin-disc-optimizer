import type { Agent } from '../model/agent'
import { PropertyType as T, WeaponType } from '../model/base'
import type { DriveDisk } from '../model/drive-disk'
import { arrange, indexPicks } from '../optimizer/core/arrange'
import type { Shortlist } from '../optimizer/core/quick'
import { TWO_PIECE } from '../optimizer/core/set-rules'
import { discGuides, type DiscGuide } from './disc-guides'
import { graceGuides } from './guides'
import { changes,describe,preference,upgradeOrder,type Quality } from './priorities'
import { flexible, subOptions, constraints, type candidates, type Selection } from './inventory'
import { hasRole, type RoleBase } from './role-panel'
import { displayOnly } from './role-goals'
import { rolePlan } from './role-plan'
import { trialUpgrades } from './trial-upgrades'

const signature=(id:string)=>JSON.stringify(Object.entries(TWO_PIECE[id]).sort(([a],[b])=>a.localeCompare(b)))
const keys=Object.entries(TWO_PIECE).map(([id])=>[id,signature(id)])
export function samePairs(ids:string[]) {
  const values=new Set(ids.map(signature))
  return keys.filter(([id,value])=>!ids.includes(id)&&values.has(value)).map(([id])=>id)
}
type Pool=ReturnType<typeof candidates>
function prioritize<T>(values:T[],key?:T):T[] {
  return key!==undefined&&values.includes(key)?[key,...values.filter(x=>x!==key)]:values
}
export function profile(id:string,s:Selection):DiscGuide|undefined {
  const base=discGuides[id]
  if(!base)return
  if(id==='1181'&&s.grace){
    const info=graceGuides[s.grace.style]
    return {...base,aim:info.label,four:prioritize(base.four,info.four),two:info.two,
      main:{4:[T.ANOM_PROF,T.ATK_],5:s.grace.style==='shock'?[T.PEN_,T.ELECTRIC_DMG_]:
        [T.ELECTRIC_DMG_,T.PEN_,T.ATK_],6:[T.ANOM_MAS_,T.ATK_]}}
  }
  return {...base,four:prioritize(base.four,s.preferredFour)}
}

// Scores use six fractional places. Only exact ties prefer keeping the equipped disc.
const rounded=(n:number)=>Math.round(n*1e6)/1e6

export function suggest(actor:Agent,s:Selection,pool:Pool,savedSubs=false,base?:RoleBase) {
  const initial=profile(actor.game_id,s)
  const primaryOnly=actor.weapon_type===WeaponType.ANOMALY&&actor.game_id!=='1091'
  const guide=initial&&primaryOnly?{...initial,subs:[T.ANOM_PROF,T.ATK_]}:initial
  const old=actor.getDefaultEffectiveStats()
  const legacy=old.filter(key=>subOptions.includes(key))
  const changed=s.effective.length!==old.length || s.effective.some((p,i)=>p!==old[i])
  const manual=savedSubs||changed
  const source=s.guidePreference??(manual?'manual':guide?'guide':'legacy')
  const active=source==='manual'?s.effective.filter(key=>subOptions.includes(key)):
    source==='guide'&&guide?guide.subs:legacy
  const four=guide?.four??[],recommend=guide?.two??[]
  const equivalent=samePairs(recommend)
  const two=[...recommend,...equivalent]
  const c=constraints(s)
  const required=c.targetSetId||''
  const wanted=(slot:number)=>s.mains[slot]?.length?s.mains[slot]:guide?.main[slot]??[]
  const matches=(d:DriveDisk)=>!wanted(d.position).length||wanted(d.position).includes(d.main_stat)
  const cache=new Map<DriveDisk,Quality>()
  const quality=(d:DriveDisk):Quality=>{
    const prior=cache.get(d)
    if(prior)return prior
    const {main,capped,subs}=d.currentQuality()
    let usable=0,useful=0
    for(const {prop,units} of subs) {
      const i=active.indexOf(prop)
      if(i<0)continue
      useful++
      usable+=units*(source==='guide'?Math.max(.4,1-.12*i):1)
    }
    const opts=wanted(d.position)
    const fit=matches(d)
    const priority=s.mains[d.position]?.length?0:Math.max(0,opts.indexOf(d.main_stat))
    const preference=opts.length&&fit&&!s.mains[d.position]?.length?Math.max(0,1-priority*.5):0
    const fixed=[T.HP_,T.ATK_,T.DEF_][d.position-1]
    const relevant=active.includes(d.main_stat)||active.includes(fixed)||
      flexible.some(pos=>wanted(pos).includes(fixed))
    const weight=!fit?0:d.position>3?8:relevant?6:0
    const score=(fraction:number)=>rounded(usable+weight*fraction+(fit&&opts.length?3:0)+preference)
    const value=score(main),atCap=score(capped)
    const result={main,usable,fit,value,atCap,priority,useful,growth:rounded(atCap-value)}
    cache.set(d,result)
    return result
  }
  const bonus=(setId:string,n:number)=>{
    const i=four.indexOf(setId),j=two.indexOf(setId)
    // A different play style may never activate its four-piece effect.
    // Keep those discs eligible, but credit only a useful pair in that case.
    if(n>=4 && i===0)return 12
    if(n>=4 && i>0 && !s.grace && !s.preferredFour)return 10
    if(n>=2)return j>=0?4:0
    return 0
  }
  const best=(capped:boolean,prefer:readonly (DriveDisk|undefined)[],rows=pool.selected)=>{
    const ranked=rows.map((row,i)=>row.map(d=>{
      const q=quality(d)
      const value=(capped?q.atCap:q.value)
      // Integer ticks keep tiny tie breakers out of the actual score.
      return {id:d.id,setId:d.game_id,value:Math.round(value*1e6)*8+Number(prefer[i]?.id===d.id),item:d}
    }))
    return arrange(indexPicks(ranked),{targetSetId:required,requiredPairs:s.pairs,pattern:s.pattern},
      (id,n)=>bonus(id,n)*8e6)
  }
  const reviewed=displayOnly(actor.game_id)||hasRole(actor.game_id)
  // A missing link is not proof that the slot is empty. Offer a spare
  // without displacing any identified piece or changing the save.
  const gaps=pool.equipped.some(d=>!d)&&!pool.uncertainSlots.length&&
    actor.equipped_drive_disks.every((id,i)=>!id||!!pool.equipped[i])
  const fill=reviewed&&base?.agentId===actor.id&&!displayOnly(actor.game_id)&&gaps&&
    !pool.messages.length&&!s.otherOwners&&s.previewCore===undefined&&s.previewEngine===undefined&&
    !s.miyabiRoute&&!s.onlySlot5&&!s.fufuAttackPreview&&s.pattern==='any'&&!s.four&&!s.pairs.length&&
    !s.preferredFour&&!Object.values(s.mains).some(x=>x.length)
  const starters=fill?pool.selected.map((row,i)=>row.filter(d=>pool.equipped[i]?
    pool.equipped[i]!.id===d.id:!d.equipped_agent&&matches(d))):undefined
  const start=starters?.every(row=>row.length)?best(false,pool.equipped,starters):undefined
  // Constrain proposals, never the equipped baseline. Explicit filters and
  // pins already ran in candidates(). Keep a transition piece if none fit.
  const rows=pool.selected.map((row,i)=>{
    const slot=i+1
    if(start||displayOnly(actor.game_id)||s.pinned[slot]||s.mains[slot]?.length||
      guide?.main[slot]?.length!==1)return row
    const fixed=row.filter(matches)
    if(fixed.length)return fixed
    const current=row.find(d=>d.id===pool.equipped[i]?.id)
    return current?[current]:row
  })
  const strict=pool.messages.length?undefined:start??best(false,pool.equipped,rows)
  // Never relax the user's set constraints to force a guide main stat.
  const fallback=pool.messages.length?undefined:strict??best(false,pool.equipped)
  const proposals=strict?{...pool,selected:rows,cards:rows.flat()}:pool
  const diagnosis=fallback&&reviewed&&guide&&base?.agentId===actor.id?
    rolePlan({id:actor.game_id,s,pool:proposals,baselinePool:pool,base,guide,quality,two,fallback,primaryOnly,fill:!!start}):undefined
  const trials=diagnosis?trialUpgrades(diagnosis,proposals,s,actor.weapon_type,active,quality):[]
  const cards=diagnosis?.cards??fallback
  // A preference score cannot price the loss of an already suitable main stat.
  const mainTradeoffs=diagnosis?[]:cards?.flatMap((disc,i)=>{
    const worn=pool.equipped[i]
    return worn&&worn.main_stat!==disc.main_stat&&matches(worn)&&matches(disc)
      ?[{worn,disc}]:[]
  })??[]
  const target=!diagnosis&&!mainTradeoffs.length&&cards&&proposals.cards.some(d=>d.level<d.levelCap)?best(true,cards,proposals.selected):cards
  const upgrades=diagnosis?.upgrades??(cards&&target?
    mainTradeoffs.length?{steps:[],changing:[],target}:upgradeOrder(cards,target,quality,s.pinned):undefined)
  const evaluated=cards?preference(cards,quality,bonus):undefined
  const previous=pool.equipped.every(Boolean)?preference(pool.equipped,quality,bonus):undefined
  const swaps=diagnosis?diagnosis.swaps.map(group=>({...group,gain:(evaluated?.total??0)-(previous?.total??0)})):
    cards?changes(pool.equipped,cards,quality,bonus):[]
  const actual=describe(cards??[])
  const missingMains=cards?flexible.filter(i=>!matches(cards[i-1])):[]
  const copies=four.map(id=>({id,slots:pool.selected.filter(row=>row.some(d=>d.game_id===id)).length}))
  const current=pool.equipped.every(Boolean)?pool.equipped.map(d=>d!.id):undefined
  const hints:Shortlist={four,two,current,suggested:cards?.map(d=>d.id)}
  const changedSlots=cards?.filter((d,i)=>d.id!==pool.equipped[i]?.id).length??0
  return {guide,source,manual,legacy,active,cards,hints,actual,copies,missingMains,changedSlots,equivalent,diagnosis,mainTradeoffs,
    upgrades,trials,swaps,evaluated,previous,
    details:cards?.map(d=>quality(d)),current:pool.equipped.map(d=>d?quality(d):undefined)}
}
export type Suggestion=ReturnType<typeof suggest>
