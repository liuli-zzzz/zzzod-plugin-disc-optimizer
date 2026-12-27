import { PropertyType as T, Rarity } from '../model/base'
import type { DriveDisk } from '../model/drive-disk'
import { arrange, indexPicks } from '../optimizer/core/arrange'
import { TWO_PIECE } from '../optimizer/core/set-rules'
import { remielleAttackPreference,type DiscGuide } from './disc-guides'
import { constraints, type candidates, type Selection } from './inventory'
import { describe, upgradeStep, type Quality } from './priorities'
import { enginePending, attackTier, BLOOD, BRANCH, KING, panel, PUFFER, reaches, supports, type Panel, type RoleBase } from './role-panel'
import { displayOnly,unverifiedGoal,rules,benefit as benefitScore,type Goal } from './role-goals'
import { searchCarry } from './carry-search'
import { visitLayouts } from './role-search'
import { fufuPlan } from './fufu'
import { entryDependent, fufu, maxTier, meaningfulGain, miyabi, minSwapGain } from './role-rules'

type Pool=ReturnType<typeof candidates>
type Read=(d:DriveDisk)=>Quality
type Route={key:NonNullable<Selection['miyabiRoute']>;name:string;main:T}
export const routes:Route[]=[
  {key:'pen',name:'穿透率',main:T.PEN_},
  {key:'ice',name:'冰伤',main:T.ICE_DMG_},
  {key:'attack',name:'攻击',main:T.ATK_},
]
export type Alternative={route:Route;cards:DriveDisk[];stats:Panel}
type PlanInput={
  id:string;s:Selection;pool:Pool;baselinePool:Pool;guide:DiscGuide;quality:Read;two:string[]
  base:RoleBase;fallback:DriveDisk[];fill?:boolean;primaryOnly?:boolean
}
function legal(cards:DriveDisk[],s:Selection,pool:Pool) {
  if(cards.length!==6||!cards.every((d,i)=>pool.selected[i].some(x=>x.id===d.id)))return false
  return allowedSets(describe(cards),s)
}
function allowedSets(sets:ReturnType<typeof describe>,s:Selection) {
  const {targetSetId}=constraints(s)
  if(targetSetId&&sets.four!==targetSetId)return false
  if(s.pairs.length&&!sets.two.some(id=>s.pairs.includes(id)))return false
  if(s.pattern==='fourTwo'&&(!sets.four||sets.two.length!==1))return false
  if(s.pattern==='threePairs'&&sets.two.length!==3)return false
  return !(s.pattern==='noFour'&&sets.four)
}
function arrangeFor(input:PlanInput,rank:(d:DriveDisk)=>number|undefined,bonus:(set:string,n:number)=>number){
  const {pool,s}=input
  const rows=pool.selected.map(row=>row.flatMap(d=>{
    const value=rank(d)
    if(value===undefined)return []
    const keep=Number(pool.equipped[d.position-1]?.id===d.id)
    return [{id:d.id,item:d,setId:d.game_id,value:Math.round(value*100)*8+keep}]
  }))
  if(rows.some(row=>!row.length))return
  return arrange(indexPicks(rows),{targetSetId:constraints(s).targetSetId,requiredPairs:s.pairs,pattern:s.pattern},
    (set,n)=>Math.round(bonus(set,n)*100)*8)
}

