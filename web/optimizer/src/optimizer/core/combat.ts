import { STANDARD_BUILDUP_THRESHOLD } from '../../utils/anomaly-constants'
import { ELEMENT_TO_BUILDUP_IDX, ELEMENT_TO_DMG_IDX, PROP_IDX as P } from '../types/property-index'
import type { PrecomputedData, PrecomputedSkillParams, SkillDetail } from '../types/precomputed'
import { GraceContribution } from './grace'
import { sharpIgnore } from './set-rules'
import { overflowDamage, sharpExpectation, validateSharp } from './sharp'
import { clamp01, defenseZone, expectedCritical, resistanceZone } from './combat-math'

const elements=['physical','fire','ice','electric','wind','ether']
const resistance=[P.PHYSICAL_RES_RED_,P.FIRE_RES_RED_,P.ICE_RES_RED_,P.ELECTRIC_RES_RED_,P.WIND_RES_RED_,P.ETHER_RES_RED_]
const ignore=[P.PHYSICAL_RES_IGN_,P.FIRE_RES_IGN_,P.ICE_RES_IGN_,P.ELECTRIC_RES_IGN_,P.WIND_RES_IGN_,P.ETHER_RES_IGN_]
const buildRes=[P.PHYSICAL_ANOM_BUILDUP_RES_,P.FIRE_ANOM_BUILDUP_RES_,P.ICE_ANOM_BUILDUP_RES_,
  P.ELECTRIC_ANOM_BUILDUP_RES_,P.WIND_ANOM_BUILDUP_RES_,P.ETHER_ANOM_BUILDUP_RES_]
const anomalyBonus=[P.ASSAULT_DMG_,P.BURN_DMG_,P.SHATTER_DMG_,P.SHOCK_DMG_,-1,P.CORRUPTION_DMG_]
const tags=[-1,P.NORMAL_ATK_DMG_,P.SPECIAL_ATK_DMG_,P.CHAIN_ATK_DMG_,P.ULTIMATE_ATK_DMG_,
  P.DASH_ATK_DMG_,P.DODGE_COUNTER_DMG_,P.ASSIST_ATK_DMG_,P.ENHANCED_SPECIAL_DMG_,P.ADDL_ATK_DMG_]

export function elementKey(element:number) {
  const key=elements[element-200]
  if (!key) throw Error('不支持的属性 '+element)
  return key
}

function compile(s:PrecomputedSkillParams,p:PrecomputedData) {
  if(p.sharp) {
    validateSharp(p.sharp,s.sharp,s.element)
    if(s.anomalyBuildup || s.isMingpo || s.isPenetration) throw Error('锐化样本不混入异常或贯穿伤害')
  } else if(s.sharp) throw Error('招式缺少锋御规则')
  const e=s.element-200, key=elementKey(s.element)
  const threshold=p.enemyStats.anomaly_thresholds[key] ?? STANDARD_BUILDUP_THRESHOLD
  if(s.anomalyBuildup>0 && !(threshold>0)) throw Error('无效的异常积蓄阈值')
  return {...s,key, dmg:ELEMENT_TO_DMG_IDX[s.element], build:ELEMENT_TO_BUILDUP_IDX[s.element],
    reduce:resistance[e], ignore:ignore[e], buildupRes:buildRes[e], specialBonus:anomalyBonus[e],
    enemyResistance:p.enemyStats.element_resistances[key] ?? 0, threshold,
    buildupResistance:p.buildupResistance?.[key] ?? 0,
    tagIndices:[...new Set(s.tags.map(t=>tags[t]).filter(i=>i>=0))],
    anomaly:s.anomalyRatio ?? p.anomalyTotalRatioAtT, disorder:s.disorderRatio ?? p.disorderTotalRatioAtT}
}

/** One scoring path for the heap, comparison panel and every displayed segment. */
export class Combat {
  private readonly skills: ReturnType<typeof compile>[]
  private readonly baseDef:number
  private readonly withAnomaly:boolean
  private readonly grace?:GraceContribution
  readonly segments:SkillDetail[]=[]
  private direct=0
  private anomaly=0
  private disorder=0
  private frost=0
  private released=0
  private baseDirect=0
  private bonus=1
  private crit=1
  private prof=0
  private accumulation=0
  defense=1
  readonly factors={
    resMult:1,dmgTakenMult:1,stunVulnMult:1,distanceMult:1,levelMult:1,
    anomalyCritMult:1,anomalyDmgMult:1,resElementKey:'',enemyResUsed:0,totalResRedUsed:0,
  }

