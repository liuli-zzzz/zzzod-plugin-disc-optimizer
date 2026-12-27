import {remielleAttackPreference} from './disc-guides'
import {critStages, sharpCrit} from './focus'
import type { Panel, RoleBase } from './role-panel'
import type { Selection } from './inventory'
import { meaningfulGain } from './role-rules'

export type Metric = {[K in keyof Panel]:Panel[K] extends number ? K : never}[keyof Panel]
export type Target = {key:Metric; limit?:number; milestones?:number[]}
export type Goal = {
  targets:Target[]
  note:string
  review?:string
  needImpact?:boolean
  compare?: (p:Panel)=>Panel
  improve?:Metric[]
  // Only these main stats justify spending materials. Other stats still
  // constrain a replacement, even if they are absent from this list.
  invest:Metric[]
}
export type GoalContext = {base:RoleBase; stats:Panel; four?:string; selection:Selection}
export type Rule = (context:GoalContext)=>Goal
export const target=(key:Metric,limit?:number,milestones?:number[]):Target=>({key,limit,milestones})
export const value=(p:Panel,t:Target)=>Math.min(p[t.key],t.limit??Infinity)

// Compare the same caps on both sides. A Pareto improvement is safe under
// unknown weights. If one of the protected attributes falls, never auto-swap.
export function benefit(goal:Goal,from:Panel,to:Panel,mode:'check'|'upgrade'|'swap'='check'){
  if(goal.compare){from=goal.compare(from);to=goal.compare(to)}
  if(goal.improve&&!goal.improve.some(k=>to[k]>from[k]+1e-7))return 0
  let gain=0,significant=false
  for(const t of goal.targets){
    const a=value(from,t),b=value(to,t)
    if(b<a-1e-7)return 0
    if(b<=a+1e-7||mode==='upgrade'&&!goal.invest.includes(t.key))continue
    const crosses=t.milestones?.some(m=>a<m-1e-7&&b>=m-1e-7)
    const capped=t.limit!==undefined&&b>=t.limit-1e-7
    if(crosses||capped||t.key!=='flatPen'&&meaningfulGain(a,b))significant=true
    gain+=Number(crosses||capped)*100+(b-a)/Math.max(.01,Math.abs(a),Math.abs(b))
  }
  return mode==='swap'&&!significant?0:gain
}
const pct=(v:number)=>+(v*100).toFixed(1)+'%'
const line=(value:number,limit:number,label:string)=>label+' '+(+value.toFixed(2))+' / '+limit+
  (value+1e-7>=limit?'，已达标。':'，还差 '+(+Math.ceil((limit-value)*100-1e-7)/100)+'。')
