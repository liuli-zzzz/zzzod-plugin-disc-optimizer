import { clamp01 } from './combat-math'

/** A calculation always starts with raw character, engine, disc and two-piece stats. */
export type SharpRule = {
  agent:'1601'|'1611'
  initialConversion:number
  sharpCrit:number
  /** Damage bonus per unit of critical rate exceeding 100%, capped at +50 points. */
  overflow:number
}

export type VanguardId=SharpRule['agent']
export function isVanguard(id:string):id is VanguardId {return id==='1601'||id==='1611'}
export function baseSharpRule(agent:VanguardId):SharpRule {
  return {agent,initialConversion:.35,sharpCrit:1.50,overflow:0}
}

/** One real move or one group of identical Maim events in a single window. */
export type SharpEvent = {
  window:string
  weight:number
  crit:number
  ignore:number
  resIgnore:number
  count:number
  maim:boolean
  ember:number
  settle:boolean
}
export type SharpDetail = SharpEvent & {
  p1:number
  p2:number
  sharpCrit:number
  sharpMultiplier:number
  overflowBonus:number
  accrued:number
  released:number
}

export function initialConversion(cd:number,rule:SharpRule) {
  return Math.max(0,cd)*rule.initialConversion
}

export function sharpExpectation(crit:number,bonus:number) {
  return (1+clamp01(crit)*bonus)*(1+clamp01(crit-1)*bonus)
}

export function overflowDamage(rate:number,rule:SharpRule) {
  return Math.min(.5,Math.max(0,rate-1))*rule.overflow
}

export function validateSharp(rule:SharpRule,event:SharpEvent|undefined,element:number) {
  if (!event || !['1601','1611'].includes(rule.agent) || (rule.agent==='1601'?201:203)!==element)
    throw Error('锋御招式与角色属性不符')
  if (![rule.initialConversion,rule.sharpCrit,rule.overflow,event.weight,event.crit,event.ignore,
    event.resIgnore,event.ember].every(n=>Number.isFinite(n) && n>=0) ||
    event.weight>1 || !Number.isInteger(event.count) || event.count<1 || event.count>3)
    throw Error('锋御倍率、覆盖率或残痕层数无效')
}
