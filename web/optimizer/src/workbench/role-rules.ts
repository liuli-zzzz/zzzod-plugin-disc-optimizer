// Recommendation policy, independent of in-game thresholds.
export const minSwapGain=.01
export function meaningfulGain(before:number,after:number){
  return after-before+1e-9>=Math.max(1,Math.abs(before))*minSwapGain
}

// Reviewed 3.4 values only. test/reviewed-guides.test.ts links each constant
// to the corresponding evidence and exercises it through the live model.
// Editing a research note must never silently change an installed recommendation.
export const miyabi={
  frostCap:.8,directCap:1,m2Crit:.15,branchMastery:115,branchCrit:.12,windowSeconds:15,
} as const
export const fufu={
  crit:.5,m1Crit:.12,kingSeconds:15,bloodSeconds:25,
  start:2800,step:100,cap:3400,impactPerTier:3.4,impactCap:20,
  roarByCore:[0,.10,.117,.133,.15,.167,.183,.20],roarPerTier:.05,
} as const
export const nicole={
  supportSets:['33400','32800','31600'] as readonly string[],
  maxMain:.6,m6CritPerStack:.015,m6Stacks:10,m6Seconds:12,
} as const

export const reaches=(value:number,limit:number)=>value+1e-8>=limit
export const maxTier=(fufu.cap-fufu.start)/fufu.step
export const attackTier=(atk:number)=>Math.max(0,Math.min(maxTier,Math.floor((atk-fufu.start+1e-8)/fufu.step)))

export function fufuBonuses(attack:number,core:number){
  const tier=attackTier(attack)
  const roarExtra=tier*fufu.roarPerTier
  return {
    tier,roarExtra,
    roarTotal:core?fufu.roarByCore[core]+roarExtra:undefined,
    potentialImpact:Math.min(fufu.impactCap,tier*fufu.impactPerTier),
    nextAttack:tier<maxTier?fufu.start+(tier+1)*fufu.step:undefined,
  }
}

// Reaching 50% on entry is arithmetically possible. This does not prove
// the set samples that value, or even that the player's M1 is unlocked.
export function entryDependent(crit:number,mindscape?:number){
  return mindscape!==0&&!reaches(crit,fufu.crit)&&reaches(crit+fufu.m1Crit,fufu.crit)
}
