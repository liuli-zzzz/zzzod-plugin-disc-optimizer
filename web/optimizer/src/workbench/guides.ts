import { discGuides, guideVersion, checkedOn } from './disc-guides'
import type { GraceStyle } from '../optimizer/core/grace'
import { gracePreset } from '../optimizer/core/grace'
import type { Selection } from './inventory'

export const graceSources=[
  {name:'HoYoverse · 潜能激发',url:'https://zenless.hoyoverse.com/zh-cn/news/161692'},
  {name:'3.4 技能表 · 修订 21395382',url:'https://zzz.gachabase.net/agents/1181/grace/release/3.4.0/21395382?lang=chs'},
  {name:'Prydwen · 格莉丝长攻略',url:'https://www.prydwen.gg/zenless/characters/grace-howard'},
  {name:'AstraVoy · 中文配装',url:'https://astravoy.net/zh-Hans/zzz/agents/grace'},
] as const

export const graceGuides={
  shock:{
    label:'高感电覆盖',four:'32400',two:['31100','31300','33000'],
    main:['异常精通 / 攻击%','穿透率 / 电伤','异常掌控 / 攻击%'],
    description:'格莉丝积蓄电异常时，场上常有感电目标。雷暴重金属可频繁获得 28% 局内攻击。若队友很快触发紊乱，先降低覆盖再比较。',
    why:'穿透率随敌防和减防变化。若积蓄已足够，比较攻击主属性能否提高每跳伤害。',
  },
  swap:{
    label:'速切',four:'31800',two:['33000','31100','31300'],
    main:['异常精通 / 攻击%','电伤 / 穿透率 / 攻击%','异常掌控 / 攻击%'],
    description:'切入后快速用强化特殊技。混沌爵士带来 30 精通与 15% 电伤，后台或切入 5 秒内强化特殊技和支援技再加 20%，保留效果间隔至少 7.5 秒。',
    why:'掌控有助短窗口积蓄。若主要收益来自本招直伤，可试攻击主属性。未吃到切入窗口时调低覆盖。',
  }
} satisfies Record<GraceStyle,{label:string;four:string;two:string[];main:string[];description:string;why:string}>

export const reviewedGuides=[
  {agent:'1181',name:'格莉丝',enabledSince:'2.5',version:'3.4',revision:'21395382',reviewed:'2026-12-24',
    substats:['异常精通','攻击%','穿透值','固定攻击'],sources:graceSources,
    four:['32400','31800'],two:['31100','31300','33000','31400','32800'],
    engines:['14118','13008','13003','14122','13009','12010','12011'],
    teams:['同属性','同阵营','其他异常','感电覆盖','穿透和减防','异常归属'],profiles:graceGuides},
] as const

export function reviewCandidates(change:{
  version?:string; addedSet?:string; addedTeammate?:string; changedEquipment?:string; changedAgent?:string
}) {
  const detailed=reviewedGuides.filter(g=>change.version!==undefined&&change.version!==g.version
    ||!!change.addedSet || !!change.addedTeammate || change.changedAgent===g.agent
    || (!!change.changedEquipment && [ ...g.four,...g.two,...g.engines ].some(v=>v===change.changedEquipment)))
    .map(g=>({id:g.agent as string,name:g.name as string,profiles:Object.keys(g.profiles),reviewed:g.reviewed as string}))
  const matched=Object.entries(discGuides).filter(([id,g])=>id!=='1181'&&(
    change.version!==undefined&&change.version!==guideVersion || !!change.addedSet || !!change.addedTeammate ||
    change.changedAgent===id || !!change.changedEquipment&&[...g.four,...g.two].includes(change.changedEquipment)
  )).map(([id,g])=>({id,name:g.name,profiles:[g.aim],reviewed:checkedOn}))
  return [...detailed,...matched]
}

export const variants=['32400','31800'] as const
export type Variant=typeof variants[number]

/** An unsaved manual draft remains independent of the two trial configurations. */
export function trial(manual:Selection,style:GraceStyle):Selection {
  const copy:Selection=JSON.parse(JSON.stringify(manual))
  copy.grace=gracePreset(style)
  delete copy.preferredFour
  copy.objective='damage'
  return copy
}

export function openTrial(s:Selection){
  if(!s.grace)throw Error('仅可在试算中临时放宽')
  s.four=''
  s.pairs=[]
  s.pattern='any'
  s.mains={4:[],5:[],6:[]}
}