function supportPlan(input:PlanInput,existing?:DriveDisk[]) {
  const {s,guide,pool,quality}=input
  const preferred=s.preferredFour
  const usable=(cards:DriveDisk[])=>{
    const set=describe(cards).four
    return !!set&&supports.includes(set)&&(!preferred||preferred===set)&&cards[5].main_stat===T.ENER_REGEN_
  }
  // A functioning support set doesn't need replacing for more offensive rolls.
  const ready=existing&&usable(existing)?existing:undefined
  if(ready&&!s.rotationShort)return ready
  if(ready){
    // Maximise guaranteed recharge on the SAME support set. Compare the total:
    // a stronger main may cost a 20% two-piece. Preserve slots on ties.
    const four=describe(ready).four
    const better=arrangeFor({...input,s:{...s,four:four!}},d=>{
      if(d.position===6&&d.main_stat!==T.ENER_REGEN_)return
      return d.position===6?Math.round(d.mainAt(d.level)*1e5):0
    },(set,n)=>n>=2?Math.round((TWO_PIECE[set]?.ENER_REGEN_??0)*1e5):0)
    return better&&meaningfulGain(panel(input.base,ready).energy,panel(input.base,better).energy)?better:ready
  }
  // Four-piece utility and a usable slot 6 come first. Among equally
  // charged slot-6 options, preserve known gear before changing support sets.
  return arrangeFor(input,d=>{
    const keep=pool.equipped[d.position-1]?.id===d.id
    const energy=d.position===6&&d.main_stat===T.ENER_REGEN_
    return (energy?1e9+Math.round(d.mainAt(d.level)*1e4)*10000:0)+
      (keep?1e6:0)+(quality(d).fit?50:0)+d.level
  },(set,n)=>{
    const i=guide.four.indexOf(set)
    if(n>=4&&i>=0)return 1e10+(preferred===set?2e9:0)+(3-i)*1e5
    return n>=2&&['33400','31600','34400'].includes(set)?1e4:0
  })??input.fallback
}

function miyabiPlans(input:PlanInput):Alternative[] {
  const {s,base,quality,guide,two}=input
  const four=s.four||s.preferredFour||BRANCH
  const out:Alternative[]=[]
  for(const route of routes) {
    // A representative per 5th-slot route. Keep all 5th-slot choices on
    // equal footing and account for the 4th-slot crit/crit DMG tradeoff.
    const choices:Alternative[]=[]
    for(const main4 of guide.main[4]) {
      const cards=arrangeFor(input,d=>{
        if(d.position===5&&d.main_stat!==route.main||d.position===4&&d.main_stat!==main4)return
        if(!quality(d).fit)return
        return quality(d).usable+quality(d).main*(d.position===2?6:d.position>=4?8:0)
      },(set,n)=>n>=4&&set===four?200:
        n>=2&&n<4&&two.includes(set)?(set===PUFFER&&route.key==='pen'?40:12):0)
      if(!cards)continue
      choices.push({route,cards,stats:panel(base,cards)})
    }
    function rank(a:Alternative){
      const sets=describe(a.cards)
      const stat=a.stats
      const enough=reaches(stat.entryCrit,miyabi.frostCap)
      return (sets.four===four?1000:0)+(sets.two.some(id=>two.includes(id))?100:0)+
        (route.key==='pen'&&sets.two.includes(PUFFER)?100:0)+(enough?45:0)+
        Math.min(miyabi.frostCap,stat.entryCrit)*25+a.cards.reduce((n,d)=>n+quality(d).usable+quality(d).main*5,0)
    }
    if(choices.length)out.push(choices.sort((a,b)=>rank(b)-rank(a))[0])
  }
  return out
}

// A controlled comparison keeps both set bonuses and all other slots fixed.
// This view must never restrict the automatic search or its spare checks.
function fifthOnly(input:PlanInput,existing:DriveDisk[]):Alternative[]{
  const {base,pool,quality}=input
  const worn=existing[4]
  return routes.flatMap(route=>{
    const options=pool.selected[4].filter(d=>d.game_id===worn.game_id&&d.main_stat===route.main)
    const best=route.main===worn.main_stat?worn:options.sort((a,b)=>quality(b).value-quality(a).value||
      a.id.localeCompare(b.id))[0]
    if(!best)return []
    const cards=existing.slice()
    cards[4]=best
    return [{route,cards,stats:panel(base,cards)}]
  })
}

// Avoid presenting a different distribution of valuable stats as an upgrade.
// The 80% conversion ceiling isn't a cap on critical hits.
export function dominates(before:Panel,after:Panel,swap=false){
  let gain=false
  for(const stat of ['attack','entryCrit','critDamage','ice','pen','flatPen','proficiency','mastery','energy'] as const){
    const limit=stat==='entryCrit'?miyabi.directCap:Infinity
    const delta=Math.min(after[stat],limit)-Math.min(before[stat],limit)
    if(delta< -1e-7)return false
    if(delta>1e-7&&(!swap||stat!=='flatPen'&&meaningfulGain(before[stat],before[stat]+delta)||
      stat==='entryCrit'&&before.entryCrit<miyabi.frostCap&&after.entryCrit>=miyabi.frostCap))gain=true
  }
  return gain
}

