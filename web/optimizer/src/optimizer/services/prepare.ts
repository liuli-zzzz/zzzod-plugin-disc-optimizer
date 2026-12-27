import type { Agent } from '../../model/agent'
import { BuffSource, type Buff } from '../../model/buff'
import type { DriveDisk } from '../../model/drive-disk'
import type { Enemy } from '../../model/enemy'
import type { WEngine } from '../../model/wengine'
import type { OptimizationConstraints, SerializedEnemy } from '../types/serialized'
import type { PrecomputedData, DiscData, FastOptimizationRequest } from '../types/precomputed'
import { PROP_TYPE_TO_IDX, createPropArray, addToPropArray } from '../types/property-index'
import { pack } from '../core/panel'
import { isVanguard,baseSharpRule } from '../core/sharp'
import { validateScoring } from '../core/coverage'
import { levelCoefficient, converted } from '../core/combat-math'
import { elementKey } from '../core/combat'
import { fourPiece, TWO_PIECE } from '../core/set-rules'
import { ANOMALY_EXPECT_WINDOW_SEC, getAnomalyTotalRatioAtT, getDisorderTotalRatioAtTimepoint } from '../../utils/anomaly-constants'
import type { SkillParams } from './optimizer-context'

export interface PrepareInput {
  coreLevel?:number
  sharp?:import('./sharp-profile').SharpProfile
  grace?:import('./grace-profile').GraceProfile
  objective?:PrecomputedData['objective']
  agent:Agent
  weapon:WEngine|null
  skills:SkillParams[]
  enemy:Enemy
  enemySerialized?:SerializedEnemy
  enemyLevel?:number
  isStunned?:boolean
  hasCorruptionShield?:boolean
  discs:DriveDisk[]
  constraints:OptimizationConstraints
  externalBuffs?:Buff[]
  teammateConversionBuffs?:{buff:Buff; teammateStats:Float64Array}[]
  buffStatusMap?:Map<string,{isActive:boolean;stacks?:number}>
  config?:Partial<Pick<FastOptimizationRequest,'topN'|'workerId'|'totalWorkers'|'progressInterval'|'pruneThreshold'>>
}

const tags:Record<string,number>={normal:1,basic:1,special:2,chain:3,ultimate:4,dash:5,dodge:6,assist:7,enhanced:8,additional:9}

function prepareBuffs(o:PrepareInput,p:PrecomputedData) {
  const used:NonNullable<FastOptimizationRequest['debug']>['activeBuffsUsed']=[]
  for(const buff of o.externalBuffs??[]) {
    const status=o.buffStatusMap?.get(buff.id)
    // A selected agent's set effects always come from the six candidate discs.
    if(status?.isActive===false || buff.source===BuffSource.DRIVE_DISK_2PC ||
       buff.source===BuffSource.DRIVE_DISK_4PC)continue
    const max=buff.max_stacks||1
    const n=Math.min(max,Math.max(0,Math.trunc(status?.stacks??1)))
    const count=buff.stack_mode==='full_only'?Number(n===max):n
    if(!count)continue
    used.push({id:buff.id,name:buff.name,source:String(buff.source),isConversion:!!buff.conversion})
    for(const [key,v] of buff.out_of_combat_stats??[])addToPropArray(p.mergedStats,key,v*count)
    for(const [key,v] of buff.in_combat_stats??[])addToPropArray(p.mergedBuff,key,v*count)
    const c=buff.conversion
    if(!c)continue
    const fromPropIdx=PROP_TYPE_TO_IDX[c.from_property],toPropIdx=PROP_TYPE_TO_IDX[c.to_property]
    if(fromPropIdx==null || toPropIdx==null)throw Error('缺少属性转换规则 '+buff.name)
    p.conversionBuffs.push({fromPropIdx,toPropIdx,ratio:c.conversion_ratio*count,
      threshold:c.from_property_threshold??0,maxValue:c.max_value??null,isTeammate:false})
  }
  for(const {buff,teammateStats} of o.teammateConversionBuffs??[]) {
    const c=buff.conversion
    if(!c)continue
    const from=PROP_TYPE_TO_IDX[c.from_property],to=PROP_TYPE_TO_IDX[c.to_property]
    if(from==null||to==null)throw Error('缺少队友转换规则 '+buff.name)
    p.mergedBuff[to]+=converted(teammateStats[from],c.conversion_ratio,c.from_property_threshold,c.max_value)
  }
  return used
}

