import { ElementType, WeaponType } from '../../model/base'
import type { Agent } from '../../model/agent'
import type { WEngine } from '../../model/wengine'
import { graceRule,type GraceOptions,type GraceRule } from '../core/grace'
import { createPropArray,PROP_IDX as P } from '../types/property-index'
import type { SkillParams } from './optimizer-context'
import type { SetWindow } from '../core/set-rules'

export type GraceProfile={
  rule:GraceRule
  rows:SkillParams[]
  stats:Float64Array
  notes:string[]
  windows:Record<string,SetWindow>
}

export const engineStacks:Record<string,{max:number;label:string}>={
  '14118':{max:3,label:'8 秒内特殊技或强化特殊技的有效层数'},
  '13008':{max:4,label:'队伍施加异常的有效层数，脱离失衡或击败时重置'},
  '13003':{max:10,label:'10 秒内每消耗 10 能量一层'},
  '14122':{max:1,label:'15 秒内特殊技或强化特殊技命中异常目标'},
  '13009':{max:1,label:'场上存在异常敌人，且本招命中该目标'},
  '12010':{max:1,label:'积蓄后 10 秒内，须满足 20 秒间隔'},
  '12011':{max:1,label:'积蓄后 10 秒内，须满足 20 秒间隔'},
}

function weaponStats(weapon:WEngine|null,stacks:number,a:Float64Array) {
  if(!weapon)return '未装备音擎。'
  const id=weapon.wengine_id
  if(weapon.weapon_type!==WeaponType.ANOMALY || !Object.hasOwn(engineStacks,id))
    return weapon.name+'只计基础和高级属性，未计被动。'
  const k=weapon.refinement-1
  if(!Number.isInteger(k)||k<0||k>4)throw Error('音擎精炼等级无效')
  if(!Number.isInteger(stacks)||stacks<0||stacks>engineStacks[id].max)throw Error('音擎触发层数无效')
  switch(id) {
    case '14118': a[P.ATK_]+=.12+.03*k; a[P.ANOM_PROF]+=[25,31,37,43,50][k]*stacks;break
    case '13008': a[P.ANOM_PROF]+=[30,34,38,42,48][k]*stacks;break
    case '13003': a[P.ATK_]+=[.025,.028,.032,.036,.040][k]*stacks;break
    case '14122': a[P.ELECTRIC_ANOMALY_BUILDUP_]+=.30+.05*k; a[P.ANOM_PROF]+=(75+10*k)*stacks;break
    case '13009': a[P.ATK_]+=(.10+.015*k)*stacks; a[P.DMG_]+=(.15+.025*k)*stacks;break
    case '12010': a[P.ANOM_MAS]+=[25,28,32,36,40][k]*stacks;break
    case '12011': a[P.ANOM_PROF]+=[25,28,32,36,40][k]*stacks;break
  }
  return weapon.name+' 精炼 '+weapon.refinement+'，限时或触发效果按 '+stacks+' 层计算。'
}

export async function graceProfile(a:Agent,w:WEngine|null,o:GraceOptions,core=a.core_skill):Promise<GraceProfile> {
  if(a.game_id!=='1181'||a.element!==ElementType.ELECTRIC||a.weapon_type!==WeaponType.ANOMALY)
    throw Error('此打法仅适用于电属性格莉丝 1181')
  await a.ensureSkillSetLoaded()
  const special=a.getSkillSet()?.special.flatMap(s=>s.segments)??[]
  const get=(key:string)=>{
    const v=special.find(s=>s.skillId===key)
    if(!v||!(v.damageRatio>0)||!Number.isFinite(v.damageRatio))throw Error('格莉丝加强后技能数据缺失 '+key)
    return v
  }
  const ex=get('1181006'),vortex=get('1181020'),pulse=get('1181019')
  const count=a.cinema>=6?3:2
  const rule=graceRule(o,ex.anomalyBuildup*count,core)
  const stats=createPropArray()
  const notes=[weaponStats(w,o.engineStacks,stats),
    '假设满 8 电能强化特殊技命中，含一枚涡流。只计本角色的贡献，感电按指定跳数，不计算其他队员或紊乱。']
  if(a.cinema>=2 && o.cinemaDebuff) {
    stats[P.ELECTRIC_RES_RED_]+=.085
    stats[P.ELECTRIC_ANOM_BUILDUP_RES_]-=.085
  }
  stats[P.ELECTRIC_DMG_]+=o.electricBoost/100
  // The source expression for 1181006 already includes two grenades. Cinema 6
  // changes their number to three and doubles each projectile.
  const rows:SkillParams[]=[
    {id:'1181006',name:'超规工程清障 ×'+count,element:a.element,
      ratio:ex.damageRatio*(count===3?3:1),tags:['enhanced'],isPenetration:false},
    {id:'1181020',name:'涡流集束手雷',element:a.element,ratio:vortex.damageRatio,tags:['enhanced'],isPenetration:false}
  ]
  if(o.pulse!=='none')rows.push({id:'1181019',name:'脉冲手雷',element:a.element,ratio:pulse.damageRatio,
    tags:[],isPenetration:false})
  if(o.pulse==='other')notes.push('命中队友施加的原异常。保留脉冲直伤，队友的异放收益不归入格莉丝的配盘差值。')
  if(o.pulse==='clear')notes.push('命中时没有可异放的异常，仅计脉冲手雷直伤。')
  if(o.pulse==='none')notes.push('本次未攒够消耗脉冲所需的 8 层电能。')
  if(core===0)notes.push('核心等级未知，省略等级相关的电异常积蓄加成。')
  notes.push('临时效果按当前窗口输入。涡流按强化特殊技计增伤，脉冲单列。具体命中与积蓄未做游戏实测。')
  return {rule,rows,stats,notes,windows:{
    '32400':{coverage:o.shockCoverage/100},
    '31800':{coverage:o.jazzCoverage/100},
  }}
}