const percentLine=(v:number,l:number)=>'暴击率 '+pct(v)+' / '+pct(l)+'。'
const keys=(...fields:Metric[])=>fields.map(k=>target(k))
const anomaly=(element:Metric,note:string,invest:Metric[]=['proficiency','mastery',element,'attack','pen']):Goal=>({
  targets:keys('proficiency','mastery','attack',element,'pen','flatPen'),invest,note,
})
const direct=(element:Metric,limit:number)=>[target('crit',limit),...keys('critDamage','attack',element,'pen','flatPen')]
const unknownCrit='影画可能改变暴击或穿透取舍，请先核实影画。'
const sharp=(id:'1601'|'1611'):Rule=>({base,stats:p,four})=>{
  const thorn=four==='34200'
  const {active:window,conversion,set:setCrit}=sharpCrit(id,base.core,p,four)
  const element=id==='1601'?'fire':'electric'
  return {
    targets:[target('defense',undefined,thorn?[1000,1800]:[]),target('crit',2-conversion-setCrit),
      ...keys('critDamage',element,'pen','flatPen')],
    invest:window>=2?['defense',element,'pen']:['defense','crit',element,'pen'],
    note:(thorn?line(p.defense,1800,'荆棘初始防御'):'')+
      (id==='1601'?'极昼':'猩红铭刻')+'期间，算入暴伤转化、四件和核心后暴击率约 '+pct(window)+
      '，锐暴上限 200%。未计音擎被动和队友。'+(window>=2?'窗口外仍可能损失暴击，不直接换防御盘。':''),
  }
}
// Keep main stats and permanent set effects separate from conditional bonuses.
// The planning view never credits an engine passive, at any refinement.
const attackSupport=(cap:number,label:string,extra='',mastery=false):Rule=>({stats:p,selection:s})=>({
  targets:[target('attack',cap),target('energy'),...(mastery?[target('mastery')]:[])],
  invest:s.rotationShort?['energy']:['attack'],
  note:line(p.attack,cap,label)+extra+'达到攻击上限后保留现有循环。',
})
const lucyLimit=(level:number)=>Math.ceil((560-4*level)*100/(13+.8*level)-1e-8)
const breaker:Rule=({stats:p,four})=>{
  const threshold=four==='33200'||four==='34400'
  return {targets:[...keys('impact','dazeBonus'),...(threshold?[target('crit',.5)]:[]),target('energy')],
    invest:threshold?['impact','crit']:['impact'],needImpact:four!=='32800',
    note:(threshold?percentLine(p.crit,.5)+(four==='34400'?'赤翼夜曲只用于能触发锐化的锋御队。':'山大王按初始暴击检查额外增益。'):
      '这套盘没有山大王的 50% 暴击要求。')+'优先保证 6 号冲击，循环够用就停。'}
}
const attacker=(element:Metric,p:Panel,bonus:number,note:string,review?:string):Goal=>({
  targets:direct(element,1),
  invest:[...(p.crit+bonus<1-1e-7?['crit' as const]:[]),'critDamage',element,'attack','pen'],
  note:note+(bonus?'触发时暴击率 '+pct(p.crit+bonus)+'，换盘仍保留窗口外暴击。':''),review,
})
const rupture=(element:'fire'|'ice',effect:string,extra=0):Rule=>({stats:p,four})=>{
  const bonus=(four==='33100'?.12:0)+extra
  return {targets:[target('sheerForce'),target('hp'),target('crit',1),...keys('critDamage',element)],
    invest:p.crit+bonus>=1?['hp','critDamage',element]:['hp','crit','critDamage',element],
    note:'贯穿力按生命的 10% 加攻击的 30% 计算。穿透、回能无效。'+effect+
      (bonus?'计入'+(four==='33100'?'云岿满层':'')+(extra?'熔锋':'')+'后暴击率 '+pct(p.crit+bonus)+'。':'')}
}
// Only the comparison uses these conversions. Initial panel, core checks and
// the next main-stat projection remain unmodified. Credit full intervals only.
const yuImpact=(p:Panel)=>p.impact+Math.max(0,Math.floor(p.mastery-110+1e-7))
const velinaMastery=(p:Panel)=>p.mastery+Math.min(84,Math.max(0,Math.floor((p.energy-1.2)*100+1e-7)*.5))
import {roundFour} from './round-four'
export {displayOnly,unverifiedGoal} from './round-four'
export const rules:Readonly<Partial<Record<string,Rule>>>={
  ...roundFour,
  '1511':({stats:p,base})=>({
    targets:keys('mastery','impact','proficiency','ether','energy','attack','dazeBonus'),
    invest:['mastery','proficiency'],improve:['mastery','impact','proficiency','dazeBonus'],
    compare:q=>({...q,impact:yuImpact(q)}),
    note:'初始掌控超过 110 的部分按整点换算，预计冲击 '+(+yuImpact(p).toFixed(2))+'。优先保证掌控和精通，不为攻击单独换盘。',
    review:base.core!==7?'当前按低核心试算，先按核心 F 核对掌控转化。':undefined,
  }),
  '1561':({stats:p,base})=>({
    targets:[target('energy',2.88),...keys('mastery','proficiency','wind','attack','pen','flatPen')],
    invest:p.energy>=2.88-1e-7?['wind','proficiency']:['energy','wind','proficiency'],
    improve:['mastery','energy','wind','proficiency'],
    compare:q=>({...q,mastery:velinaMastery(q)}),
    note:line(p.energy,2.88,'核心回能')+'计入核心后掌控约 '+(+velinaMastery(p).toFixed(2))+
      '。保住精通和风伤，回能达标后不再为转换投入。',
    review:base.core!==7?'当前按低核心试算，先按核心 F 核对回能转化。':undefined,
  }),
  '1581':({stats:p,selection:s})=>({
    targets:[target('attack',4000),...keys('proficiency','mastery','pen','flatPen','energy')],
    invest:p.attack<4000?['attack']:[],
    note:'默认三异常队。初始攻击 '+(+p.attack.toFixed(1))+'，队伍增益在 4000 封顶。'+
      (p.attack>=remielleAttackPreference?'按配装偏好，同样一条优先异常精通。':'兼顾异常精通与攻击力%。'),
    review:s.tripleAnomaly===false?'已关闭三异常队假设，暂不按三异常的加成换盘或强化。':undefined,
  }),
  '1661':({stats:p,four})=>({
    targets:[target('hp',26000),target('energy')],invest:['hp'],
    note:line(p.hp,26000,'守护咏叹初始生命')+(p.hp>=26000?
      '防御增益已到上限，停升生命。换回能仍需保住 26000。':
      '先补生命主属性。只核对防御增益，不预支重音节拍。'),
    review:four==='33700'||four==='31900'?undefined:'先核对雪兔或原始朋克四件，再按守护咏叹补初始生命。',
  }),
  '1131':ctx=>attackSupport(2500,'核心 F 展旗所需初始攻击',
    ctx.four==='31300'?'自由蓝调兼顾冰积蓄，保住掌控。':'三层涡流时最多传递 1000 攻击。',ctx.four==='31300')(ctx),
  '1151':ctx=>{
    const {base,selection:s,stats:p}=ctx
    const raw=base.specialLevel??0
    const level=s.lucySkill??(raw>=1&&raw<=12?raw:12)
    const bonus=(base.mindscape??0)>=5?4:(base.mindscape??0)>=3?2:0
    const cap=lucyLimit(level+bonus)
    const g=attackSupport(cap,'加油！特殊技 Lv.'+(level+bonus)+' 初始攻击','增益上限 600。')(ctx)
    if(base.mindscape===undefined&&p.attack<cap&&p.attack>=lucyLimit(level+4))
      g.review='特殊技等级可能受三影、五影影响。请先确认影画和技能等级，暂不降低攻击门槛。'
    return g
  },
  '1101':breaker,'1141':breaker,
  '1261':({stats:p,base})=>({
    targets:[target('proficiency',undefined,[375,420]),...keys('mastery','physical','attack','pen','flatPen')],
    invest:p.proficiency>=420?['mastery']:['proficiency','mastery','physical','attack'],
    note:line(p.proficiency,375,'核心 F 强击必暴所需精通')+line(p.proficiency,420,'狂热攻击封顶所需精通')+
      '狂热最多增加 600 攻击。'+((base.mindscape??0)>=2?'二影无视部分防御，谨慎换穿透盘。':'无需为常规双暴投入。'),
  }),
  '1021':({stats:p,base,selection:s})=>{
    const m4=(base.mindscape??0)>=4
    const g=attacker('physical',p,m4?.14:0,m4?'四影强化特殊技叠满后 15 秒内增加 14% 暴击。':'不预支四影的暴击增益。',
      base.mindscape===undefined&&p.crit>=.86?unknownCrit:undefined)
    if(s.defReduction){
      g.targets=g.targets.filter(t=>t.key!=='pen'&&t.key!=='flatPen')
      g.invest=g.invest.filter(k=>k!=='pen')
      g.note+='已选择减防队优先物伤，不保留穿透。'
    }
    return g
  },
  '1041':({stats:p,four})=>attacker('fire',p,four==='32200'?.28:0,
    four==='32200'?'炎狱四件命中灼烧目标后增加 28% 暴击。':'未穿炎狱四件，不套用灼烧期 72% 暴击线。'),
  '1191':({stats:p,base})=>attacker('ice',p,(base.mindscape??0)>=1?.12:0,
    (base.mindscape??0)>=1?'一影触发时增加 12% 暴击。':'初始暴击不计一影或音擎的触发增益。',
    base.mindscape===undefined&&p.crit>=.88?unknownCrit:undefined),
  '1201':({stats:p,four,base})=>{
    const set=four==='32900'?.12:0
    const dash=base.core===7?.25:0
    return attacker('electric',p,set+dash,(set?'如影满层时':'')+'非冲刺暴击率 '+pct(p.crit+set)+'。'+
      (dash?'飞弦·斩额外增加 25% 暴击。':'低核心试算不预支 F 档冲刺增益。'))
  },
  '1381':({stats:p,base,four})=>{
    const bonus=.1+(four==='32900'?.12:0)
    const m2=(base.mindscape??0)>=2
    return attacker('electric',p,bonus+(m2?.12:0),'假定额外能力生效'+(four==='32900'?'、如影满层':'')+
      (m2?'，含二影 12% 暴击。':'，未计二影。'),base.mindscape===undefined&&p.crit+bonus+.12>=1?unknownCrit:undefined)
  },
  '1491':attackSupport(3500,'核心 F 天使协律所需初始攻击','按初始攻击的 30% 提供加成，最多 1050。'),
  '1441':rupture('fire','熔锋触发时暴击加 10%，不计音擎被动。',.1),
  '1051':rupture('ice','低血增伤不计入初始面板。'),
  '1471':rupture('fire','强特或支援突击后的 300 贯穿力另计。'),
  '1171':({stats:p,selection:s})=>{
    const g=anomaly('fire',line(p.proficiency,300,'余烬增伤所需精通')+
      line(p.energy,2.8,'强化后回能参考值')+'余烬封顶后精通仍影响异常伤害。')
    g.targets.push(target('energy',2.8))
    if(s.rotationShort)g.invest=['energy']
    return g
  },
  '1181':({selection:s})=>anomaly('electric',
    (s.grace?.style==='swap'?'速切优先检查混沌爵士的触发。':'感电覆盖不足时可比较速切。')+
    '异放只看本人异常份额，不为赌精通强化固定攻击盘。'),
  '1211':({stats:p,selection:s})=>({
    targets:[target('pen',.72),target('energy')],invest:s.rotationShort?['pen','energy']:['pen'],
    note:'初始穿透率 '+pct(p.pen)+' / 72%。核心 F 分享约 '+pct(Math.min(.3,.12+.25*p.pen))+
      '，未计一影距离加成。循环够用就停。',
  }),
  '1221':({stats:p,base})=>anomaly('electric',base.engineId==='14122'?
    '初始精通 '+(+p.proficiency.toFixed(1))+'。时流贤者的触发增益随精炼变化，未计入选盘。':
    '未使用时流贤者，不套用专武 375 精通条件。积蓄足够时再比较攻击盘。'),
  '1311':({base,stats:p,selection:s})=>{
    const cap=(base.mindscape??0)>=2?2963:3429
    return {targets:[target('attack',cap),target('energy')],invest:s.rotationShort?['energy']:['attack'],
      review:base.mindscape===undefined&&p.attack<3429?'二影会把初始攻击目标从 3429 降到 2963，请先核实影画。':undefined,
      note:line(p.attack,cap,'增益所需初始攻击')+'只看初始值，达标后优先保住回能。'}
  },
  '1321':({stats:p,base})=>({
    targets:direct('fire',1),invest:p.crit>=.75?['critDamage','fire','pen','attack']:['crit','critDamage','fire','pen','attack'],
    review:base.mindscape===undefined?unknownCrit:undefined,
    note:percentLine(p.crit,.55)+'牵缠期间另加 25%，合计 '+pct(p.crit+.25)+'。额外能力需 80%，窗口外另算。',
  }),
  '1331':()=>anomaly('ether','异常精通没有已核实的低位上限。保住 4 号精通和 6 号掌控，异放取决于队伍异常类型。'),
  '1361':({stats:p})=>({
    targets:[target('crit',.9,[.4]),...keys('impact','dazeBonus','attack','electric')],
    invest:['crit','impact'],note:percentLine(p.crit,.9)+'额外能力生效时，超过 40% 的部分转为追加失衡，90% 封顶。保留冲击力。',
  }),
  '1371':({stats:p,base,four})=>{
    const phase=critStages(base,p,four)!
    return {
      targets:[target('crit',1-base.entryBonus),...keys('sheerForce','hp','critDamage','ether','attack')],
      invest:phase.active>=1-1e-7?['hp','critDamage','ether']:['hp','crit','critDamage','ether'],
      review:base.mindscape===undefined?unknownCrit:undefined,
      note:'贯穿力由 10% 生命和 30% 攻击转化，穿透和回能不参与。'+
        (base.entryBonus?'一影入场暴击率 '+pct(phase.entry)+'。':'')+
        (four==='33100'?'云岿三层时暴击率 '+pct(phase.active)+'。':'未穿云岿四件，不计三层暴击。'),
    }
  },
  '1401':({stats:p})=>anomaly('physical','异常掌控 '+(+p.mastery.toFixed(1))+
    '。额外能力生效时，超过 140 的每点掌控另转 1.6 精通。',['mastery','proficiency','physical','attack','pen']),
  '1411':({stats:p})=>({
    targets:[target('attack',3000),target('mastery',200),target('energy')],invest:['attack','mastery'],
    note:line(p.attack,3000,'初始攻击')+line(p.mastery,200,'初始掌控')+'不预支音擎的局内掌控。',
  }),
  '1431':({stats:p,base,four})=>{
    const phase=critStages(base,p,four)!
    return {
      targets:direct('physical',1-base.entryBonus),invest:['attack','critDamage','physical','pen'],
      review:base.mindscape===undefined?'影画会影响 5 号位路线，请先核实。':undefined,
      note:'合道入场暴击率 '+pct(phase.entry)+'。'+(four==='33500'?
        '帷幕内且自身开启或延长帷幕后，两项同时生效时约 '+pct(phase.active)+'。只在这一段按初始 '+
          pct(1-base.entryBonus-.2)+' 达到满暴。':'未穿沧浪四件，不能套用 50% 初始暴击线。')+
        ((base.mindscape??0)>=1?'影画提供无视防御，5 号穿透与物伤仍需结合敌人判断。':''),
    }
  },
  '1451':({stats:p,selection:s})=>({
    targets:[target('hp',24000),target('energy')],invest:s.rotationShort?['energy']:['hp'],
    note:line(p.hp,24000,'初始生命')+'按破暗 12 级参考，局内生命不计入。其他等级先核对技能。',
  }),
  '1601':sharp('1601'),'1611':sharp('1611'),
}