  constructor(private readonly p:PrecomputedData) {
    this.skills=p.skillsParams.map(s=>compile(s,p))
    if(p.grace) {
      if(p.sharp || !this.skills.length || this.skills.some(s=>s.anomalyBuildup || s.element!==203 || s.isMingpo || s.isPenetration))
        throw Error('格莉丝样本只允许已核对的电属性段，禁止重复计算积蓄')
      this.grace=new GraceContribution(p.grace)
    }
    this.withAnomaly=!!p.grace || this.skills.some(s=>s.anomalyBuildup>0)
    const f=p.fixedMultipliers
    this.baseDef=f.defenseParams.enemyDef*(p.enemyStats.has_corruption_shield ? 2 : 1)
    this.factors.distanceMult=f.distanceMult
    this.factors.levelMult=1+(f.attackerLevel-1)/59
  }

  score(a:Float64Array,detail=false,four=''):number {
    const p=this.p
    this.direct=this.anomaly=this.disorder=this.frost=this.released=this.baseDirect=0
    if (detail) this.segments.length=0
    if (p.objective==='atk') return a[P.ATK]
    if (p.objective==='hp') return a[P.HP]
    if (p.objective==='def') return a[P.DEF]
    const f=p.fixedMultipliers,d=f.defenseParams,z=this.factors
    this.defense=defenseZone(d.levelBase,this.baseDef,d.baseDefRed+a[P.DEF_RED_],d.baseDefIgn+a[P.DEF_IGN_],a[P.PEN_],a[P.PEN])
    this.crit=expectedCritical(a[P.CRIT_],a[P.CRIT_DMG_])
    z.dmgTakenMult=1+f.baseDmgTakenInc+a[P.DMG_INC_]
    z.stunVulnMult=1+f.stunVulnerability+(p.enemyStats.is_stunned ? a[P.ENEMY_DAZE_VULNERABILITY_] : 0)
    if(this.withAnomaly || detail) {
      this.prof=Math.max(0,a[P.ANOM_PROF]/100)
      z.anomalyCritMult=expectedCritical(f.baseAnomalyCritRate+a[P.ANOM_CRIT_],f.baseAnomalyCritDmg+a[P.ANOM_CRIT_DMG_])
      z.anomalyDmgMult=1+f.baseAnomalyDmgBonus+a[P.ANOMALY_DMG_]
    }
    const resCommon=f.baseResRed+a[P.ENEMY_RES_RED_]+a[P.RES_IGN_]+a[P.ENEMY_RES_IGN_]
    const common=1+a[P.DMG_]+a[P.COMMON_DMG_]
    const distance=z.distanceMult
    if (p.sharp) {
      // Keep defense and the two crit rolls correlated within each window.
      const rule=p.sharp
      const bonus=1+a[P.SHARP_DMG_]
      for (let i=0;i<this.skills.length;i++) {
        const s=this.skills[i],e=s.sharp!
        const rate=a[P.CRIT_]+e.crit
        const crit=sharpExpectation(rate,rule.sharpCrit)
        const ignore=d.baseDefIgn+a[P.DEF_IGN_]+e.ignore+sharpIgnore(four,s.element,true)
        const def=defenseZone(d.levelBase,this.baseDef,d.baseDefRed+a[P.DEF_RED_],ignore,a[P.PEN_],a[P.PEN])
        const reduction=resCommon+a[s.reduce]+a[s.ignore]+e.resIgnore
        const res=resistanceZone(s.enemyResistance,reduction)
        const overflow=overflowDamage(rate,rule)
        let dmg=common+a[s.dmg]+overflow
        for(let j=0;j<s.tagIndices.length;j++) dmg+=a[s.tagIndices[j]]
        const base=a[P.DEF]*s.ratio*e.count
        const direct=base*dmg*bonus*crit*def*res*z.dmgTakenMult*z.stunVulnMult*distance*e.weight
        const accrued=direct*e.ember
        const released=e.settle ? accrued : 0
        this.direct+=direct
        this.released+=released
        if(detail) {
          this.baseDirect+=base*e.weight
          if(!i) {
            this.bonus=dmg
            this.accumulation=0
            this.defense=def
            this.crit=crit
            z.resElementKey=s.key
            z.resMult=res
            z.enemyResUsed=s.enemyResistance
            z.totalResRedUsed=reduction
          }
          this.segments.push({name:s.name??String(i+1),element:s.element,ratio:s.ratio,direct,anomaly:0,disorder:0,
            damageBonus:dmg,defense:def,resistance:res,crit,base,buildup:0,procs:0,
            sharp:{...e,crit:rate,ignore,p1:clamp01(rate),p2:clamp01(rate-1),sharpCrit:rule.sharpCrit,
              sharpMultiplier:bonus,overflowBonus:overflow,accrued,released}})
        }
      }
      return this.direct+this.released
    }
    for(let i=0;i<this.skills.length;i++) {
      const s=this.skills[i]
      const reduction=resCommon+a[s.reduce]+a[s.ignore]
      const res=resistanceZone(s.enemyResistance,reduction)
      const scalar=res*z.dmgTakenMult*z.stunVulnMult
      const damage=common+a[s.dmg]
      let directBonus=damage
      for(let j=0;j<s.tagIndices.length;j++) directBonus+=a[s.tagIndices[j]]
      const sheer=s.isPenetration || s.isMingpo
      const base=(sheer?a[P.SHEER_FORCE]:a[P.ATK])*s.ratio
      const def=sheer?1:this.defense
      const direct=base*directBonus*this.crit*def*scalar*distance*(sheer?1+a[P.SHEER_DMG_]:1)
      this.direct+=direct
      let accumulation=0,procs=0,anomaly=0,disorder=0
      if (s.anomalyBuildup>0 || detail) {
        const mastery=Math.max(0,a[P.ANOM_MAS])/100
        const resistance=1-s.buildupResistance-a[P.ANOM_BUILDUP_RES_]-a[s.buildupRes]
        accumulation=Math.max(0,mastery*(1+a[P.ANOM_BUILDUP_]+a[s.build])*resistance*distance)
      }
      if(s.anomalyBuildup>0) {
        // Fraction of one buildup bar for the legacy, short attack window.
        // A separate rotation model must supply its own hit counts and ownership.
        procs=clamp01(s.anomalyBuildup*accumulation/s.threshold)
        const scale=a[P.ATK]*this.prof*z.levelMult*z.anomalyCritMult*this.defense*scalar*procs
        const special=s.specialBonus>=0 ? a[s.specialBonus] : 0
        anomaly=scale*s.anomaly*(damage+special)*z.anomalyDmgMult
        disorder=s.disorder>0 ? scale*(s.disorder+a[P.ADDL_DISORDER_])*damage*
          (z.anomalyDmgMult+a[P.DISORDER_DMG_]) : 0
        this.anomaly+=anomaly
        this.disorder+=disorder
        if(s.element===202 && p.specialAnomalyConfig?.element==='lieshuang')
          this.frost+=a[P.ATK]*p.specialAnomalyConfig.ratio*damage*this.crit*this.defense*scalar*procs
      }
      if (detail) {
        this.baseDirect+=base
        if (!i) {
          this.bonus=directBonus
          this.accumulation=accumulation
          z.resElementKey=s.key
          z.resMult=res
          z.enemyResUsed=s.enemyResistance
          z.totalResRedUsed=reduction
        }
        this.segments.push({name:s.name??String(i+1),element:s.element,ratio:s.ratio,direct,anomaly,disorder,
          damageBonus:directBonus,defense:def,resistance:res,crit:this.crit,base,buildup:accumulation,procs})
      }
    }
    if(this.grace) {
      const first=this.skills[0]
      const res=resistanceZone(first.enemyResistance,resCommon+a[first.reduce]+a[first.ignore])
      const coeff=z.levelMult*z.anomalyCritMult*z.anomalyDmgMult*this.defense*res*z.dmgTakenMult*z.stunVulnMult
      const d=this.grace.apply(a,coeff*(common+a[P.ELECTRIC_DMG_]+a[P.SHOCK_DMG_]))
      this.anomaly=d.shock
      return this.direct+d.shock+d.abloom
    }
    return this.direct+this.anomaly+this.disorder+this.frost
  }

  detail(a:Float64Array) {
    const p=this.p
    return {
      segments:this.segments.slice(),defMult:this.defense,grace:this.grace?{...this.grace.data}:undefined,
      multipliers:{
        baseDirectDamage:this.baseDirect,
        baseAnomalyDamage:this.grace?a[P.ATK]*this.grace.data.shockHits*1.25*this.grace.data.share:a[P.ATK]*p.anomalyTotalRatioAtT,
        baseDisorderDamage:a[P.ATK]*p.disorderTotalRatioAtT,
        baseLieshuangDamage:p.specialAnomalyConfig?.element==='lieshuang'?a[P.ATK]*p.specialAnomalyConfig.ratio:0,
        anomalyProfMult:this.prof,accumulationZone:this.accumulation,critZone:this.crit,dmgBonus:this.bonus,
      },
      breakdown:{direct:this.direct,anomaly:this.anomaly,disorder:this.disorder,lieshuang:this.frost||undefined,released:this.released||undefined,abloom:this.grace?.data.abloom}
    }
  }
}
