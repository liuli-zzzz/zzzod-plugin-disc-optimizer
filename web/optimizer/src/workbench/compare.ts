import { validEngineLevel } from '../model/engine-level'
import type { Agent } from '../model/agent'
import { calculationCore,coreLabels } from '../model/agent-progress'
import type { DriveDisk } from '../model/drive-disk'
import { Enemy } from '../model/enemy'
import { WeaponType } from '../model/base'
import { graceProfile } from '../optimizer/services/grace-profile'
import { sharpProfile } from '../optimizer/services/sharp-profile'
import { prepare,type PrepareInput } from '../optimizer/services/prepare'
import { searchLocal,type SearchReport } from '../optimizer/services/search-client'
import { FastEvaluator } from '../optimizer/core/evaluator'
import type { FastOptimizationRequest, OptimizationBuildResult } from '../optimizer/types/precomputed'
import { suggest } from './suggest'
import type { Shortlist } from '../optimizer/core/quick'
import { compareBuilds } from '../optimizer/core/ranking'
import { guideComparison,type GuideRow } from './guide-comparison'
import { candidates,constraints,type Inventory,type Selection } from './inventory'

export type Comparison = SearchReport & {
  quick:boolean
  focused:number
  current?:OptimizationBuildResult
  notes:string[]
  objective:string
  guide?:GuideRow[]
}

export function validateSettings(s:Selection) {
  const check=(name:string,value:number,min:number,max:number)=>{
    if(!Number.isFinite(value)||value<min||value>max)throw Error(name+'应在 '+min+' 至 '+max+' 之间')
  }
  check('最低强化等级',s.minLevel,0,15)
  if(s.objective==='damage') {
    check('敌人防御力',s.enemyDef,0,100000)
    check('抗性百分比',s.resistance,-100,100)
    if(s.stunned)check('失衡倍率百分比',s.vulnerability,100,500)
    if(!s.sharp&&!s.grace)check('技能倍率百分比',s.ratio,.01,100000)
  }
}

export async function buildComparison(inv:Inventory,actor:Agent,s:Selection) {
  validateSettings(s)
  const pool=candidates(inv,actor,s)
  if(pool.messages.length)throw Error(pool.messages.join('。'))
  const notes:string[]=[]
  const weapon=inv.weapons.find(w=>w.id===actor.equipped_wengine)??null
  if(weapon&&!validEngineLevel(weapon.level,weapon.levelKnown))throw Error('音擎等级未识别，请核对后再比较。')
  if(pool.linkedEngines.length>1||weapon?.ownerUncertain)throw Error('音擎穿戴冲突，请确认归属后再比较。')
  if(weapon)notes.push('此处按存档音擎 Lv.'+weapon.level+' 与实际突破比较，选盘规划单独按满级计算。')
  const enemy=new Enemy('model','自定义敌人','model',0,0,s.enemyDef,0,true)
  enemy.stun_vulnerability_multiplier=s.stunned ? s.vulnerability/100-1 : 0
  enemy.physical_dmg_resistance=enemy.fire_dmg_resistance=enemy.ice_dmg_resistance=
    enemy.electric_dmg_resistance=enemy.wind_dmg_resistance=enemy.ether_dmg_resistance=s.resistance/100
  const c=constraints(s)
  const coreLevel=calculationCore(s.previewCore)
  const input:PrepareInput={agent:actor,coreLevel,weapon,enemy,isStunned:s.stunned,objective:s.objective,
    skills:[{name:'属性直伤样本',id:'reference',element:actor.element,ratio:s.ratio/100,
      tags:s.tag?[s.tag]:[],isPenetration:actor.weapon_type===WeaponType.RUPTURE}],
    discs:pool.cards,constraints:c,config:{topN:10}}
  if(s.grace && s.objective==='damage') {
    input.grace=await graceProfile(actor,weapon,s.grace,coreLevel)
    notes.push(...input.grace.notes)
  }
  if(s.sharp && s.objective==='damage'){
    input.sharp=await sharpProfile(actor,weapon,s.sharp,coreLevel)
    notes.push(...input.sharp.notes)
  }
  const request=await prepare(input)
  if(!weapon&&(!input.grace||actor.equipped_wengine))notes.push(actor.equipped_wengine?'穿戴的音擎无法识别，未计其属性。':'未装备音擎。')
  else if(weapon&&!input.sharp&&!input.grace)notes.push(weapon.name+'只计基础与高级属性，未计音擎被动。')
  notes.push(s.previewCore===undefined?'核心技默认按满级 F 计算。':'核心技按手选的 '+coreLabels[coreLevel]+' 试算。')
  if(s.objective==='damage'&&!input.sharp&&!input.grace)notes.push('只比较指定直伤样本，不计角色专属被动、影画触发、队友、异常及紊乱。')
  else if(s.objective!=='damage')notes.push('只比较选定面板，未计未核实的触发被动。')
  let current:OptimizationBuildResult|undefined
  if(pool.equipped.every(d=>d!=null)) {
    const active=await prepare({...input,discs:pool.equipped as DriveDisk[],
      constraints:{mainStatFilters:{},requiredSets:[],pinnedSlots:{},targetSetId:'',setWindows:s.windows}})
    current=new FastEvaluator(active.precomputed).createFullResult(active.precomputed.discsBySlot.map(slot=>slot[0]))
  } else notes.push('当前未穿满六张可识别的盘，省略换盘提升幅度。')
  return {request,current,notes,input,pool}
}