function keepMiyabi(input:PlanInput,existing:DriveDisk[],alt?:Alternative) {
  const {pool,base}=input
  const prev=panel(base,existing)
  const upgrades:DriveDisk[][]=[]
  if(alt&&describe(alt.cards).four===BRANCH&&dominates(prev,alt.stats,true))upgrades.push(alt.cards)
  // Include modest, unambiguous upgrades the representative can miss.
  for(const [i,d] of existing.entries()){
    for(const other of pool.selected[i]){
      if(other.id===d.id||other.game_id!==d.game_id||other.main_stat!==d.main_stat)continue
      const trial=existing.slice()
      trial[i]=other
      if(dominates(prev,panel(base,trial),true))upgrades.push(trial)
    }
  }
  return upgrades.sort((a,b)=>b.reduce((sum,d)=>sum+input.quality(d).value,0)-
    a.reduce((sum,d)=>sum+input.quality(d).value,0))[0]??existing
}

function goalsFor(input:PlanInput,cards:DriveDisk[],stats:Panel){
  if(displayOnly(input.id))return unverifiedGoal(input.id)
  return rules[input.id]?.({base:input.base,selection:input.s,stats,four:describe(cards).four})
}

// Keep an active four-piece and protect each established pair. A replacement
// pair must offer the same effect, or have its old effect measured by this goal.
const measured:Record<string,string[]>={
  ATK_:['attack','sheerForce'],HP_:['hp','sheerForce'],DEF_:['defense'],CRIT_:['crit'],CRIT_DMG_:['critDamage'],
  IMPACT_:['impact'],ENER_REGEN_:['energy'],PEN_:['pen'],ANOM_MAS_:['mastery'],ANOM_PROF:['proficiency'],
  WIND_DMG_:['wind'],FIRE_DMG_:['fire'],ICE_DMG_:['ice'],ELECTRIC_DMG_:['electric'],PHYSICAL_DMG_:['physical'],
  ETHER_DMG_:['ether'],DAZE_INC_:['dazeBonus'],
}
function chooseReviewed(input:PlanInput,existing?:DriveDisk[]){
  const {pool,base,s,guide,fallback,quality}=input
  if(!existing||s.preferredFour&&describe(existing).four!==s.preferredFour)
    return {cards:fallback,reason:'按可用盘、套装和手选限制列出方案。'}
  const before=panel(base,existing)
  const goal=goalsFor(input,existing,before)!
  if(goal.review||base.missingEngineStats||enginePending(base)||pool.uncertainSlots.length)
    return {cards:existing,reason:goal.review??'先核对穿戴，保留已识别的盘。'}
  const worn=existing
  const old=describe(worn)
  const unmeasured=old.two.filter(id=>Object.keys(TWO_PIECE[id]??{}).some(key=>
    !goal.targets.some(t=>measured[key]?.includes(t.key))))
  let best=existing,highest=0,fewest=0
  const mustChange=worn.flatMap((d,i)=>pool.selected[i].some(x=>x.id===d.id)?[]:[i])
  let tradeoff=false,minor=false
  function consider(cards:DriveDisk[]){
    if(mustChange.some(i=>cards[i].id===worn[i].id))return
    let changed=0
    for(let i=0;i<6;i++)if(cards[i].id!==worn[i].id){
      if(!quality(cards[i]).fit)return
      changed++
    }
    if(!changed)return
    const sets=describe(cards)
    if(!allowedSets(sets,s))return
    if(old.four?sets.four!==old.four:sets.four&&!guide.four.includes(sets.four))return
    if(sets.two.length+Number(!!sets.four)<old.two.length+Number(!!old.four))return
    if(unmeasured.some(id=>(sets.counts.get(id)??0)<2))return
    const after=panel(base,cards)
    // The new slot-6 comparisons credit a verified conversion, not a raw stat gain.
    if(input.id==='1581'&&base.mindscape===undefined&&Math.abs(after.pen-before.pen)>1e-7)return
    if(input.id==='1511'&&after.impact<before.impact&&
      (cards[5].main_stat!==T.ANOM_MAS_||after.mastery<=before.mastery))return
    if(input.id==='1561'&&after.mastery<before.mastery&&
      (cards[5].main_stat!==T.ENER_REGEN_||after.energy<=before.energy))return
    const tradeEnergy=input.id==='1121'&&s.rotationShort&&changed===1&&cards[5].id!==worn[5].id&&
      cards[5].main_stat===T.ENER_REGEN_&&worn[5].main_stat!==T.ENER_REGEN_&&after.energy>before.energy
    if(input.primaryOnly){
      const core=(p:Panel)=>({...p,attack:p.primaryAttack,flatPen:0})
      if(!benefitScore(goal,core(before),core(after),'swap'))return
    }
    const score=tradeEnergy?1+(after.energy-before.energy)/after.energy:
      benefitScore(goal,before,after,!old.four&&sets.four?'check':'swap')
    if(!score){
      if(!minor&&benefitScore(goal,before,after)>0)minor=true
      if(!tradeoff&&goal.targets.some(t=>Math.min(after[t.key],t.limit??Infinity)>
        Math.min(before[t.key],t.limit??Infinity)+1e-7))tradeoff=true
      return
    }
    const priority=score+Number(!old.four&&!!sets.four)*10
    if(priority<highest-1e-7)return
    if(Math.abs(priority-highest)<=1e-7){
      if(changed>fewest)return
      if(changed===fewest){
        const first=cards.findIndex((d,i)=>d.id!==best[i].id)
        if(first<0||cards[first].id>best[first].id)return
      }
    }
    // An improvement that enters an unverified window cannot trigger an automatic swap.
    if(goalsFor(input,cards,after)?.review)return
    highest=priority
    fewest=changed
    best=cards.slice()
  }
  const search=visitLayouts(pool.selected,existing,fallback,quality,consider)
  return {cards:best,search,reason:highest?
    (input.id==='1511'&&panel(base,best).impact<before.impact?'换掌控盘后，算入超过 110 的整点转化，预计冲击更高。':
     input.id==='1561'&&panel(base,best).mastery<before.mastery?'换回能盘后，核心转化可补回减少的初始掌控。':
     fewest>1?'这几张需一起换，整套复算后关键属性才有保障。':'换入现成盘能提高关键属性，其他受保护的面板不降低。'):
    minor?'关键属性提升很小，也没有跨过新门槛，保留现穿。':
    tradeoff?'其他方案提高一项属性时会损失另一项，先保留现穿。':
    '已检查的候选没有明确提升，保留现穿。'}
}

