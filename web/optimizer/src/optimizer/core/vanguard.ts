import { PROP_IDX as P,createPropArray } from '../types/property-index'
import { isVanguard,type VanguardId } from './sharp'
export { isVanguard,type VanguardId }
export type SharpOptions={
  move:string
  /** Percent of sample hits in the core window, not a linear stat multiplier. */
  coverage:number
  remnants:number
  additional:boolean
  engineWindow:boolean
  lowHealth:boolean
  extraSharpCrit:number
  extraSharpDamage:number
}

export type Move={
  name:string
  ids:string[]
  tag:'normal'|'chain'|'ultimate'|'enhanced'|'special'
  capacity?:1|3
  /** Required state or refresh during the selected attack. */
  active?:true
  mark?:true
  settle?:true
}

export const moves:Record<VanguardId,Move[]>={
  '1601':[
    {name:'连携 · 以挽昼之名',ids:['1601010'],tag:'chain',capacity:3},
    {name:'连携 · 筑万众之梦',ids:['1601110'],tag:'chain',capacity:3},
    {name:'斩棘 · 第四段',ids:['1601104'],tag:'normal',capacity:3},
    {name:'执旌 · 第四段',ids:['1601004'],tag:'normal',capacity:3},
    {name:'普攻 · 执旌·聚锋',ids:['1601015'],tag:'normal',active:true,mark:true},
    {name:'强化 · 焚夜·曦生',ids:['1601106'],tag:'enhanced',capacity:3,active:true},
    {name:'强化 · 焚夜·曦生（改）',ids:['1601115'],tag:'enhanced',capacity:3,active:true},
    {name:'强化 · 燃灯·晦尽',ids:['1601006'],tag:'enhanced',capacity:3,active:true},
    {name:'强化 · 燃灯·晦尽（改）',ids:['1601016'],tag:'enhanced',capacity:3,active:true},
    {name:'强化 · 焚夜·长暗终焉',ids:['1601107'],tag:'enhanced',active:true,mark:true},
    {name:'强化 · 燃灯·永昼之炬',ids:['1601007'],tag:'enhanced',active:true,mark:true,settle:true},
    {name:'终结 · 此行，共赴前路',ids:['1601111'],tag:'ultimate',mark:true},
    {name:'终结 · 此愿，重塑万象',ids:['1601011'],tag:'ultimate',mark:true,settle:true},
  ],
  '1611':[
    {name:'特殊 · 斩金断铁',ids:['1611011','1611012'],tag:'special',capacity:1,active:true},
    {name:'特殊 · 葬血强袭',ids:['1611014'],tag:'special',capacity:3,active:true},
    {name:'普攻 · 血锻四式首段',ids:['1611001'],tag:'normal'},
    {name:'连携 · 血契共鸣',ids:['1611020'],tag:'chain',active:true},
    {name:'终结 · 千锤百炼',ids:['1611021'],tag:'ultimate',active:true},
  ]
}
export function sharpOptions(id:string):SharpOptions|undefined {
  if(!isVanguard(id))return
  return {move:moves[id][0].ids[0],coverage:0,remnants:0,additional:false,engineWindow:false,
    lowHealth:false,extraSharpCrit:0,extraSharpDamage:0}
}

export const engineConditions:Record<string,string>={
  '12016':'强化特殊技后 10 秒内 · 普攻增伤',
  '13017':'强化特殊技后 40 秒内 · 额外防御',
  '13022':'强化特殊技后 40 秒内 · 暴击率',
  '14160':'接战或强化特殊技后 25 秒内 · 火伤与火属性锐化',
  '14161':'强化特殊技或毁伤后 40 秒内 · 电属性锐化',
}
export function engineEffects(id:string,level:number,element:number,o:SharpOptions) {
  const stats=createPropArray()
  let overflow=0
  const known=Object.hasOwn(engineConditions,id)||id==='13021'
  if(!known)return {known,stats,overflow}
  if(!Number.isInteger(level)||level<1||level>5)throw Error('锋御音擎精炼等级需为 1 至 5')
  const k=level-1,on=o.engineWindow
  switch(id) {
    case '12016': if(on)stats[P.NORMAL_ATK_DMG_]=.18+.03*k; break
    case '13017': stats[P.DEF_]=(.08+.01*k)*(on?2:1);break
    case '13021': overflow=.48+.08*k;break
    case '13022':
      if(on)stats[P.CRIT_]=.08+.012*k
      if(o.lowHealth)stats[P.DMG_]=[.15,.173,.195,.218,.24][k]
      break
    case '14160':
      stats[P.CRIT_]=.2+.02*k
      if(on && element===201) {
        stats[P.FIRE_DMG_]=.20+.03*k
        stats[P.SHARP_DMG_]=.10+.015*k
      }
      break
    case '14161':
      stats[P.CRIT_]=.25+.025*k
      if(element===203) {
        stats[P.ELECTRIC_DMG_]=.15+.025*k
        if(on)stats[P.SHARP_DMG_]=.10+.015*k
      }
      break
  }
  return {known,stats,overflow}
}

export function coreWindow(id:VanguardId,level:number){
  if(!Number.isInteger(level)||level<0||level>7)throw Error('核心技等级无效')
  if(!level)return {crit:0,ignore:0}
  return id==='1601'?{crit:.22+.03*(level-1),ignore:.11+.015*(level-1)}
    : {crit:.15+.025*(level-1),ignore:0}
}

export function sharpScenario(id:VanguardId,core:number,cinema:number,o:SharpOptions) {
  const move=moves[id].find(m=>m.ids[0]===o.move)
  if(!move)throw Error('该角色的招式暂未核实')
  if(!Number.isInteger(o.remnants)||o.remnants<0||o.remnants>3)throw Error('残痕层数应为 0 至 3')
  if(![o.coverage,o.extraSharpCrit,o.extraSharpDamage].every(n=>Number.isFinite(n)&&n>=0&&n<=100))
    throw Error('覆盖率和额外锐化增益需在 0% 至 100%')
  const sun=id==='1601'
  const main=coreWindow(id,core)
  const state=sun?'极昼':'猩红铭刻或指定招式'
  const up=move.active?1:!sun?0:o.coverage/100
  const windows=[{window:state+'外',weight:1-up,crit:0,ignore:0,resIgnore:0},
    {window:state+'内',weight:up,...main,resIgnore:!sun&&cinema>=2 ? .18 : 0}].filter(w=>w.weight>0)
  const consumed=Math.min(move.capacity??0,o.remnants)
  const free=!sun && cinema>=6 && (move.tag==='chain'||move.tag==='ultimate')
  return {move,windows,consumed,count:free?1:consumed,free,main,up,
    maimId:sun?'1601114':'1611013',maimMultiplier:!sun&&cinema>=1?1.30:1,
    ember:sun?(move.mark ? .60 : cinema>=2 ? .30 : 0)*(cinema>=2?1.35:1):0,
    maimEmber:sun ? .40*(cinema>=2?1.35:1):0}
}
