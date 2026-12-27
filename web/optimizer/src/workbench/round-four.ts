import type {Goal,Metric,Rule,Target} from './role-goals'

const keys=(...fields:Metric[]):Target[]=>fields.map(key=>({key}))
const cap=(key:Metric,limit:number,milestones?:number[]):Target=>({key,limit,milestones})
const fmt=(v:number)=>String(+v.toFixed(2))
const direct=(element:Metric,note:string,limit=1,retainPen=true):Goal=>{
  const fields:Metric[]=['critDamage','attack',element]
  if(retainPen)fields.push('pen','flatPen')
  return {targets:[cap('crit',limit),...keys(...fields)],invest:['crit',...fields],note}
}
const stun=(note:string,needImpact=true):Rule=>({four,stats:p})=>{
  const king=four==='33200'
  return {targets:[...keys('impact','dazeBonus','energy'),...(king?[cap('crit',.5)]:[])],
    needImpact,invest:king?['impact','crit']:['impact'],
    note:note+(king?' 山大王按初始暴击 '+fmt(p.crit*100)+'% / 50% 核对。只在触发期给队伍增益。':'')}
}

// These agents have local base stats but no validated skill or mindscape text.
// Always show the raw panel and preserve worn pieces, even in manual mode.
const panels:Partial<Record<string,Metric[]>>={
  '1551':['crit','critDamage','ether','attack','pen'],
  '1571':['crit','impact','dazeBonus','energy','fire'],
  '1591':['attack','crit','critDamage','ice','pen'],
  '1621':['impact','crit','wind','energy','dazeBonus'],
  '1631':['attack','crit','critDamage','wind','pen'],
  '1641':['proficiency','mastery','attack','fire','energy'],
  '1651':['proficiency','mastery','electric','energy','attack'],
  '1521':['energy','crit','critDamage','attack','electric'],
  '1531':['sheerForce','hp','attack','crit','critDamage','physical'],
  '1541':['proficiency','mastery','ice','attack','energy'],
}
export const displayOnly=(id:string)=>!!panels[id]
export function unverifiedGoal(id:string):Goal{
  if(id==='1651')return {targets:keys(...panels[id]!),invest:[],note:'卡芙卡只核对初始属性。',
    review:'仅展示电异常参考。先保留 4 号异常精通。回能转掌控的版本待核，不为 2.88 追加材料或换双暴。'}
  return {targets:keys(...panels[id]!),invest:[],note:'仅展示可复算的初始属性。',
    review:'本地缺核心被动和影画原文，仅展示初始面板。公开配装供参考，暂不建议换盘或强化。'}
}