function choose(input:PlanInput,existing?:DriveDisk[]){
  const {id,s,base,guide,pool,quality,two,fallback}=input
  const alternatives:Alternative[]=[]
  if(displayOnly(id))return {cards:existing??fallback,reason:unverifiedGoal(id).note,alternatives}
  if(rules[id])return {...chooseReviewed(input,existing),alternatives}
  let cards=fallback
  let reason=''
  if(id==='1031'){
    cards=supportPlan(input,existing)
    const four=describe(cards).four
    const er=cards[5].main_stat===T.ENER_REGEN_
    reason=!four||!supports.includes(four)?'没有配齐可触发的支援四件套，先补套装。':
      !er?'缺 6 号回能，先找同套或能保住四件效果的回能盘。':
      s.rotationShort?(cards!==existing?'先试用现成回能方案，保留材料，实战再看循环。':'保留支援套与回能主属性，未找到同套下回能更高的现成方案。'):
      '支援四件套和 6 号回能都在。只要循环够用，不用为输出副词条换盘。'
  }else if(id==='1091'){
    const full=miyabiPlans(input)
    alternatives.push(...(s.onlySlot5?(existing?fifthOnly(input,existing):[]):full))
    const preferred=alternatives.find(row=>row.route.key===s.miyabiRoute)
    const same=full.find(row=>row.route.main===existing?.[4].main_stat)
    const current=existing&&describe(existing)
    const ready=!!existing&&current?.four===BRANCH&&(current.two.some(k=>two.includes(k))||(current.counts.get(BRANCH)??0)>4)&&
      existing.every(d=>quality(d).fit)&&(!s.preferredFour||s.preferredFour===BRANCH)
    if(ready&&!preferred){
      cards=keepMiyabi(input,existing,same)
      reason=cards===existing?'当前主属性、套装搭配合理。其他候选有属性取舍，未发现明确占优的替换。':
        '同一路线下有不降低关键面板的替换。'
    }else if(preferred) {
      cards=preferred.cards
      reason='对照 5 号位的'+preferred.route.name+'路线。请结合队友和敌人比较，返回自动判断可查看现穿建议。'
    }else {
      const related=full.find(a=>a.route.main===fallback[4].main_stat)
      cards=related&&describe(related.cards).four===(s.four||s.preferredFour||BRANCH)?related.cards:fallback
      reason='先匹配套装和主属性，再看烈霜积蓄所需的暴击率。不同路线随队友和敌人而变。'
    }
  }else{
    const worn=existing&&describe(existing).four
    const four=constraints(s).targetSetId||s.preferredFour||(worn===BLOOD?BLOOD:KING)
    const setName=four===BLOOD?'赤翼夜曲':'山大王'
    // A guessed weapon can change both threshold verdicts even at full core.
    const uncertain=!base.core||enginePending(base)
    if(uncertain&&existing&&!s.preferredFour&&!constraints(s).targetSetId){
      return {cards:existing,alternatives,reason:'先展示现穿。确认实际音擎后，再按初始攻击与暴击率判断。'}
    }
    const old=existing&&panel(base,existing)
    if(existing&&old?.needsCrit&&four===worn&&!s.fufuAttackPreview&&entryDependent(old.crit,base.mindscape)){
      return {cards:existing,alternatives,reason:base.mindscape===undefined?
        '请先确认影画。一影入场的额外暴击可能改变判断，先保留现穿。':
        '只有算进入场暴击才到线，套装触发时读取哪一层仍待核实。保留现穿和材料。'}
    }
    const preserve=old?.needsCrit&&four===worn&&reaches(old.crit,fufu.crit)&&!s.fufuAttackPreview?old:undefined
    const result=fufuPlan(pool,s,base,four,quality,preserve)
    cards=result??(preserve?existing!:fallback)
    if(preserve&&existing&&!result){
      reason='未找到能保住暴击条件、攻击档位、冲击力和失衡加成的调整，先保留现穿。'
    }else{
      const stats=panel(base,cards)
      const actual=stats.blood?'赤翼夜曲':'山大王'
      reason=!stats.needsCrit?'当前四件套没有 50% 暴击门槛。':
        entryDependent(stats.crit,base.mindscape)?'先核对影画与套装触发，再决定是否补暴击率。':
        !reaches(stats.crit,fufu.crit)?'目前未达到'+actual+'的额外增益条件，优先补暴击率。':
        attackTier(stats.attack)<maxTier?'已满足'+actual+'的暴击条件。优先保住暴击率，再看能否补到下一档初始攻击力。':
        actual+'暴击条件和初始攻击力上限都满足，优先保留冲击力。'
      if(existing&&old?.needsCrit&&four===worn&&result){
        // Keep an equivalent build if no threshold, tier, impact or daze improves.
        const sameCrit=reaches(old.crit,fufu.crit)===reaches(stats.crit,fufu.crit)
        if(sameCrit&&attackTier(old.attack)===attackTier(stats.attack)&&!meaningfulGain(old.impact,stats.impact)&&
          !meaningfulGain(old.dazeBonus,stats.dazeBonus)){
          cards=existing
          reason=setName+'没有明确的档位或击破收益，先保留现穿。'
        }
      }
    }
  }
  return {cards,alternatives,reason}
}

