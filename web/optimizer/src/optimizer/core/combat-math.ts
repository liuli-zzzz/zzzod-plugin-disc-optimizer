// Attacker levels 1..60. Sources and the distinction from enemy DEF are documented
// in docs/计算核心.md. Index zero is intentionally invalid.
const LEVEL = [0,
  50,54,58,62,66,71,76,82,88,94,100,107,114,121,129,137,145,153,162,172,
  181,191,201,211,222,233,245,256,268,281,293,306,319,333,347,361,375,390,405,421,
  436,452,469,485,502,519,537,555,573,592,610,629,649,669,689,709,730,751,772,794,
]

export function levelCoefficient(level:number) {
  if (!Number.isSafeInteger(level) || level<1) throw Error('无效角色等级 '+level)
  return LEVEL[Math.min(level,60)]
}

/** Mastery and energy regeneration include their initial flat bonuses before scaling. */
export function scaleInitial(value:number,extra:number,percent:number) {
  return (value+extra)*(1+percent)
}
export function clamp01(value:number) {
  return Math.max(0,Math.min(1,value))
}

export function expectedCritical(rate:number,bonus:number) {
  return 1+clamp01(rate)*Math.max(0,bonus)
}

export function defenseZone(coefficient:number, enemyDef:number, reduction:number,
                            ignore:number, penRate:number, pen:number) {
  const effective=Math.max(0,enemyDef*Math.max(0,1-reduction-ignore)*(1-clamp01(penRate))-pen)
  return coefficient/(coefficient+effective)
}

export function resistanceZone(resistance:number,reduction:number) {
  return Math.max(0,Math.min(2,1-resistance+reduction))
}

export function converted(value:number,ratio:number,threshold=0,cap?:number|null) {
  const result=Math.max(0,value-threshold)*ratio
  return cap==null ? result : Math.min(result,cap)
}
