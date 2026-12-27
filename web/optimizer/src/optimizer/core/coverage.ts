import { ElementType, WeaponType } from '../../model/base'

/** Refuse unsupported scoring modes early, before any discs are ranked. */
export function validateScoring(
  agent:{element?:number;weapon_type?:number;game_id?:string},
  skills:readonly {element:number;ratio:number;anomalyBuildup?:number}[],
  objective?:string,
  sharp?:import('./sharp').SharpRule,
) {
  if (objective==='atk' || objective==='hp'||objective==='def') return
  if (!skills.length) throw Error('请指定一个计算技能或面板基准')
  if(sharp && (sharp.agent!==agent.game_id || agent.weapon_type!==WeaponType.VANGUARD))throw Error('锋御规则与角色不符')
  if (agent.weapon_type===WeaponType.VANGUARD && !sharp)
    throw Error('锋御按防御力结算。请到选盘页选择已核对的锐化招式。')
  if (agent.element===300) throw Error('流明属性伤害尚未建模，已保留角色和驱动盘。')
  for (const skill of skills) {
    if (!Number.isFinite(skill.ratio) || skill.ratio<0) throw Error('技能倍率缺失或无效')
    if (!Object.values(ElementType).includes(skill.element)) throw Error('未核实的技能属性 '+skill.element)
    if (skill.element===ElementType.WIND && skill.anomalyBuildup)
      throw Error('风化与紊乱暂未建模。可在选盘页比较风属性直伤。')
  }
}
