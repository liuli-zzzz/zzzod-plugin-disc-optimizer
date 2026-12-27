import type { Agent } from '../model/agent'
import type { DriveDisk } from '../model/drive-disk'
import type { WEngine } from '../model/wengine'
import { PropertyType as T, WeaponType, getPropertyCnName,isPercentageProperty } from '../model/base'
import type { ZodCharacterData } from '../model/save-data-zod'
import type { ManualChoices } from '../services/local-build'
import type { Claims } from './ownership'
import type { OptimizationConstraints } from '../optimizer/types/serialized'
import type { PrecomputedData } from '../optimizer/types/precomputed'
import type { SetWindow } from '../optimizer/core/set-rules'
import { sharpOptions,type SharpOptions } from '../optimizer/core/vanguard'
import { dataLoaderService as loader } from '../services/data-loader.service'

export interface Selection {
  /** Session only. Neither a preview nor a route selection can change a saved build. */
  previewCore?:number
  previewEngine?:string
  miyabiRoute?:'pen'|'ice'|'attack'
  onlySlot5?:boolean
  rotationShort?:boolean
  tripleAnomaly?:boolean
  defReduction?:boolean
  nicoleM6?:boolean
  extraCrit?:boolean
  lucySkill?:number
  fufuAttackPreview?:boolean
  guidePreference?:'guide'|'legacy'
  preferredFour?:string
  sharp?:SharpOptions
  grace?: import('../optimizer/core/grace').GraceOptions
  objective:NonNullable<PrecomputedData['objective']>
  pattern:NonNullable<PrecomputedData['pattern']>
  four:string
  pairs:string[]
  mains:Record<number, T[]>
  pinned:Record<number,string>
  effective:T[]
  windows:Record<string,SetWindow>
  minLevel:number
  otherOwners:boolean
  enemyDef:number
  resistance:number
  stunned:boolean
  vulnerability:number
  tag:string
  ratio:number
}
export type Inventory = {agents:Agent[];discs:DriveDisk[];weapons:WEngine[];raw:ZodCharacterData[];priorClaims?:Claims}
export const slots=[1,2,3,4,5,6]
export const flexible=[4,5,6]
const general=[T.ATK_,T.HP_,T.DEF_]
export const mainOptions:Record<number,T[]>={
  4:[T.CRIT_,T.CRIT_DMG_,T.ANOM_PROF,...general],
  5:[T.PEN_,T.ELECTRIC_DMG_,T.FIRE_DMG_,T.ICE_DMG_,T.ETHER_DMG_,T.PHYSICAL_DMG_,T.WIND_DMG_,...general],
  6:[T.ANOM_MAS_,T.IMPACT_,T.ENER_REGEN_,...general],
}
export const subOptions=[T.CRIT_,T.CRIT_DMG_,T.ANOM_PROF,T.ATK_,T.ATK,T.DEF_,T.DEF,T.HP_,T.HP,T.PEN]
export function label(prop:T) {
  const short:Partial<Record<T,string>>={
    [T.ATK_]:'攻击%', [T.DEF_]:'防御%', [T.HP_]:'生命%',
    [T.CRIT_]:'暴击率',[T.CRIT_DMG_]:'暴伤',[T.PEN_]:'穿透率',[T.ANOM_PROF]:'异常精通',
    [T.ENER_REGEN_]:'能量回复',[T.ANOM_MAS_]:'异常掌控',[T.IMPACT_]:'冲击力',
    [T.PEN]:'穿透值',[T.ATK]:'攻击',[T.DEF]:'防御',[T.HP]:'生命',
    [T.ELECTRIC_DMG_]:'电伤',[T.FIRE_DMG_]:'火伤',[T.WIND_DMG_]:'风伤',
    [T.ICE_DMG_]:'冰伤',[T.ETHER_DMG_]:'以太伤',[T.PHYSICAL_DMG_]:'物伤',
  }
  return short[prop]??getPropertyCnName(prop)
}
export const setName=(id:string)=>loader.equipmentData?.get(id)?.CHS?.name || id
export function number(n:number,digits=1) {
  return n.toLocaleString('zh-CN',{maximumFractionDigits:digits})
}
export const formatStat=(prop:T,value:number)=>isPercentageProperty(prop)?number(value*100,2)+'%':number(value,2)
export const discId=(id:string)=>id.replace(/^zzz_disc_/,'#')

