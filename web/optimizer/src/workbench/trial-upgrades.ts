import {remielleAttackPreference} from './disc-guides'
import { PropertyType as T, Rarity, WeaponType } from '../model/base'
import type { DriveDisk } from '../model/drive-disk'
import { label,type candidates,type Selection } from './inventory'
import type { Quality } from './priorities'
import type { rolePlan } from './role-plan'

type Plan=ReturnType<typeof rolePlan>

// This is a material-saving shortlist, independent of a verified main-stat step.
// Never feed an imaginary roll into a comparison, an equipped slot or a save.
export function trialUpgrades(role:Plan,pool:ReturnType<typeof candidates>,s:Selection,
  type:WeaponType,active:T[],quality:(d:DriveDisk)=>Quality) {
  if((role.status!=='keep'&&role.status!=='change')||role.upgrades.findFirst||s.otherOwners)return []
  const anomaly=type===WeaponType.ANOMALY&&role.id!=='1091'
  const yu=role.id==='1511'
  if(!anomaly&&!yu&&role.id!=='1091'&&type!==WeaponType.ATTACK)return []
  const mainKeys=anomaly||yu?[T.ANOM_PROF,T.ATK_]:[T.CRIT_,T.CRIT_DMG_,T.ATK_]
  const preferred=mainKeys.filter(k=>active.includes(k))
  const favorAP=yu||role.id==='1581'&&role.stats.attack>=remielleAttackPreference
  const count=(d:DriveDisk)=>{
    const subs=d.currentQuality().subs.filter(t=>preferred.includes(t.prop)&&t.prop!==d.main_stat)
    const total=subs.reduce((n,t)=>n+t.units,0)
    const ap=subs.find(t=>t.prop===T.ANOM_PROF)?.units??0
    return {total,ap,subs}
  }
  const baseline=role.cards.map(count)
  return pool.cards.flatMap(d=>{
    const i=d.position-1,plan=role.cards[i]
    if(d.rarity!==Rarity.S||d.level>=d.levelCap||s.pinned[d.position]||d.trash||
      d.ownerUncertain||d.equipped_agent||pool.equipped[i]?.id===d.id||pool.reserved.has(d.id)||
      plan.id===d.id||d.game_id!==plan.game_id||d.main_stat!==plan.main_stat||!quality(d).fit||
      role.upgrades.steps.some(t=>t.disc.id===d.id))return []
    const {total,ap,subs}=count(d)
    if(!subs.length)return []
    const keys=preferred.filter(k=>k!==d.main_stat)
    // A three-line piece must first reveal its fourth stat. That can only
    // be a useful hit when a different eligible property is still absent.
    const reveal=d.sub_stats.size<4
    const canReveal=reveal&&keys.some(k=>!d.sub_stats.has(k))
    const left=Math.floor(d.levelCap/3)-Math.floor(d.level/3)
    const possible=left-Number(reveal&&!canReveal)
    const old=baseline[i]
    const need=Math.max(0,Math.floor(old.total-total+1e-6)+1)
    const tieNeed=Math.round(old.total-total)
    const canRollAP=keys.includes(T.ANOM_PROF)&&(ap>0||canReveal)
    const tie=favorAP&&tieNeed>=0&&Math.abs(total+tieNeed-old.total)<1e-6&&
      ap+(canRollAP?tieNeed:0)>old.ap+1e-6
    const hits=tie?tieNeed:need
    if(hits>possible||possible<1)return []
    const next=Math.min(d.levelCap,(Math.floor(d.level/3)+1)*3)
    const reason=subs.map(t=>label(t.prop)+' ×'+Math.round(t.units)).join('、')
    const onlyAP=keys.length===1&&keys[0]===T.ANOM_PROF
    const expectAP=tie||onlyAP
    const focus=expectAP?'精通':keys.length===1?label(keys[0]):subs.length===1&&!reveal?label(subs[0].prop):'核心词条'
    const goal=tie?'同档可多拿精通':onlyAP?'精通可超过方案盘':'核心词条数可超过方案盘'
    const target=hits===0?'已有词条可竞争，升一档复查':
      '剩 '+left+' 档，再中 '+hits+' 次'+focus+'，'+goal
    const watch=canReveal?'看第 4 条':reveal?'先开第 4 条':'看'+focus
    return [{disc:d,next,reason,target,hits,left,margin:possible-hits,total,ap,
      both:subs.length===keys.length,watch}]
  }).sort((a,b)=>b.margin-a.margin||a.hits-b.hits||Number(b.both)-Number(a.both)||
    b.total-a.total||b.ap-a.ap||a.disc.position-b.disc.position||a.disc.id.localeCompare(b.disc.id,undefined,{numeric:true}))
}
