/**
 * 角色分析器服务
 *
 * 根据角色类型（武器类型、元素类型）推荐有效词条
 */

import type { Agent } from '../model/agent';
import { PropertyType, WeaponType, ElementType } from '../model/base';

/**
 * 角色分析器
 */
export class CharacterAnalyzer {
  /**
   * 根据角色推荐有效词条
   * @param agent 角色实例
   * @returns 推荐的有效词条列表
   */
  static recommendEffectiveStats(agent: Agent): PropertyType[] {
    // 与存档导入、角色详情共用基于 game_id 的角色特例和职业默认值。
    return agent.getDefaultEffectiveStats();
  }

  /**
   * 获取角色类型描述（用于UI显示）
   * @param agent 角色实例
   * @returns 角色类型描述
   */
  static getCharacterTypeDescription(agent: Agent): string {
    const weaponTypeNames: Record<WeaponType, string> = {
      [WeaponType.ATTACK]: '强攻型',
      [WeaponType.ANOMALY]: '异常型',
      [WeaponType.STUN]: '击破型',
      [WeaponType.SUPPORT]: '支援型',
      [WeaponType.DEFENSE]: '防护型',
      [WeaponType.RUPTURE]: '命破',
      [WeaponType.VANGUARD]: '锋御',
    };

    const elementNames: Record<ElementType, string> = {
      [ElementType.PHYSICAL]: '物理',
      [ElementType.FIRE]: '火',
      [ElementType.ICE]: '冰',
      [ElementType.ELECTRIC]: '雷',
      [ElementType.ETHER]: '以太',
      [ElementType.WIND]: '风',
      [ElementType.LUMINOUS]: '流明',
    };

    return `${elementNames[agent.element] || '未知'}${weaponTypeNames[agent.weapon_type] || '未知'}`;
  }

  /**
   * 获取推荐理由（用于UI显示）
   * @param agent 角色实例
   * @returns 推荐理由
   */
  static getRecommendationReason(agent: Agent): string {
    if (agent.game_id === '1091') return '星见雅的烈霜机制同时受益于暴击和异常词条';
    switch (agent.weapon_type) {
      case WeaponType.VANGUARD:
        return '锋御的锐化伤害按防御力结算，需区分初始和临时暴击属性';
      case WeaponType.RUPTURE:
        return '命破默认兼顾生命值、暴击率和暴击伤害';
      case WeaponType.ATTACK:
        return '强攻型角色依赖暴击输出，推荐堆叠暴击率、暴击伤害和攻击力';
      case WeaponType.ANOMALY:
        return '异常型角色通过异常伤害输出，推荐堆叠异常掌控和异常精通';
      case WeaponType.STUN:
        return '击破型角色负责打击破盾，推荐堆叠暴击率、冲击力和攻击力';
      case WeaponType.SUPPORT:
        return '支援型角色提供辅助效果，推荐堆叠攻击力、生命值和能量回复';
      case WeaponType.DEFENSE:
        return '防护型角色承担坦克职责，推荐堆叠生命值、攻击力和能量回复';
      default:
        return '推荐通用输出词条';
    }
  }
}