function prepareDiscs(discs:DriveDisk[],p:PrecomputedData,filters:OptimizationConstraints) {
  const setIds=new Map<string,number>()
  const weight=filters.effectiveStatPruning
  const seen=new Set<string>()
  for (const d of discs) {
    if(seen.has(d.id))throw Error('同一候选盘重复出现 '+d.id)
    seen.add(d.id)
    const id=d.game_id, target=id===p.targetSetId
    if(!setIds.has(id)) {
      setIds.set(id,setIds.size)
      const props=d.getSetBuff(2).out_of_combat
      if(!props.size) throw Error('缺少两件套数据 '+id+'，无法排名')
      const two=createPropArray()
      for(const [key,value] of props)addToPropArray(two,key,value)
      if(!two.some(v=>v!==0))throw Error('不支持的套装属性 '+id)
      const context={...p.setContext!,window:p.setWindows?.[id]??(target?p.setContext?.window:undefined)}
      if(target) {
        p.targetSetTwoPiece=two
        p.targetSetFourPieceBuff=fourPiece(id,context)
      } else {
        p.otherSetTwoPiece[id]=two
        if(Object.hasOwn(TWO_PIECE,id))p.autoFourPiece![id]=fourPiece(id,context)
        else if(discs.filter(c=>c.game_id===id).length>=4)throw Error('未核实套装 '+id)
      }
    }
    const stats=createPropArray()
    let effectiveScore=0
    for(const [prop,value] of d.getStats().out_of_combat) {
      addToPropArray(stats,prop,value)
      if(weight?.effectiveStats?.includes(prop))effectiveScore+=prop===d.main_stat?weight.mainStatScore:1
    }
    const delta=pack(stats)
    const card:DiscData={id:d.id,stats,sparseStatsIdx:delta.idx,sparseStatsVal:delta.val,
      effectiveScore,setId:id,setIdx:setIds.get(id)!,isTargetSet:target}
    p.discsBySlot[d.position-1].push(card)
  }
  for(const slot of p.discsBySlot)slot.sort((a,b)=>b.effectiveScore-a.effectiveScore||a.id.localeCompare(b.id))
}

