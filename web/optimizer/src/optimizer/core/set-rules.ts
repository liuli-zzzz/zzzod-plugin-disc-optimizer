import { ElementType as E, PropertyType as T, WeaponType as W } from '../../model/base'
import { PROP_IDX as P, createPropArray } from '../types/property-index'

// 值均为小数或绝对点数。外部字典的属性号与 Worker 索引不能混用。
export const TWO_PIECE: Readonly<Record<string, Readonly<Partial<Record<keyof typeof T,number>>>>> = {
  31000:{CRIT_:.08}, 31100:{PEN_:.08}, 31200:{IMPACT_:.06}, 31300:{ANOM_PROF:30},
  31400:{ATK_:.10}, 31500:{DEF_:.16}, 31600:{ENER_REGEN_:.2}, 31800:{ANOM_PROF:30},
  31900:{SHIELD_:.15}, 32200:{FIRE_DMG_:.1}, 32300:{ETHER_DMG_:.1}, 32400:{ELECTRIC_DMG_:.1},
  32500:{ICE_DMG_:.1}, 32600:{PHYSICAL_DMG_:.1}, 32700:{CRIT_DMG_:.16}, 32800:{ATK_:.1},
  32900:{ADDL_ATK_DMG_:.15,DASH_ATK_DMG_:.15}, 33000:{ANOM_MAS_:.08}, 33100:{HP_:.1},
  33200:{DAZE_INC_:.06}, 33300:{NORMAL_ATK_DMG_:.15}, 33400:{ENER_REGEN_:.2},
  33500:{PHYSICAL_DMG_:.1}, 33600:{ETHER_DMG_:.1}, 33700:{HP_:.1}, 33800:{ICE_DMG_:.1},
  33900:{WIND_DMG_:.1}, 34000:{ETHER_DMG_:.1}, 34100:{ANOM_PROF:30}, 34200:{DEF_:.16},
  34300:{DEF_:.16}, 34400:{ENER_REGEN_:.2},
}

export function setBuffData(id:string, name:string, description:string) {
  if (!Object.hasOwn(TWO_PIECE,id)) throw Error('未核实套装 '+id+'，无法计算')
  return {two_piece_buffs:[{id:id+'_2pc',name:name+' 2件套',description,source:'DRIVE_DISK_2PC',
    out_of_combat_stats:TWO_PIECE[id]}], four_piece_buffs:[]}
}

export interface SetWindow {
  /** Fraction of hits with the effect. Only for linear conditional bonuses. */
  coverage?:number
  active?:boolean
  secondary?:boolean
  stacks?:number
}

export const triggers: Record<string, { first?:string; second?:string; stacks?:number }> = {
  31000:{first:'6 秒内分别暴击的普攻、闪反、强化特殊技种类',stacks:3},
  31100:{first:'终结技后 12 秒内'},31200:{},31300:{first:'强化特殊技命中后 8 秒内，同属性减积蓄抗性未重复'},
  31400:{first:'切入后 10 秒内且不在 20 秒冷却中'},31500:{first:'受击掉血后 2.5 秒内，仅影响生存'},
  31600:{first:'连携或终结技后 12 秒内'},31800:{first:'后台或换入 5 秒内，保留效果间隔至少 7.5 秒'},
  31900:{first:'招架或回避支援后 10 秒内'},32200:{first:'命中灼烧敌人后 8 秒内'},
  32300:{first:'8 秒内侵蚀增益层数',stacks:6},32400:{first:'场上存在感电敌人'},
  32500:{first:'冻结或碎冰后 12 秒内'},32600:{first:'强击后 12 秒内，攻击同一目标'},
  32700:{first:'冻结或碎冰后 15 秒内'},32800:{first:'快速支援入场且嘉音仍在 15 秒内',stacks:3},
  32900:{first:'同属性追加、冲刺命中后的有效层数，持续 15 秒',stacks:3},
  33000:{first:'队伍发动强化特殊技后 8 秒内',second:'由其他角色触发'},
  33100:{first:'强化特殊技、连携或终结技的有效层数，持续 15 秒',stacks:3},
  33200:{first:'击破发动强化特殊技或连携后 15 秒内'},
  33300:{first:'强攻发动强化特殊技或终结技后 25 秒内'},
  33400:{first:'支援发动强化特殊技或终结技后 25 秒内'},
  33500:{first:'处于以太帷幕或离开不满 15 秒',second:'强攻开启或延长帷幕后 30 秒内'},
  33600:{first:'普攻命中后 8 秒内',second:'敌人进入失衡后 18 秒内'},
  33700:{first:'防护发动强化特殊技或队友支援后的 25 秒有效层数',stacks:3},
  33800:{first:'触发异放后 30 秒内',second:'触发冻结后 30 秒内'},
  33900:{first:'强化特殊技后 40 秒内的层数',stacks:2,second:'触发风化后 40 秒内'},
  34000:{first:'强化特殊技或终结技后 30 秒内'},
  34100:{first:'后台或入场、切入后 15 秒内'},34200:{},34300:{},
  34400:{first:'击破发动强化特殊技或连携后 25 秒内，唯一效果'},
}

