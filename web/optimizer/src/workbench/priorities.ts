import type { DriveDisk } from '../model/drive-disk'
import type { SetBonus } from '../optimizer/core/arrange'

export type Equipped=(DriveDisk|undefined)[]
export type Quality={
  value:number
  atCap:number
  main:number
  usable:number
  fit:boolean
  priority:number
  growth:number
  useful:number
}

export function describe(discs:Equipped) {
  const counts=new Map<string,number>()
  for(const d of discs)if(d)counts.set(d.game_id,1+(counts.get(d.game_id)??0))
  const four=[...counts].find(([,n])=>n>=4)?.[0]
  const two=[...counts].filter(([,n])=>n>=2&&n<4).map(([id])=>id)
  return {four,two,counts}
}

export function preference(discs:Equipped,read:(disk:DriveDisk)=>Quality,bonus:SetBonus) {
  const stats=discs.reduce((n,d)=>n+(d?read(d).value:0),0)
  let sets=0
  for(const [id,n] of describe(discs).counts)sets+=bonus(id,n)
  return {stats,sets,total:stats+sets}
}

// Changes into a different set are shown as one action. Each same-set
// improvement is independent. This avoids dismantling a four-piece halfway.
export function changes(before:Equipped,after:DriveDisk[],read:(d:DriveDisk)=>Quality,bonus:SetBonus) {
  const old=preference(before,read,bonus)
  const replacements=after.filter((d,i)=>d.id!==before[i]?.id)
  const same=replacements.filter(d=>before[d.position-1]?.game_id===d.game_id)
  const together=replacements.filter(d=>before[d.position-1]?.game_id!==d.game_id)
  const groups=same.map(d=>[d])
  if(together.length)groups.push(together)
  return groups.map(discs=>{
    const temp=before.slice()
    for(const d of discs)temp[d.position-1]=d
    const next=preference(temp,read,bonus)
    const fixedMain=discs.some(d=>d.position>3&&read(d).fit&&before[d.position-1]&&
      !read(before[d.position-1]!).fit)
    const reason=discs.some(d=>!before[d.position-1])?'填补空位':
      next.sets>old.sets?'凑齐推荐套装':fixedMain?'补合适的主属性':
      next.stats>old.stats?'现有主副属性更合适':'满足手选或可用条件'
    return {discs,reason,gain:next.total-old.total}
  }).sort((a,b)=>b.gain-a.gain||a.discs[0].position-b.discs[0].position)
}

export function upgradeStep(now:DriveDisk[],d:DriveDisk,read:(d:DriveDisk)=>Quality) {
  const q=read(d)
  if(d.level>=d.levelCap||!q.fit||q.growth<=0)return
  const next=Math.min(d.levelCap,(Math.floor(d.level/3)+1)*3)
  return {
    disc:d,current:now[d.position-1].id===d.id,next,
    from:d.mainAt(d.level),to:d.mainAt(next),
    useful:q.useful,growth:q.growth,priority:q.priority,
    nextGain:Math.round(1e6*q.growth*(next-d.level)/(d.levelCap-d.level))/1e6,
  }
}

/**
 * Only guaranteed main-stat growth is credited. Select a final layout under
 * the same constraints, then take ONE step towards it and recheck after the roll.
 * Never recommend dumping materials into a temporary item it replaces.
 */
export function upgradeOrder(now:DriveDisk[],target:DriveDisk[],read:(d:DriveDisk)=>Quality,pinned:Record<number,string>={}) {
  const steps=[]
  const changing=target.filter((d,i)=>d.id!==now[i].id)
  for(const d of target) {
    if(pinned[d.position])continue
    const item=upgradeStep(now,d,read)
    if(item)steps.push(item)
  }
  // Rank the very next checkpoint before remaining potential. A +8 to +9
  // projection earns only one level of growth, even on a promising disc.
  steps.sort((a,b)=>b.nextGain-a.nextGain||Number(b.current)-Number(a.current)||
    a.priority-b.priority||b.growth-a.growth||b.useful-a.useful||a.disc.position-b.disc.position)
  return {steps,changing,target}
}