/** Verify returned IDs and the displayed total against the prepared input on the main thread. */
export function verifyRows(request:FastOptimizationRequest,results:OptimizationBuildResult[]) {
  const p=request.precomputed
  const ev=new FastEvaluator(p)
  for (const result of results) {
    const discs=result.discIds.map((id,i)=>p.discsBySlot[i].find(d=>d.id===id))
    if(discs.some(d=>!d))throw Error('候选盘已经变化，请重算')
    const checked=ev.createFullResult(discs as NonNullable<typeof discs[number]>[])
    if(!Number.isFinite(result.damage)||Math.abs(checked.damage-result.damage)>1e-7*Math.max(1,checked.damage))
      throw Error('结果和复算分数不同，已撤回本次结果')
  }
}

export async function compare(inv:Inventory,actor:Agent,s:Selection,signal:AbortSignal,
                              progress:(fraction:number)=>void,mode:'quick'|'exact'='quick',hints?:Shortlist):Promise<Comparison> {
  const {request,current,notes,input,pool}=await buildComparison(inv,actor,s)
  const quick=mode==='quick'
  if(quick)request.quick=hints??suggest(actor,s,pool,
    Array.isArray(inv.raw.find(r=>r.id===actor.id)?.effectiveStats)).hints
  if(!quick&&!Number.isSafeInteger(pool.total))throw Error('组合数超出精确计数范围，请用快速比较或先限定盘位。')
  const report=await searchLocal(request,signal,f=>progress(f*(input.grace?.rows.length ? .8 : 1)))
  verifyRows(request,report.builds)
  if(!report.builds.length)throw Error('无法同时满足各盘位与套装条件，试试放宽套装或主属性。')
  let extra=0,focused=0
  const guide=input.grace?await guideComparison(input,request,report.builds,async q=>{
    const start=.8+extra++*.1
    const subset=await searchLocal(q,signal,f=>progress(start+f*.1))
    verifyRows(q,subset.builds)
    focused+=subset.processed
    report.elapsed+=subset.elapsed
    return subset.builds[0]
  }):undefined
  if(signal.aborted)throw new DOMException('已停止计算','AbortError')
  // A focused quick pass may discover a stronger layout outside the first ten.
  if(quick&&guide) {
    const all=[...report.builds]
    for(const row of guide)if(row.best&&!all.includes(row.best))all.push(row.best)
    report.builds=all.sort(compareBuilds).slice(0,request.topN)
    verifyRows(request,report.builds)
  }
  progress(1)
  return {...report,current,notes,objective:s.objective,guide,quick,focused}
}