/** The only conversion from mutable local models to structured-cloneable numeric input. */
export async function prepare(o:PrepareInput):Promise<FastOptimizationRequest> {
  const {agent,weapon,enemy,constraints:c,enemySerialized:override,config={}}=o
  const objective=o.objective??(c.objective==='atk'||c.objective==='hp'?c.objective:'damage')
  const sharp=objective==='damage'?o.sharp:undefined
  const grace=objective==='damage'?o.grace:undefined
  if(grace&&(sharp||agent.game_id!=='1181'))throw Error('格莉丝规则与角色不符')
  const skills=grace?.rows??sharp?.rows??o.skills
  validateScoring(agent,skills,objective,sharp?.rule)
  const discs=o.discs.filter(d=>{
    const pin=c.pinnedSlots?.[d.position], main=c.mainStatFilters?.[d.position]
    return (!pin||pin===d.id)&&(!main?.length||main.includes(d.main_stat))
  })
  await Promise.all([agent.ensureDetailsLoaded?.({skills:false}),weapon?.ensureDetailsLoaded?.(),
    ...discs.map(d=>d.ensureDetailsLoaded())])
  const stunned=override?.isStunned??o.isStunned??false
  const enemyStats=enemy.getCombatStats(override?.level??o.enemyLevel??60,stunned)
  if(override) {
    // BattleService's serialized defense already includes the shield.
    enemyStats.defense=override.def
    for(const [key,value] of Object.entries(override.resistance))if(value!=null)enemyStats.element_resistances[key]=value
  } else if(o.hasCorruptionShield) enemyStats.defense*=2
  enemyStats.has_corruption_shield=false
  const special=agent.getSpecialAnomalyConfig?.()??null
  const target=c.targetFourPieceSetId||c.targetSetId||''
  const sheer=agent.isPenetrationAgent()
  const panelOnly=objective!=='damage'
  const skillsParams=(panelOnly?[]:skills).map((s,i)=>{
    const key=elementKey(s.element)
    return {name:s.name,ratio:s.ratio,element:s.element,sharp:sharp?.rows[i].sharp,tags:s.tags.map(t=>tags[t.toLowerCase()]??0),
      isPenetration:sheer||s.isPenetration,isMingpo:sheer,anomalyBuildup:s.anomalyBuildup??0,
      anomalyRatio:getAnomalyTotalRatioAtT(key,ANOMALY_EXPECT_WINDOW_SEC),
      disorderRatio:c.includeDisorder?getDisorderTotalRatioAtTimepoint(special?.element??key,ANOMALY_EXPECT_WINDOW_SEC):0}
  })
  const p:PrecomputedData={
    agentLevel:agent.level,grace:grace?.rule,sharp:sharp?.rule??(panelOnly&&isVanguard(agent.game_id)?baseSharpRule(agent.game_id):undefined),
    setContext:{weaponType:agent.weapon_type,element:agent.element,window:{...c.setWindow}},
    setWindows:Object.fromEntries(Object.entries(c.setWindows??{}).map(([k,v])=>[k,{...v}])),
    targetSetId:target,targetSetTwoPiece:createPropArray(),targetSetFourPieceBuff:createPropArray(),
    otherSetTwoPiece:{},autoFourPiece:{},pattern:c.pattern??'any',requiredPairs:[...c.targetTwoPieceSetIds??[]],
    allowedFour:[...c.allowedFour??[]],discsBySlot:[[],[],[],[],[],[]],
    mergedStats:createPropArray(),mergedBuff:createPropArray(),conversionBuffs:[],
    objective,
    enemyStats,skillsParams,specialAnomalyConfig:special?{...special}:null,
    buildupResistance:Object.fromEntries(['physical','fire','ice','electric','wind','ether'].map(k=>[k,enemy.getAnomalyResistance(k)])),
    anomalyTotalRatioAtT:skillsParams[0]?.anomalyRatio??0,disorderTotalRatioAtT:skillsParams[0]?.disorderRatio??0,
    fixedMultipliers:{attackerLevel:agent.level,baseResRed:0,baseDmgTakenInc:0,baseAnomalyCritRate:0,
      baseAnomalyCritDmg:0,baseAnomalyDmgBonus:0,distanceMult:1,
      stunVulnerability:stunned?(override?override.stunVulnerability-1:enemy.stun_vulnerability_multiplier):0,
      defenseParams:{levelBase:levelCoefficient(agent.level),enemyDef:enemyStats.defense,baseDefRed:0,baseDefIgn:0}},
  }
  for(const [prop,value] of agent.getCharacterBaseStats(o.coreLevel).out_of_combat)addToPropArray(p.mergedStats,prop,value)
  if(weapon)for(const [prop,value] of weapon.getBaseStats().out_of_combat)addToPropArray(p.mergedStats,prop,value)
  if(sharp)p.mergedBuff.set(sharp.stats)
  if(grace) {
    p.mergedBuff.set(grace.stats)
    Object.assign(p.setWindows!,grace.windows)
  }
  const activeBuffsUsed=prepareBuffs(o,p)
  prepareDiscs(discs,p,c)
  return {precomputed:p,debug:{activeBuffsUsed},workerId:config.workerId??0,totalWorkers:config.totalWorkers??1,
    topN:config.topN??10,pruneThreshold:config.pruneThreshold??0,progressInterval:config.progressInterval??10000}
}