export function discSource(d:DriveDisk,inv:Inventory) {
  if(d.ownerUncertain)return '归属待核对'
  const link=d.equipped_agent||inv.priorClaims?.discs.get(d.id)
  const holder=inv.agents.find(a=>a.equipped_drive_disks.includes(d.id))
  if(!link&&!holder)return '仓库'
  const id=inv.raw.find(r=>r.key===link)?.id??link
  const who=holder??inv.agents.find(a=>a.id===id)
  return '需从'+(who?.name_cn||'其他角色')+'换下'
}

export function discName(d:DriveDisk|undefined) {
  if(!d)return '未装备'
  return [d.set_name,label(d.main_stat),formatStat(d.main_stat,d.getStats().out_of_combat.get(d.main_stat)??0)].join(' · ')
}
export function subLines(d:DriveDisk) {
  return d.getSubStatsWithRolls().map(s=>({
    prop:s.prop,text:label(s.prop)+(s.rolls?' +'+s.rolls:'')+' '+formatStat(s.prop,s.value),
  }))
}
export function choices(a:Agent):Selection {
  const mains:Selection['mains']={4:[],5:[],6:[]}
  for(const [slot,list] of Object.entries(a.main_stat_filters??{}))mains[Number(slot)]=[...list??[]]
  const pinned:Selection['pinned']={}
  for(const [slot,id] of Object.entries(a.pinned_slots??{}))if(id)pinned[Number(slot)]=id
  const sharp=sharpOptions(a.game_id)
  return {sharp,tripleAnomaly:a.game_id==='1581',objective:a.objective==='atk'||a.objective==='hp'?a.objective:
      a.weapon_type===WeaponType.VANGUARD&&!sharp?'def':Number(a.element)===300?'atk':'damage',
    pattern:'any',four:a.target_four_piece_set_id??'',pairs:[...a.target_two_piece_set_ids??[]],
    effective:[...a.effective_stats],mains,pinned,windows:{},minLevel:0,otherOwners:false,
    enemyDef:952.8,resistance:0,stunned:false,vulnerability:150,tag:'',ratio:100}
}

export function manual(s:Selection,agent?:Agent):ManualChoices {
  const defaults=agent?.getDefaultEffectiveStats()
  // Saving just a pin must not turn untouched legacy defaults into a custom list.
  const untouched=defaults&&agent&&s.effective.length===defaults.length&&
    agent.effective_stats.length===defaults.length&&s.effective.every((p,i)=>
      p===defaults[i]&&p===agent.effective_stats[i])
  return {targetFourPieceSetId:s.four,targetTwoPieceSetIds:[...s.pairs],
    ...(untouched?{}:{effectiveStats:s.effective.map(prop=>T[prop])}),mainStatFilters:Object.fromEntries(
      Object.entries(s.mains).map(([key,value])=>[key,value.map(k=>T[k])])
    ),pinnedSlots:Object.fromEntries(Object.entries(s.pinned).filter(([,value])=>!!value))}
}

export function constraints(s:Selection):OptimizationConstraints {
  const freePairs=s.pattern==='threePairs'||s.pattern==='noFour'
  return {mainStatFilters:s.mains,pinnedSlots:s.pinned,targetSetId:freePairs?'':s.four,
    targetTwoPieceSetIds:s.pairs,pattern:s.pattern,requiredSets:[],setWindows:s.windows,
    effectiveStatPruning:{effectiveStats:s.effective,mainStatScore:1}}
}

