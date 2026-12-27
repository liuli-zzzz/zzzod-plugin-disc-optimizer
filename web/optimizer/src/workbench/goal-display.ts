import type {Metric,Goal} from './role-goals'
import type {Panel} from './role-panel'
import {number} from './inventory'

const labels:Record<Metric,string>={
  sheerForce:'贯穿力',hp:'生命值',defense:'防御力',attack:'攻击力',primaryAttack:'攻击力（不计小攻击副词条）',fire:'火伤',ice:'冰伤',electric:'电伤',ether:'以太伤',
  wind:'风伤',physical:'物伤',crit:'暴击率',critDamage:'暴伤',entryCrit:'入场暴击率',windowCrit:'触发期暴击率',
  mastery:'异常掌控',proficiency:'异常精通',energy:'回能 / 秒',impact:'冲击力',dazeBonus:'失衡加成',
  pen:'穿透率',flatPen:'穿透值',
}
const flat=new Set<Metric>(['sheerForce','hp','defense','attack','primaryAttack','mastery','proficiency','impact','flatPen','energy'])
export function metricLabel(key:Metric){return labels[key]}
export function metricValue(key:Metric,v:number){
  return flat.has(key)?number(v,key==='energy'?3:2):number(v*100,2)+'%'
}
export function gains(goal:Goal,from:Panel,to:Panel){
  return goal.targets.flatMap(({key,limit,milestones})=>{
    const a=from[key],b=to[key]
    if(Math.min(b,limit??Infinity)<=Math.min(a,limit??Infinity)+1e-7)return []
    const crossed=[...(milestones??[]),...(limit===undefined?[]:[limit])].some(m=>a<m&&b+1e-7>=m)
    return [labels[key]+' '+metricValue(key,a)+' → '+metricValue(key,b)+(crossed?'（达标）':'')]
  }).join('，')
}
