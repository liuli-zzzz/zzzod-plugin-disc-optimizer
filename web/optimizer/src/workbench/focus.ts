import { coreWindow } from '../optimizer/core/vanguard'
import { baseSharpRule, initialConversion, type VanguardId } from '../optimizer/core/sharp'
import type { RoleBase, Panel } from './role-panel'
import { miyabi, fufu } from './role-rules'

/** Known entry bonuses only. Enemy debuffs, sets and temporary states never
 * contribute to the character's initial stats or Miyabi's frost threshold. */
export function entryBonusFor(id:string,core:number,cinema?:number){
  if(id==='1431')return core>0?.15+(core-1)*.025:0
  if(cinema===undefined)return 0
  if(id==='1091'&&cinema>=2)return miyabi.m2Crit
  if(id==='1391'&&cinema>=1)return fufu.m1Crit
  if(id==='1371'&&cinema>=1)return .1
  return 0
}

export function sharpCrit(id:VanguardId,core:number,p:Panel,four?:string){
  const set=four==='34200'?(p.defense>=1800?.16:p.defense>=1000?.08:0):four==='34300'?.12:0
  const conversion=initialConversion(p.critDamage,baseSharpRule(id))
  const entry=p.crit+conversion+set
  return {entry,active:entry+coreWindow(id,core).crit,conversion,set}
}

/** A fully triggered state is a separate bound. Do not discard gear that
 * improves that bound at the expense of the less favourable state. */
export function critStages(base:RoleBase,p:Panel,four?:string){
  const entry=p.entryCrit
  switch(base.gameId){
    case '1091':return {entry,active:entry+(four==='32700'?miyabi.branchCrit:0),limit:1,
      label:four==='32700'?'折枝触发':'未穿折枝四件'}
    case '1371':return {entry,active:entry+(four==='33100'?.12:0),limit:1,
      label:four==='33100'?'云岿三层':'未穿云岿四件'}
    case '1431':return {entry,active:entry+(four==='33500'?.2:0),limit:1,
      label:four==='33500'?'沧浪两项同时生效':'未穿沧浪四件'}
    case '1601':return {...sharpCrit('1601',base.core,p,four),limit:2,label:'极昼'}
  }
}