function nextUpgrade(input:PlanInput,cards:DriveDisk[],stats:Panel,blocked:boolean,preview:boolean,goal?:Goal,checkedPlan=false){
  // Check one slot at a time. A spare must beat the plan after its next
  // guaranteed main-stat increase, preserving set bonuses and all constraints.
  const {base,id,quality,pool}=input
  let checked=0
  let reason=''
  const same=cards.every((d,i)=>pool.equipped[i]?.id===d.id)
  const supportReady=supports.includes(describe(cards).four??'')&&cards[5].main_stat===T.ENER_REGEN_
  const needsEnergy=['1171','1031','1111','1121','1271','1281','1421','1481'].includes(id)&&input.s.rotationShort
  const needImpact=!!goal?.needImpact&&cards[5].main_stat!==T.IMPACT_
  const needProficiency=id==='1281'&&cards[3].main_stat!==T.ANOM_PROF
  const findFirst=needProficiency||needImpact||!!needsEnergy&&(cards[5].rarity!==Rarity.S||cards[5].main_stat!==T.ENER_REGEN_||
    cards[5].level===cards[5].levelCap)
  // Do not spend on an HP main while a full-level elemental disc for the same
  // slot trades away sheer force. Neither build dominates without damage weights.
  const compareFifth=!!goal&&stats.sheerForce>0&&cards[4].main_stat===T.HP_&&
    pool.selected[4].some(d=>d.game_id===cards[4].game_id&&d.level===d.levelCap&&
      d.main_stat===(id==='1051'?T.ICE_DMG_:id==='1371'?T.ETHER_DMG_:T.FIRE_DMG_))
  // Evaluate the next checkpoint on the final set. When a swap is pending,
  // allow a new disc only after the full carry search has confirmed it.
  // An unselected spare can never be promoted as part of a pending swap.
  const inspect=blocked||goal&&findFirst?[]:id!=='1031'?pool.cards:
    input.s.rotationShort&&same&&supportReady?[cards[5]]:[]
  const steps=inspect.flatMap(d=>{
    const i=d.position-1
    if(compareFifth&&i===4)return []
    if(input.s.pinned[d.position]||d.rarity!==Rarity.S||d.game_id!==cards[i].game_id||d.level>=d.levelCap)return []
    const item=upgradeStep(cards,d,quality)
    if(!item||!same&&(!item.current||!checkedPlan&&d.id!==pool.equipped[i]?.id))return []
    if(!item.current)checked++
    const trial=cards.slice()
    trial[i]=d
    const now=item.current?stats:panel(base,trial)
    const updated=panel(base,trial,item)
    let benefit=0
    if(goal){
      if(id==='1581'&&base.mindscape===undefined&&Math.abs(updated.pen-stats.pen)>1e-7)return []
      if(id==='1611'&&d.position===5&&d.main_stat===T.DEF_&&
        (!stats.needsThorn||stats.defense>=1800||updated.defense<1800))return []
      if(d.position<4||!item.current&&benefitScore(goal,stats,now)>0)return []
      if(goalsFor(input,trial,updated)?.review)return []
      benefit=Math.min(benefitScore(goal,stats,updated,'upgrade'),benefitScore(goal,now,updated,'upgrade'))
    }else if(id==='1031'){
      if(updated.energy>stats.energy+1e-7)benefit=updated.energy-stats.energy
    }else if(id==='1391') {
      const tier=attackTier(updated.attack)
      if(!reaches(updated.impact,stats.impact)||tier<attackTier(stats.attack)||
        stats.needsCrit&&!reaches(updated.crit,Math.min(fufu.crit,stats.crit)))return []
      if(stats.needsCrit&&!reaches(Math.max(stats.crit,now.crit),fufu.crit)&&reaches(updated.crit,fufu.crit))benefit=10
      else if(tier>attackTier(Math.max(stats.attack,now.attack)))benefit=tier-attackTier(stats.attack)
    }else if(id==='1091'){
      if(![2,4,5,6].includes(d.position))return []
      if(!dominates(stats,updated)||!dominates(now,updated)||!item.current&&dominates(stats,now))return []
      benefit=!reaches(stats.entryCrit,miyabi.frostCap)&&reaches(updated.entryCrit,miyabi.frostCap)?10:
        item.nextGain
    }
    return benefit>0?[{...item,benefit,updated}]:[]
  }).sort((a,b)=>b.benefit-a.benefit||Number(b.current)-Number(a.current)||
    a.disc.position-b.disc.position||a.disc.id.localeCompare(b.disc.id)).slice(0,1)
  if(preview)reason='试配只比较现有等级，先保留材料。'
  else if(blocked)reason='参考方案按已有等级计算，核对穿戴和面板前先保留材料。'
  else if(!same)reason=checkedPlan&&cards.every(d=>d.level===d.levelCap)?
    '这六张盘都已满级，保留材料。':'先用现成盘，换完再检查下一档。'
  else if(goal)reason=compareFifth?'已有同套满级属性伤害盘，换上会影响生命和贯穿力。先对比 5 号位，暂不投入材料。':
    needProficiency?'先找不破坏套装的 4 号异常精通盘，暂不投资双暴。':
    needImpact?'先找能保住四件套的 6 号冲击盘，过渡盘先不强化。':
    findFirst?'先检查回能盘、音擎和循环，过渡盘不要追加材料。':
    '没有发现下一档能明确提高关键属性的合适盘，保留材料。'
  else if(id==='1031')reason=cards[5].main_stat!==T.ENER_REGEN_?'先找回能盘，不给过渡主属性投入材料。':
    !supportReady?'支援四件套还没配齐，先不投入材料。':
    cards[5].rarity!==Rarity.S?'先保留材料，留意 S 级回能盘。':
    cards[5].level===cards[5].levelCap?(input.s.rotationShort?'6 号回能已满。请检查音擎、核心技和技能衔接。':'方案的 6 号回能已满级。辅助不用追输出副词条。'):
      '回能足够就停。若实战循环跟不上，再检查 6 号和音擎。'
  else if(id==='1391')reason=attackTier(stats.attack)===maxTier&&(!stats.needsCrit||reaches(stats.crit,fufu.crit))?
    '关键门槛已满足，无需为多余攻击或暴击率强化。':'未发现升一档就能补过门槛的盘。'
  else reason=cards.every(d=>d.level===d.levelCap)?'六张盘都已满级，未发现值得先练的同套备选。':
    '下一档主属性没有明确收益，无需赌副词条。'
  const step=steps[0]
  const changing=step&&!step.current?[step.disc]:[]
  const target=cards.map(d=>changing[0]?.position===d.position?changing[0]:d)
  return {steps,changing,target,needProficiency,reason:step?'':reason,checked,findFirst:!!findFirst&&same&&!blocked&&!step}
}

