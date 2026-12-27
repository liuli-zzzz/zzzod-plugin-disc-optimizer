import type { Agent } from '../model/agent'
import { calculationCore } from '../model/agent-progress'
import { PropertyType as T } from '../model/base'
import type { DriveDisk } from '../model/drive-disk'
import type { WEngine } from '../model/wengine'
import { PropertyCollection } from '../model/property-collection'
import { TWO_PIECE } from '../optimizer/core/set-rules'
import type { Selection } from './inventory'
import { describe } from './priorities'
import { miyabi,nicole } from './role-rules'
export { reaches,attackTier } from './role-rules'

import { rules } from './role-goals'
import { entryBonusFor } from './focus'
export const roleIds=['1091','1391','1031',...Object.keys(rules)]
export const hasRole=(id:string)=>roleIds.includes(id)
export const KING='33200', BLOOD='34400', BRANCH='32700', PUFFER='31100'
export const critSet=(four?:string)=>four===KING||four===BLOOD
export const supports=nicole.supportSets

export interface RoleBase {
  agentId:string
  level?:number
  gameId?:string
  core:number
  mindscape?:number
  specialLevel?:number
  entryBonus:number
  engine?:string
  engineName?:string
  engineId?:string
  missingEngineStats?:boolean
  emptyConfirmed?:boolean
  guessed:boolean
  wrongType:boolean
  stats:Map<T,number>
}
export function enginePending(base:RoleBase) {
  return (!base.engine&&!base.emptyConfirmed)||base.guessed||base.wrongType
}
export function engineChoice(a:Agent,links:WEngine[],selected?:string) {
  if(selected!==undefined)return links.find(w=>w.id===selected)
  const match=links.filter(w=>w.weapon_type===a.weapon_type)
  // A single compatible engine is only a preview; never write the association.
  return match.length===1?match[0]:undefined
}

/** Load only the selected actor and one engine. No skill or damage evaluation. */
export async function roleBase(a:Agent,links:WEngine[],s:Pick<Selection,'previewEngine'|'previewCore'>,
  spares:WEngine[]=[]):Promise<RoleBase> {
  const engine=engineChoice(a,links,s.previewEngine)??
    (s.previewEngine?spares.find(w=>w.id===s.previewEngine&&w.weapon_type===a.weapon_type):undefined)
  const wrongType=engine?a.weapon_type!==engine.weapon_type:
    links.length>0&&links.every(w=>a.weapon_type!==w.weapon_type)
  const core=calculationCore(s.previewCore)
  const guessed=links.length>1&&s.previewEngine===undefined
  const emptyConfirmed=!links.length&&!engine&&a.engineEmptyConfirmed===true&&s.previewEngine===undefined
  await Promise.all([a.ensureDetailsLoaded({skills:false}),engine?.ensureDetailsLoaded()])
  const stats=new Map(a.getCharacterBaseStats(core).out_of_combat)
  // Project only the loaded engine. Leave the raw level, ascension, passive and comparison cache untouched.
  const missingEngineStats=!!engine&&(!engine.level_data.has(60)||!engine.base_atk)
  if(engine&&!missingEngineStats)for(const [k,v] of engine.getStatsAtLevel(60,5).out_of_combat)
    stats.set(k,(stats.get(k)??0)+v)
  const mindscape=a.cinemaKnown?a.cinema:undefined
  // Only a confirmed mindscape can contribute to the separate entry layer.
  const entryBonus=entryBonusFor(a.game_id,core,mindscape)
  return {agentId:a.id,level:a.level,gameId:a.game_id,specialLevel:a.skills.special,core,mindscape,entryBonus,engine:engine?.id,engineName:engine?.name,engineId:engine?.wengine_id,
    missingEngineStats,guessed,emptyConfirmed,
    wrongType,stats}
}

export type Panel=ReturnType<typeof panel>
export type NextMain={disc:DriveDisk;next:number}

/** Same initial-stat conversion as the character sheet. Never edit the actor,
 * apply team/window buffs or add weapon passives. A projection only replaces
 * the one known main-stat value in a private sum. */
export function panel(base:RoleBase,cards:DriveDisk[],step?:NextMain) {
  const total=new PropertyCollection(new Map(base.stats),new Map())
  const raw=total.out_of_combat
  const add=(key:T,value:number)=>raw.set(key,(raw.get(key)??0)+value)
  let subAttack=0
  for(const d of cards){
    const piece=d.getStats()
    if(d.main_stat!==T.ATK)subAttack+=piece.out_of_combat.get(T.ATK)??0
    total.add(piece)
    if(d.id===step?.disc.id)add(d.main_stat,d.mainAt(step.next)-d.mainAt(d.level))
  }
  const sets=describe(cards)
  for(const [id,n] of sets.counts)if(n>=2) {
    for(const [prop,value] of Object.entries(TWO_PIECE[id]??{}))add(T[prop as keyof typeof T],value)
  }
  const snap=total.toCombatStats().in_combat
  const v=(k:T)=>snap.get(k)??0
  const entryCrit=v(T.CRIT_)+base.entryBonus
  const sheerForce=['1051','1371','1441','1471','1531'].includes(base.gameId??'')?v(T.HP_BASE)*.1+v(T.ATK_BASE)*.3:0
  return {sheerForce,primaryAttack:v(T.ATK_BASE)-subAttack,wind:v(T.WIND_DMG_),hp:v(T.HP_BASE),defense:v(T.DEF_BASE),fire:v(T.FIRE_DMG_),electric:v(T.ELECTRIC_DMG_),
    ether:v(T.ETHER_DMG_),physical:v(T.PHYSICAL_DMG_),attack:v(T.ATK_BASE),crit:v(T.CRIT_),critDamage:v(T.CRIT_DMG_),pen:v(T.PEN_),flatPen:v(T.PEN),
    impact:v(T.IMPACT),ice:v(T.ICE_DMG_),energy:v(T.ENER_REGEN),mastery:v(T.ANOM_MAS),proficiency:v(T.ANOM_PROF),
    entryCrit,windowCrit:entryCrit+(sets.four===BRANCH ? miyabi.branchCrit : 0),
    dazeBonus:v(T.DAZE_INC_),
    needsThorn:sets.four==='34200',branch:sets.four===BRANCH,king:sets.four===KING,blood:sets.four===BLOOD,needsCrit:critSet(sets.four)}
}