export const roundFour:Readonly<Partial<Record<string,Rule>>>={
  '1111':({selection:s})=>{
    const goal=direct('electric','雷暴四件需要持续感电。覆盖不足可手选啄木鸟，打桩与电钻的增益分开判断。')
    goal.targets.push({key:'energy'})
    if(s.rotationShort)goal.invest=['energy']
    return goal
  },
  '1121':({stats:p,selection:s,base})=>({
    targets:keys('defense','energy'),invest:s.rotationShort?['energy']:['defense'],
    note:(base.core===7?'核心 F 按初始防御转攻约 '+fmt(.8*p.defense)+'，基础盾量约 '+fmt(.3*p.defense+550)+'。':'按初始防御核对护盾。')+
      (s.rotationShort?'循环吃紧时允许单换 6 号回能，盾量会随防御变化。':'循环够用就保留防御。队友暴击增益不靠自身暴击。')
  }),
  '1161':stun('昂扬满层时，局内冲击力从 170 提至 270 可将冰火增伤从 25% 提至 75%。初始面板不含局内冲击加成。'),
  '1241':({selection:s})=>{
    const bonus=s.nicoleM6?.45:s.extraCrit?.3:0
    return direct('ether',bonus?
      '额外能力生效 10 秒时'+(s.nicoleM6?'并计六影妮可叠满，':'，')+'初始暴击上限 '+fmt((1-bonus)*100)+'%。换暴伤盘时仍保留窗口内有效暴击。':
      '额外能力需支援或同阵营队友，触发后 10 秒暴击率提高 30%。默认按窗口外判断。',1-bonus)
  },
  '1251':stun('青衣额外能力生效时，冲击力超过 120 的部分每点转 6 攻击，220 时转攻封顶。更高冲击力仍有击破收益。'),
  '1271':({selection:s,stats:p,base})=>({
    targets:[cap('attack',3750),...keys('energy')],invest:s.rotationShort?['energy']:['attack'],
    note:'核心 F 按 3750 初始攻击封顶。'+(base.core!==7||base.mindscape===undefined?'影画或试算核心影响盾量，先核对。':
      '基础盾量约 '+fmt(Math.min(3000,p.attack*.8)*(base.mindscape>=1?1.3:1))+'。')+'固定精通增益不随攻击继续增长。'
  }),
  '1281':({selection:s})=>({
    targets:keys('proficiency','mastery','physical','attack','energy','pen','flatPen'),
    invest:s.rotationShort?['energy']:['proficiency','mastery','physical','attack','pen'],
    note:'4 号优先精通，6 号按循环比较掌控与回能。20 层动力才有团队增伤，强击不按双暴投资。'
  }),
  '1291':({base,stats:p})=>{
    const m1=base.mindscape!==undefined&&base.mindscape>=1
    const g=direct('ice',m1?'一影仅在暗渊回响的决算招式额外增加 12% 暴击。按该窗口保留 76%。':
      '暗渊回响期间增加 12% 暴击，按该窗口保留 88%。激素朋克的增益不按常驻计算。',m1?.76:.88)
    if(base.mindscape===undefined&&p.crit>.76-1e-7)
      g.review='请核对雨果影画。一影决算与普通暗渊回响的初始暴击上限分别为 76% 和 88%。'
    return g
  },
  '1501':({stats:p,base})=>({
    targets:keys('mastery','proficiency','ether','attack'),invest:['mastery','proficiency','ether','attack'],
    note:'按初始掌控 '+fmt(p.mastery)+' 核对异放。不同异常类型的倍率不同。'+
      (base.mindscape===undefined?'影画未知，不假定二影。':'二影的无视防御不折算为常驻穿透。')
  }),
  '1481':({stats:p,selection:s})=>({
    targets:[cap('crit',1,[.5]),...keys('impact','energy','dazeBonus')],
    invest:s.rotationShort?['energy']:['crit','impact'],
    note:'初始暴击超过 50% 的部分转冲击，100% 封顶。目前可转约 '+
      fmt(Math.min(100,Math.max(0,(p.crit-.5)*200)))+' 点，单列显示，不叠进初始面板。'
  }),
  '1461':()=>direct('electric','双强攻队友互拐属于战斗增益，不加到初始面板。专武触发时另核对暴击溢出，不预支被动。'),
  '1301':({four,stats:p,base})=>{
    const stacked=four==='32900'
    const bonus=Math.min(700,280+20*Math.max(0,Math.floor((p.energy-1.6)*10+1e-7)))
    return {targets:[cap('energy',3.7),cap('crit',stacked?.63:.75),...keys('critDamage','attack','fire')],
      invest:['energy','crit','critDamage','attack','fire'],
      note:(base.core===7?'准星聚焦按当前初始回能提供 '+bonus+' 攻击，3.7 回能封顶。':'核心 F 时 3.7 回能封顶。')+
        (stacked?'按如影三层及自身增益核对 63% 暴击，未叠满时另算。':'自身暴击增益另计 25%，初始按 75% 核对。')}
  },
  '1341':({stats:p})=>({
    targets:[cap('hp',27000,[15000]),...keys('energy')],invest:['hp'],
    note:'以太帷幕期间，初始生命超过 15000 后每满 400 提升 1% 团队增伤。'+
      (p.hp>=27000?'已达 27000 上限，不再堆生命。':'距 27000 还差 '+Math.ceil(27000-p.hp)+' 生命。')
  }),
  '1351':stun('困迹通常只提高追加攻击伤害，六影扩展到全伤。注意与队友错开同名团队增益。',false),
  '1421':({stats:p,selection:s,base})=>({
    targets:[cap('attack',3000),...keys('energy')],invest:s.rotationShort?['energy']:['attack'],
    note:'核心 F 的通窍按 3000 初始攻击封顶。'+(base.mindscape===undefined?'影画未知，暂不预支六影。':
      base.mindscape>=6?'六影上限 720。':'未到六影，上限 540。')+(p.attack>=3000?'攻击已达标。':'')
  }),
  '1011':stun('安比优先 6 号冲击力。震星四件以击破为主，不追输出副词条。'),
  '1061':()=>direct('physical','核心成长提供暴伤，4 号优先补暴击。强击不稳定时，獠牙四件增益不按常驻计算。'),
  '1071':({stats:p,base})=>({
    targets:keys('impact','dazeBonus','energy'),invest:['impact'],needImpact:true,
    note:(base.core===7?'核心 F 的护盾基础量约 '+fmt(p.impact*14+1400)+'，未计护盾加成。':'试算核心等级时只核对冲击力。')+
      '原始朋克的同名团队增益不叠加。'
  }),
  '1081':({selection:s})=>direct('physical',s.defReduction?
    '已选择减防队优先物伤，允许降低穿透。':'比利按常规物理直伤核对，保留穿透。蹲姿增伤单独触发。',1,!s.defReduction),
}
