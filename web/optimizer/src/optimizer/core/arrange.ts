import type { PrecomputedData } from '../types/precomputed'

/**
 * One representative per (set, slot). A set may occupy any subset of the six
 * positions. Keep one best partial assignment for each occupancy and obligation.
 * This solves an additive preference, never the nonlinear combat objective.
 */
export type LayoutRules = Pick<PrecomputedData,
  'pattern'|'targetSetId'|'allowedFour'|'requiredPairs'>
export interface SlotPick<T> {
  item:T
  id:string
  setId:string
  value:number
}
export type SetBonus = (setId:string, count:number)=>number

const ALL=63, HAS_FOUR=64, HAS_PAIR=128
const count=Array.from({length:64},(_,m)=>m.toString(2).split('1').length-1)
const positions=Array.from({length:64},(_,m)=>[0,1,2,3,4,5].filter(i=>m&(1<<i)))
export const pairSlots=positions.filter(row=>row.length===2)

function byId(a:string,b:string) { return a<b?-1:a>b?1:0 }

export function indexPicks<T>(slots:SlotPick<T>[][]) {
  if(slots.length!==6)throw Error('需要六个盘位')
  const sets = new Map<string,SlotPick<T>[]>()
  for(const [slot,row] of slots.entries())for(const p of row) {
    if(!Number.isFinite(p.value))throw Error('无法比较这张驱动盘')
    let cards=sets.get(p.setId)
    if(!cards) { cards=[];sets.set(p.setId,cards) }
    const old=cards[slot]
    if(!old||p.value>old.value||(p.value===old.value && p.id<old.id))cards[slot]=p
  }
  return [...sets.entries()].sort(([a],[b])=>byId(a,b))
}

export function fitsFour(id:string,r:LayoutRules) {
  return r.pattern!=='noFour' && r.pattern!=='threePairs'
    && (!r.targetSetId || r.targetSetId===id)
    && (!r.allowedFour?.length || r.allowedFour.includes(id))
}

export function arrange<T>(groups:ReturnType<typeof indexPicks<T>>,rules:LayoutRules,bonus:SetBonus) {
  const needFour=!!(rules.targetSetId || rules.allowedFour?.length || rules.pattern==='fourTwo')
  const needPair=!!rules.requiredPairs?.length
  const goal=ALL|(needFour?HAS_FOUR:0)|(needPair?HAS_PAIR:0)
  type State={score:number;cards:SlotPick<T>[]}
  let states=new Map<number,State>([[0,{score:0,cards:[]}]])
  for(const [id,items] of groups) {
    const offered=items.reduce((m,_,slot)=>m|(1<<slot),0)
    const allowFour=fitsFour(id,rules)
    const required=rules.requiredPairs?.includes(id)
    const score=new Float64Array(64)
    const flags=new Int16Array(64)
    for(let part=offered;part;part=(part-1)&offered) {
      const n=count[part]
      if(n>=4&&!allowFour || rules.pattern==='threePairs'&&n!==2 ||
        rules.pattern==='fourTwo'&&n!==4&&n!==2) {
        flags[part]=-1
        continue
      }
      // A four-piece set cannot also fulfil the second, distinct pair.
      flags[part]=n>=4&&needFour?HAS_FOUR:n>=2&&n<4&&required?HAS_PAIR:0
      let value=bonus(id,n)
      for(const slot of positions[part])value+=items[slot].value
      score[part]=value
    }
    // Do not consume a set twice. Only read states from before this set.
    const next=new Map(states)
    for(const [mask,state] of states) {
      const free=offered&~mask
      for(let part=free;part;part=(part-1)&free) {
        if(flags[part]===-1)continue
        const key=mask|part|flags[part]
        const total=state.score+score[part]
        const previous=next.get(key)
        if(previous && previous.score>=total)continue
        const cards=state.cards.slice()
        for(const slot of positions[part])cards[slot]=items[slot]
        next.set(key,{score:total,cards})
      }
    }
    states=next
  }
  return states.get(goal)?.cards.map(c=>c.item)
}