export type SetContext = {weaponType:number; element:number; window?:SetWindow}

// Four-piece effects are combat bonuses. All temporary windows are off by default.
// Only effects relevant to this character are applied. Teammate effects never stack here.
export function fourPiece(id:string, ctx:SetContext) {
  const a = createPropArray()
  if (!id) return a
  if (!Object.hasOwn(triggers,id)) throw Error('缺少四件套规则 '+id+'，不能给出排名')
  const {weaponType:w,element,window={}} = ctx
  const on = window.active === true
  const coverage = window.coverage ?? Number(on)
  if(!Number.isFinite(coverage)||coverage<0||coverage>1)throw Error('套装覆盖率无效')
  const next = window.secondary === true
  const n = Math.max(0,Math.min(triggers[id].stacks ?? 0,Math.floor(window.stacks ?? 0)))
  switch(id) {
    case '31000': a[P.ATK_]=.09*n; break
    case '31100': a[P.ULTIMATE_ATK_DMG_]=.2; if(on) a[P.ATK_]=.15; break
    case '31200': break // Only modifies selected skills' daze, not a damage multiplier.
    case '31300': if(on) a[P.ANOM_BUILDUP_RES_]=-.2; break
    case '31400': if(on) a[P.ATK_]=.25; break
    case '31500': if(on) a[P.DAMAGE_TAKEN_RED_]=.4; break
    case '31600': case '31900': if(on) a[P.DMG_]=.15; break
    case '31800':
      a[P.FIRE_DMG_]=a[P.ELECTRIC_DMG_]=.15
      a[P.ENHANCED_SPECIAL_DMG_]=a[P.ASSIST_ATK_DMG_]=.2*coverage
      break
    case '32200': if(on) a[P.CRIT_]=.28; break
    case '32300': a[P.CRIT_DMG_]=.2+.055*n; break
    case '32400': a[P.ATK_]=.28*coverage; break
    case '32500': a[P.NORMAL_ATK_DMG_]=a[P.DASH_ATK_DMG_]=on ? .4 : .2; break
    case '32600': if(on) a[P.DMG_]=.35; break
    case '32700': if(on) a[P.CRIT_]=.12; break
    case '32800': a[P.DMG_]=.08*n; break
    case '32900': a[P.ATK_]=a[P.CRIT_]=.04*n; break
    case '33000': if(on) {a[P.ANOM_PROF]=45; if(next) a[P.ETHER_DMG_]=.25}; break
    case '33100': a[P.CRIT_]=.04*n; if(n===3) a[P.SHEER_DMG_]=.1; break
    case '33200': if(on && w===W.STUN) a[P.CRIT_DMG_]=.15; break
    case '33300': a[P.NORMAL_ATK_DMG_]=on && w===W.ATTACK ? .4 : .2; break
    case '33400': if(on && w===W.SUPPORT) a[P.DMG_]=.18; break
    case '33500':
      if(on) a[P.CRIT_]=.1
      if(next && w===W.ATTACK) {a[P.CRIT_]+=.1; a[P.ATK_]=.1}
      break
    case '33600': if(on) a[P.ANOM_PROF]=36; if(next) a[P.DMG_]=.25; break
    case '33700': if(w===W.DEFENSE) a[P.DMG_]=.06*n; break
    case '33800': if(on) a[P.ANOM_PROF]=48; if(next) a[P.ANOMALY_DMG_]=.16; break
    case '33900': a[P.ANOM_PROF]=25*n; if(next) a[P.DMG_]=.18; break
    case '34000': if(element===E.ETHER) a[P.CRIT_DMG_]=.30; if(on) a[P.ATK_]=.10; break
    case '34100': if(on) {a[P.ANOM_PROF]=50; if(element===300) a[P.ANOMALY_DMG_]=.15}; break
    case '34200': a[P.DMG_]=.15; break
    case '34300': a[P.CRIT_]=.12; break
    case '34400': a[P.CRIT_DMG_]=.30; a[P.DAZE_INC_]=.05; break
  }
  return a
}

// Use the initial defence before in-combat multipliers. Do not include a set twice.
export function applyThresholds(id:string, ctx:SetContext | undefined, initialDef:number, panel:Float64Array) {
  if (id==='34200') panel[P.CRIT_] += initialDef+1e-8>=1800 ? .16 : initialDef+1e-8>=1000 ? .08 : 0
  if (id==='32700' && panel[P.ANOM_MAS]+1e-8>=115) panel[P.CRIT_DMG_] += .30
  if (ctx?.weaponType===W.STUN && ctx.window?.active && panel[P.CRIT_]+1e-10>=.5) {
    if (id==='33200') panel[P.CRIT_DMG_] += .15
    if (id==='34400') panel[P.SHARP_DMG_] += .08
  }
}

export function sharpIgnore(id:string, element:number, sharp:boolean) {
  return id==='34300' && element===E.FIRE && sharp ? .2 : 0
}
