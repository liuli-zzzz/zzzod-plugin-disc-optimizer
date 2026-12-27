import type { Agent } from '../../model/agent'
import type { WEngine } from '../../model/wengine'
import { WeaponType } from '../../model/base'
import type { SkillParams } from './optimizer-context'
import { PROP_IDX as P } from '../types/property-index'
import { isVanguard,sharpScenario,engineEffects,type SharpOptions } from '../core/vanguard'
import { baseSharpRule,type SharpRule,type SharpEvent } from '../core/sharp'

export interface SharpProfile {
  rule:SharpRule
  rows:(SkillParams & {sharp:SharpEvent})[]
  stats:Float64Array
  notes:string[]
}
/** Look up actual skill IDs and displayed levels, including a separate table for Maim. */
export async function sharpProfile(a:Agent,w:WEngine|null,o:SharpOptions,core=a.core_skill):Promise<SharpProfile> {
  const id=a.game_id
  if(!isVanguard(id)||a.weapon_type!==WeaponType.VANGUARD)throw Error('没有对应的锋御规则')
  await a.ensureSkillSetLoaded()
  const data=a.getSkillSet()
  if(!data)throw Error('缺少锋御技能倍率，已停止伤害比较')
  const levels=[...data.basic,...data.chain,...data.special]
  const lookup=(key:string)=>{
    for(const skill of levels) {
      const seg=skill.segments.find(s=>s.skillId===key)
      if(seg) {
        if(!Number.isFinite(seg.damageRatio)||seg.damageRatio<=0||!Number.isInteger(skill.level)||
          skill.level<1||skill.level>16)break
        return {ratio:seg.damageRatio,name:skill.name,level:skill.level}
      }
    }
    throw Error('缺少锋御招式或等级 '+key)
  }
  const sc=sharpScenario(id,core,a.cinema,o)
  const engine=engineEffects(w?.weapon_type===WeaponType.VANGUARD?w.wengine_id:'',w?.refinement??0,a.element,o)
  const {stats}=engine
  stats[P.SHARP_DMG_]+=o.extraSharpDamage/100
  if(id==='1601') {
    if(a.cinema>=1)stats[P.FIRE_RES_IGN_]+=.15
    if(a.cinema>=4)stats[P.DMG_]+=.10
    if(a.cinema>=6)stats[P.DEF_IGN_]+=.15
  }else if(a.cinema>=4){
    stats[P.CHAIN_ATK_DMG_]+=.20
    stats[P.ULTIMATE_ATK_DMG_]+=.20
  }
  const rule=baseSharpRule(id)
  rule.overflow=engine.overflow
  rule.sharpCrit+=(o.additional ? .25 : 0)+o.extraSharpCrit/100
  const notes:string[]=['锋御单招模型未做同条件游戏实测。按导入显示等级取倍率，影画 3、5 不再重复加级。']
  if(w)notes.push(w.name+(engine.known?' 精炼 '+w.refinement+'，已计无条件效果'+
    (engine.overflow?'和超过 100% 的暴击率转增伤。':o.engineWindow?'和已勾选的触发效果。':'，未启用限时效果。'):
    ' 只计基础和高级属性，未启用被动。'))
  if(id==='1601')notes.push('只计本次攻击。烬痕仅在本招终结一击能结算时计入，不追加历史烬痕、四影首次额外积攒、六影追击或斩杀。')
  const rows:SharpProfile['rows']=[]
  const add=(key:string,maim:boolean)=>{
    const skill=lookup(key)
    const count=maim?sc.count:1
    for(const w of sc.windows) {
      const event:SharpEvent={...w,count,maim,ember:maim?sc.maimEmber:sc.ember,settle:!!sc.move.settle}
      rows.push({id:key,name:(maim?'毁伤':sc.move.ids.length>1?(key==='1611011'?'上挑':'横斩'):sc.move.name)+' Lv.'+skill.level,
        isPenetration:false,tags:maim?[]:[sc.move.tag],ratio:skill.ratio*(maim?sc.maimMultiplier:1),
        element:a.element,sharp:event})
    }
  }
  for(const key of sc.move.ids)add(key,false)
  if(sc.count)add(sc.maimId,true)
  if(sc.free)notes.push('六影连携或终结重击额外触发单体毁伤一次，不消耗残痕。')
  if(sc.up===1) {
    // A condition shared by every hit belongs on the combat panel exactly once.
    stats[P.CRIT_]+=sc.main.crit
    stats[P.DEF_IGN_]+=sc.main.ignore
    for(const row of rows) {row.sharp.crit=0;row.sharp.ignore=0}
  }
  return {rule,stats,rows,notes}
}
