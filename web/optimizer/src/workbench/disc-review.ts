import { PropertyType as P, Rarity } from '../model/base'
import type { DriveDisk } from '../model/drive-disk'
import { discGuides, type DiscGuide } from './disc-guides'

export type ReviewKind='lock'|'trash'|'keep'|'locked'|'trashed'
export interface Review { kind:ReviewKind; reason:string }
const guides=new Map<string,DiscGuide[]>()
for(const g of Object.values(discGuides)){
  for(const set of new Set([...g.four,...g.two])){
    if(!guides.has(set))guides.set(set,[])
    guides.get(set)!.push(g)
  }
}

const allowed=new Set([P.CRIT_,P.CRIT_DMG_,P.ANOM_PROF,P.ATK_,P.ATK,P.PEN,P.DEF_,P.DEF,P.HP_,P.HP])
const fixed=[P.HP,P.ATK,P.DEF]
const invalid='词条待核对'
function review(d:DriveDisk,guard:string|undefined,wide:boolean):Review{
  const keep=(reason:string):Review=>({kind:'keep',reason})
  const lock=(reason:string):Review=>({kind:'lock',reason})
  if(d.locked)return {kind:'locked',reason:'已锁定，仍可参与选盘'}
  if(d.trash)return {kind:'trashed',reason:'已弃置，排除选盘'}
  if(guard || d.ownerUncertain || d.equipped_agent)return keep(guard || '有穿戴记录')
  if(d.rarity!==Rarity.S)return keep('过渡盘，按实际缺口决定')
  const stats=d.sub_stats
  const has=(p:P)=>stats.has(p)
  const total=[...stats.values()].reduce((n,v)=>n+v.value,0)
  const tiers=Math.floor(d.level/3)
  if(!Number.isInteger(d.level)||d.level<0||d.level>15||total<tiers+3||total>tiers+4||
      (tiers>0&&stats.size!==4)||stats.size<3 || stats.size>4 || [...stats].some(([p,v])=>!allowed.has(p)||p===d.main_stat||
      !Number.isInteger(v.value)||v.value<1||d.level===0&&v.value!==1) ||
      d.position<=3 && d.main_stat!==fixed[d.position-1])return keep(invalid)
  const fits=(guides.get(d.game_id)??[]).filter(g=>d.position<=3||g.main[d.position]?.includes(d.main_stat))
  const crit=has(P.CRIT_),cd=has(P.CRIT_DMG_),ap=has(P.ANOM_PROF),atk=has(P.ATK_)
  // An attractive starting pair alone doesn't justify locking a failed +15.
  const units=(props:P[])=>props.reduce((n,p)=>n+(stats.get(p)?.value??0),0)
  const floor=2+Math.ceil(Math.max(0,Math.floor(d.level/3)-1)*0.75)
  const double=crit&&cd&&units([P.CRIT_,P.CRIT_DMG_])>=floor
  const pair=fits.find(g=>g.subs.includes(P.ANOM_PROF)&&g.subs.includes(P.ATK_))
  const critFit=fits.find(g=>g.subs.includes(P.CRIT_)&&g.subs.includes(P.CRIT_DMG_))
  if(double && (d.position<=3||critFit))return lock('双暴副词条'+(critFit?' · '+critFit.name:''))
  if(ap && atk && pair && units([P.ANOM_PROF,P.ATK_])>=floor)return lock('精通＋攻击% · '+pair.name)
  const principal=[P.CRIT_,P.CRIT_DMG_,P.ANOM_PROF,P.ATK_,P.DEF_,P.HP_]
  const route=fits.find(g=>{
    const hits=g.subs.filter(has)
    const core=hits.filter(p=>principal.includes(p))
    return hits.length>=3 && core.length>=2 && units(core)>=floor
  })
  if(route && (crit||cd||ap))return lock(route.name+' · 命中至少 3 种有效副词条')
  if(d.level!==0)return keep('已投入强化材料')
  if(d.position>3)return keep('4–6 号位保留主属性选择')
  if(!fits.length)return keep('暂无套装适配资料')
  if(crit||cd||ap&&atk)return keep('有单暴或精通攻击组合')
  for(const [p,label] of [[P.HP_,'生命'],[P.DEF_,'防御'],[P.ANOM_PROF,'精通'],[P.ATK_,'攻击']] as const){
    if(!has(p))continue
    const user=fits.find(g=>g.subs.includes(p) && (p!==P.ATK_ || g.subs[0]===p))
    if(user)return keep(user.name+' 可用'+label+'词条')
  }
  if((atk||ap)&&!wide)return keep('保守保留单攻击%或精通')
  return {kind:'trash',reason:atk||ap?'扩展 · 无暴，仅单攻击%或精通':'无暴击、暴伤、攻击%或精通'}
}

/** Count alternatives across the entire inventory, never just the visible page.
 * Exclude other proposed discards, disputed items and teammates' gear from reserves. */
export function reviewDiscs(discs:readonly DriveDisk[],guards:ReadonlyMap<string,string>,wide=false){
  const reviews=new Map<string,Review>()
  const spares=new Map<string,number>()
  const group=(d:DriveDisk)=>d.game_id+'-'+d.position
  for(const d of discs){
    const r=review(d,guards.get(d.id),wide)
    reviews.set(d.id,r)
    if(d.rarity===Rarity.S && !d.equipped_agent && !d.ownerUncertain && !guards.has(d.id) &&
        (r.kind==='lock'||r.kind==='keep') && r.reason!==invalid)
      spares.set(group(d),(spares.get(group(d))??0)+1)
  }
  for(const d of discs){
    const r=reviews.get(d.id)!
    if(r.kind!=='trash')continue
    const count=spares.get(group(d))??0
    if(count<2)reviews.set(d.id,{kind:'keep',reason:'同套同号位备用不足 2 张'})
    else r.reason+=' · 另有 '+count+' 张备用'
  }
  return reviews
}