export function rolePlan(input:PlanInput) {
  const {pool,s,base,id}=input
  const present=pool.equipped.every(Boolean)?pool.equipped as DriveDisk[]:undefined
  const existing=present&&legal(present,s,input.baselinePool)?present:undefined
  const carry=existing&&searchCarry(input,existing)
  const chosen=input.fill?{cards:input.fallback,alternatives:[],reason:'只为未识别位置提供仓库备选，已识别的盘原样保留。'}:carry?{cards:carry.cards,alternatives:id==='1091'?miyabiPlans(input):[],
    reason:carry.skippedPercent!==undefined?'整套比较指数提升不足 '+minSwapGain*100+'%，保留现穿。':
      carry.percent>1e-7?'按'+carry.window+'比较，同套装路线下优先整组更换。':
      id==='1581'?'按三异常队，初始攻击 '+Math.round(carry.wornAttack)+'，精通 '+Math.round(carry.wornProficiency)+
        (carry.wornAttack>=remielleAttackPreference?'。同档优先精通，小攻击和穿透值不单独促成换盘。':'。兼顾精通和攻击%，保留现穿。'):
      '保留现穿。其他组合没有同时通过常态和触发期比较。'}:choose(input,existing)
  const {cards,alternatives,reason}=chosen
  const search=carry?'carry' as const:'search' in chosen?chosen.search:undefined
  const stats=panel(base,cards)
  const before=present&&panel(base,present)
  const rawGoal=goalsFor(input,cards,stats)
  const stable=!!carry&&(id==='1431'||id==='1371')&&base.mindscape===undefined&&
    cards.slice(3).every(d=>d.level===d.levelCap)&&existing!.slice(3).every(d=>d.level===d.levelCap)
  const goal=stable&&rawGoal?{...rawGoal,review:undefined,invest:[],
    note:rawGoal.note+'影画未录入，已对照不同触发条件，暂不追加材料。'}:rawGoal
  const changes=cards.filter((d,i)=>d.id!==pool.equipped[i]?.id)
  const unknownSlots=pool.equipped.flatMap((d,i)=>d?[]:[i+1])
  const critDisc=cards[3]
  const trialCrit=critDisc.main_stat===T.CRIT_&&critDisc.level<critDisc.levelCap&&!s.pinned[4]?
    stats.crit+critDisc.mainAt(Math.min(critDisc.levelCap,3*(1+Math.floor(critDisc.level/3))))-critDisc.mainAt(critDisc.level):stats.crit
  const uncertainCrit=id==='1391'&&stats.needsCrit&&(entryDependent(stats.crit,base.mindscape)||
    base.mindscape===undefined&&entryDependent(trialCrit,base.mindscape))
  const provisional=(!!goal||id==='1091'||id==='1391')&&enginePending(base)||id==='1391'&&!base.core||
    id==='1031'&&!!s.rotationShort&&(base.guessed||base.wrongType)
  const missingM2=id==='1091'&&base.mindscape===undefined&&!reaches(stats.crit,miyabi.frostCap)&&
    reaches(trialCrit+miyabi.m2Crit+(stats.branch?miyabi.branchCrit:0),miyabi.frostCap)
  const unsafe=!!goal?.review||missingM2||base.missingEngineStats||provisional||uncertainCrit||!!pool.uncertainSlots.length
  const route=id==='1091'&&!!s.miyabiRoute
  const attackPreview=id==='1391'&&s.fufuAttackPreview
  const preview=route||attackPreview||s.previewCore!==undefined||s.previewEngine!==undefined||
    !!present&&(!existing||!!s.preferredFour&&describe(present).four!==s.preferredFour)
  const status=input.fill?'fill':!present||unsafe?'review':preview?'preview':changes.length?'change':'keep'
  const why=input.fill?reason:!present?'原穿戴未核实。以下是可用搭配，不能判断哪些位置一定要换。':
    base.missingEngineStats?'音擎成长资料缺失，未计入音擎属性。请先核对型号。':
    goal?.review?((provisional?'请先确认实际音擎。':'')+goal.review):
    missingM2?'二影会改变 80% 暴击判断，先核实影画。':
    provisional?'请先确认实际音擎，暂不判断替换与强化。':
    uncertainCrit?'入场暴击可能改变套装判定，先核对影画与实际触发。':
    attackPreview?'按攻击档位优先试配。请对照冲击力和两件套失衡收益，再决定取舍。':
    route&&!alternatives.some(row=>row.route.key===s.miyabiRoute)?'当前限制下没有该路线，先恢复自动判断。':
    route?reason:preview?'按手选条件试配。恢复自动判断后再决定是否换盘。':reason
  const upgrades=nextUpgrade(input,cards,stats,unsafe||!present||preview,status==='preview',goal,!!carry)
  if(input.fill)upgrades.reason=provisional?'先核对实际穿戴和音擎，再考虑强化。':'先确认缺位并装好，再考虑强化。'
  const swaps=status==='change'?[{discs:changes,reason:'按角色目标一起调整',gain:0}]:[]
  return {id,base,goal,search,carry,status,stats,before,unknownSlots,alternatives,canCompareFifth:!!existing,reason,why,provisional,uncertainCrit,
    cards,swaps,upgrades}
}
export type Diagnosis=ReturnType<typeof rolePlan>