/** Availability is a player decision. Substat count and set popularity never remove discs. */
export function candidates(inv:Inventory,a:Agent,s:Selection) {
  const c=constraints(s)
  const discById=new Map(inv.discs.map(d=>[d.id,d]))
  const owner=inv.raw.find(v=>v.id===a.id)
  const held=new Set(inv.agents.filter(x=>x.id!==a.id).flatMap(x=>Object.values(x.pinned_slots)))
  // Both sides of an ambiguous slot are reserved, even when borrowing is on.
  // The raw owner can be a character code or a local ID.
  const owners=new Map(inv.raw.map(r=>[r.key,r.id]))
  const agentIds=new Set(inv.agents.map(actor=>actor.id))
  const reserved=new Set(inv.agents.flatMap(actor=>actor.equipped_drive_disks.filter(Boolean)))
  const claims=new Map<string,DriveDisk>()
  const conflicts=new Set<string>()
  const uncertainSlots=new Set<number>()
  for(const d of inv.discs) {
    if(d.ownerUncertain)continue
    const link=d.equipped_agent||inv.priorClaims?.discs.get(d.id)
    if(!link)continue
    reserved.add(d.id)
    const who=owners.get(link)??link
    const k=JSON.stringify([who,d.position])
    const prior=claims.get(k)
    if(prior) {
      conflicts.add(prior.id)
      conflicts.add(d.id)
      if(who===a.id)uncertainSlots.add(d.position)
    }else claims.set(k,d)
  }
  const equipped=a.equipped_drive_disks.map(id=>id&&!conflicts.has(id)&&!discById.get(id)?.ownerUncertain?discById.get(id):undefined)
  const linkedEngines=inv.weapons.filter(w=>{
    if(w.ownerUncertain)return false
    const id=w.equipped_agent||inv.priorClaims?.weapons.get(w.id)
    return w.id===a.equipped_wengine||!!id&&(owners.get(id)??id)===a.id
  })
  // Earlier imports could lose the second link while keeping an incompatible
  // one. Offer a manual preview without guessing the missing association.
  const ownedWeapons=new Set(inv.agents.map(actor=>actor.equipped_wengine))
  const spareEngines=linkedEngines.some(w=>w.weapon_type===a.weapon_type)?[]:
    inv.weapons.filter(w=>!w.ownerUncertain&&w.weapon_type===a.weapon_type&&!w.equipped_agent&&
      !inv.priorClaims?.weapons.has(w.id)&&!ownedWeapons.has(w.id))
      .sort((a,b)=>b.level-a.level||a.id.localeCompare(b.id))
  const available=slots.map(()=>[] as DriveDisk[])
  const selected=slots.map(()=>[] as DriveDisk[])
  const reasons:Record<string,number>={}
  function excluded(d:DriveDisk) {
    if(d.ownerUncertain)return '归属待核对'
    if(conflicts.has(d.id))return '穿戴冲突'
    if(d.trash)return '弃置'
    const link=d.equipped_agent||inv.priorClaims?.discs.get(d.id)
    if(link&&!agentIds.has(owners.get(link)??link))return '缺少穿戴角色资料'
    if(held.has(d.id))return '其他角色固定'
    if(!s.otherOwners && d.equipped_agent && d.equipped_agent!==a.id &&
      d.equipped_agent!==owner?.key && !a.equipped_drive_disks.includes(d.id))return '他人穿戴'
    if(d.level<s.minLevel)return '等级'
    const main=s.mains[d.position]
    if(main?.length && !main.includes(d.main_stat))return '主属性'
    if(c.targetSetId && s.pairs.length && d.game_id!==c.targetSetId && !s.pairs.includes(d.game_id))return '限定套装'
    available[d.position-1].push(d)
    if(s.pinned[d.position] && s.pinned[d.position]!==d.id)return '固定盘位'
    return ''
  }
  for(const d of inv.discs) {
    const reason=excluded(d)
    if(reason)reasons[reason]=(reasons[reason]??0)+1
    else selected[d.position-1].push(d)
  }
  const messages:string[]=[]
  for(const slot of slots)if(!selected[slot-1].length)messages.push(slot+' 号位'+
    (s.pinned[slot]?'固定盘不可用，检查穿戴和筛选条件':'没有符合条件的盘'))
  const required=c.targetSetId
  if(required && selected.filter(slot=>slot.some(d=>d.game_id===required)).length<4)
    messages.push(setName(required)+' 不足四个不同盘位')
  if(required && s.pairs.length && s.pairs.every(id=>id===required))messages.push('两件套需要选择另一套')
  const total=selected.reduce((v,row)=>v*row.length,1)
  return {messages,reasons,selected,available,equipped,discById,reserved,total,cards:selected.flat(),
    conflicts,uncertainSlots:[...uncertainSlots].sort(),linkedEngines,spareEngines}
}
