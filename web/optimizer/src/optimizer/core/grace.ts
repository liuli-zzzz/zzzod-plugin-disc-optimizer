import { PROP_IDX as P } from '../types/property-index'
import { clamp01 } from './combat-math'

export type GraceStyle='shock'|'swap'
export type PulseSource='none'|'clear'|'shared'|'custom'|'other'
export interface GraceOptions {
  style:GraceStyle
  /** User inputs use percentage points. The numeric combat rule uses fractions. */
  shockCoverage:number
  jazzCoverage:number
  ticks:number
  threshold:number
  buildupResistance:number
  useMeasuredShare:boolean
  shockShare:number
  pulse:PulseSource
  originalShare:number
  shockStacks:number
  engineStacks:number
  cinemaDebuff:boolean
  electricBoost:number
}

export interface GraceRule {
  baseBuildup:number
  zap:number
  threshold:number
  buildupResistance:number
  share?:number
  hits:number
  shockBonus:number
  pulse:PulseSource
  originalShare:number
}
export interface GraceDetail {
  buildup:number
  threshold:number
  share:number
  pulseShare:number
  shock:number
  abloom:number
  shockHits:number
  unit:number
  shockBonus:number
}
export function gracePreset(style:GraceStyle):GraceOptions {
  const active=style==='shock'
  return {style,shockCoverage:active?85:20,jazzCoverage:active?0:100,ticks:active?8:3,
    threshold:2250,buildupResistance:0,useMeasuredShare:false,shockShare:0,
    pulse:active?'shared':'other',originalShare:0,shockStacks:0,engineStacks:0,
    cinemaDebuff:false,electricBoost:0}
}

export const GRACE_ABLOOM=3.57  // 3.4.0 revision 21395382 supersedes the old percentage of one tick.
export const SHOCK_TICK=1.25
const ZAP=[0,.65,.758,.866,.975,1.083,1.191,1.30]

export function graceRule(o:GraceOptions,baseBuildup:number,core:number):GraceRule {
  const integer=(v:number,n:number)=>Number.isInteger(v)&&v>=0&&v<=n
  if(!integer(core,7))throw Error('格莉丝核心等级无效')
  if(!integer(o.ticks,10))throw Error('感电命中数应为 0 到 10 的整数')
  if(!integer(o.shockStacks,2))throw Error('感电增益最多两层')
  if(![0,10,15,20,25,30].includes(o.electricBoost))throw Error('电能强化幅度无效')
  if(!['none','clear','shared','custom','other'].includes(o.pulse))throw Error('请选择脉冲手雷命中时的异常来源')
  if(![o.shockCoverage,o.jazzCoverage,o.originalShare,o.shockShare,o.buildupResistance]
    .every(v=>Number.isFinite(v)&&v>=0&&v<=100))throw Error('覆盖、积蓄抗性和贡献比例应在 0% 至 100%')
  if(!Number.isFinite(o.threshold)||o.threshold<=0||o.threshold>1e6||!(baseBuildup>0)||!Number.isFinite(baseBuildup))
    throw Error('请输入有效的异常积蓄阈值')
  return {hits:o.ticks,threshold:o.threshold,zap:ZAP[core],baseBuildup,
    buildupResistance:o.buildupResistance/100,share:o.useMeasuredShare?o.shockShare/100:undefined,
    pulse:o.pulse,originalShare:o.originalShare/100,shockBonus:1+.18*o.shockStacks}
}

/** Account only for Grace's share of a completed shock. Neither gauge progress nor
 * a guessed team contribution is a probability of inflicting the anomaly. */
export class GraceContribution {
  readonly data:GraceDetail={buildup:0,threshold:0,share:0,pulseShare:0,unit:0,abloom:0,shock:0,shockHits:0,shockBonus:1}
  constructor(private readonly rule:GraceRule) {}
  apply(a:Float64Array,common:number) {
    const r=this.rule,d=this.data
    const efficiency=1+r.zap+a[P.ANOM_BUILDUP_]+a[P.ELECTRIC_ANOMALY_BUILDUP_]
    const resistance=1-r.buildupResistance-a[P.ANOM_BUILDUP_RES_]-a[P.ELECTRIC_ANOM_BUILDUP_RES_]
    d.buildup=Math.max(0,r.baseBuildup*a[P.ANOM_MAS]/100*efficiency*resistance)
    d.threshold=r.threshold
    d.share=r.share??clamp01(d.buildup/r.threshold)
    d.pulseShare=r.pulse==='shared'?d.share:r.pulse==='custom'?r.originalShare:0
    d.shockBonus=r.shockBonus
    d.shockHits=r.hits
    d.unit=common*a[P.ATK]*Math.max(0,a[P.ANOM_PROF]/100)*r.shockBonus
    d.shock=d.unit*d.share*r.hits*SHOCK_TICK
    d.abloom=d.unit*d.pulseShare*GRACE_ABLOOM
    return d
  }
}
