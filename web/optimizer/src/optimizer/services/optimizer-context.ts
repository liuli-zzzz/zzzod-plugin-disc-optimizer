/**
 * 优化器上下文
 *
 * 负责将主线程的类实例转换为可序列化的纯数据，供 Worker 使用。
 */

import { prepare } from './prepare';
import type { Agent } from '../../model/agent';
import type { WEngine } from '../../model/wengine';
import type { DriveDisk } from '../../model/drive-disk';
import { DriveDiskSetBonus } from '../../model/drive-disk';
import type { Enemy } from '../../model/enemy';
import type { Buff } from '../../model/buff';
import { PropertyType, Rarity, ElementType } from '../../model/base';
import type {
    BuffData,
    SerializedAgent,
    SerializedWEngine,
    SerializedDriveDisk,
    SerializedSetBonus,
    SerializedEnemy,
    SerializedSkill,
    OptimizationConstraints,
} from '../types';
export interface SkillParams {
    id: string;
    name: string;
    ratio: number;
    element: ElementType;
    tags: string[];
    isPenetration: boolean;
    anomalyBuildup?: number;
}

/**
 * 优化器上下文类
 *
 * 提供序列化方法，将游戏对象转换为 Worker 可用的纯数据格式。
 */
export class OptimizerContext {
    // ============================================================================
    // Buff 序列化
    // ============================================================================

    /**
     * 将 Buff 转换为 BuffData
     */
    static serializeBuff(buff: Buff): BuffData {
        // 将 Map 转换为 Record
        const outOfCombatStats: Partial<Record<PropertyType, number>> = {};
        const inCombatStats: Partial<Record<PropertyType, number>> = {};

        if (buff.out_of_combat_stats) {
            for (const [prop, value] of buff.out_of_combat_stats.entries()) {
                outOfCombatStats[prop] = value;
            }
        }

        if (buff.in_combat_stats) {
            for (const [prop, value] of buff.in_combat_stats.entries()) {
                inCombatStats[prop] = value;
            }
        }

        // 处理转换类属性
        let conversion: BuffData['conversion'] = undefined;
        if (buff.conversion) {
            conversion = {
                fromProperty: buff.conversion.from_property,
                toProperty: buff.conversion.to_property,
                conversionRatio: buff.conversion.conversion_ratio,
                maxValue: buff.conversion.max_value,
                fromPropertyThreshold: buff.conversion.from_property_threshold,
            };
        }

        return {
            id: buff.id,
            name: buff.name,
            outOfCombatStats,
            inCombatStats,
            conversion,
            triggerConditions: buff.trigger_conditions,
        };
    }

    /**
     * 批量序列化 Buff 列表
     */
    static serializeBuffs(buffs: Buff[]): BuffData[] {
        return buffs.map(buff => this.serializeBuff(buff));
    }

    // ============================================================================
    // 角色序列化
    // ============================================================================

    /**
     * 将 Agent 转换为 SerializedAgent
     */
    static serializeAgent(agent: Agent): SerializedAgent {
        // 获取基础属性
        const baseProps = agent.getCharacterBaseStats();
        const baseStats: Partial<Record<PropertyType, number>> = {};

        for (const [prop, value] of baseProps.out_of_combat.entries()) {
            baseStats[prop] = (baseStats[prop] ?? 0) + value;
        }
        // 注意：序列化 Agent 用于调试/展示，不应把局内属性混入“静态口径”。

        // 获取核心技属性
        const coreSkillMap = agent.getCoreSkillStats();
        const coreSkillStats: Partial<Record<PropertyType, number>> = {};
        for (const [prop, value] of coreSkillMap.entries()) {
            coreSkillStats[prop] = value;
        }

        // 获取被动 Buff（使用同步方法，假设已加载）
        // 注意：此处保留默认行为（可能包含武器 buff / 4pc buff），仅用于展示；
        // 优化器调度器构建 precomputed 时会显式排除驱动盘 4pc 注入，避免污染输入。
        const allBuffs = agent.getAllBuffsSync();
        const passiveBuffs: BuffData[] = this.serializeBuffs(allBuffs);

        return {
            id: agent.id,
            name: agent.name_cn || agent.id,
            level: agent.level,
            element: agent.element,
            weaponType: agent.weapon_type,
            baseStats,
            coreSkillStats,
            passiveBuffs,
        };
    }

    // ============================================================================
    // 音擎序列化
    // ============================================================================

    /**
     * 将 WEngine 转换为 SerializedWEngine
     */
    static serializeWEngine(wengine: WEngine): SerializedWEngine {
        // 获取基础属性
        const baseProps = wengine.getBaseStats();
        const stats: Partial<Record<PropertyType, number>> = {};

        for (const [prop, value] of baseProps.out_of_combat.entries()) {
            stats[prop] = (stats[prop] ?? 0) + value;
        }

        // 获取当前精炼等级的 Buff
        const activeBuffs = wengine.getActiveBuffs();
        const buffs = this.serializeBuffs(activeBuffs);

        return {
            id: wengine.id,
            name: wengine.name,
            level: wengine.level,
            refinement: wengine.refinement,
            stats,
            buffs,
        };
    }

    // ============================================================================
    // 驱动盘序列化
    // ============================================================================

    /**
     * 将稀有度枚举转换为字符串
     */
    private static rarityToString(rarity: Rarity): 'S' | 'A' | 'B' {
        switch (rarity) {
            case Rarity.S:
                return 'S';
            case Rarity.A:
                return 'A';
            case Rarity.B:
                return 'B';
            default:
                return 'S';
        }
    }

    /**
     * 将 DriveDisk 转换为 SerializedDriveDisk
     */
    static serializeDriveDisk(disc: DriveDisk): SerializedDriveDisk {
        // 获取属性
        const props = disc.getStats();
        const subStats: Partial<Record<PropertyType, number>> = {};

        // 副词条从属性集合中提取（排除主词条）
        for (const [prop, value] of props.out_of_combat.entries()) {
            if (prop !== disc.main_stat) {
                subStats[prop] = value;
            }
        }

        // 主词条值
        let mainStatValue = props.out_of_combat.get(disc.main_stat) ?? 0;

        return {
            id: disc.id,
            setId: disc.game_id,
            setName: disc.set_name,
            position: disc.position,
            rarity: this.rarityToString(disc.rarity),
            level: disc.level,
            mainStat: {
                type: disc.main_stat,
                value: mainStatValue,
            },
            subStats,
        };
    }

    /**
     * 将驱动盘列表按位置分组
     */
    static groupDiscsByPosition(
        discs: DriveDisk[]
    ): Record<number, SerializedDriveDisk[]> {
        const result: Record<number, SerializedDriveDisk[]> = {
            1: [],
            2: [],
            3: [],
            4: [],
            5: [],
            6: [],
        };

        for (const disc of discs) {
            const serialized = this.serializeDriveDisk(disc);
            if (result[serialized.position]) {
                result[serialized.position].push(serialized);
            }
        }

        return result;
    }

    // ============================================================================
    // 套装加成序列化
    // ============================================================================

    /**
     * 从驱动盘列表提取套装加成数据
     *
     * @param discs 驱动盘列表
     * @returns 套装加成映射 (setId -> SerializedSetBonus)
     */
    static extractSetBonuses(discs: DriveDisk[]): Record<string, SerializedSetBonus> {
        const result: Record<string, SerializedSetBonus> = {};
        const seenSets = new Set<string>();

        for (const disc of discs) {
            const setId = disc.game_id;
            if (seenSets.has(setId)) continue;
            seenSets.add(setId);

            // 获取 2 件套属性
            const twoPieceProps = disc.getSetBuff(DriveDiskSetBonus.TWO_PIECE);
            const twoPieceStats: Partial<Record<PropertyType, number>> = {};
            for (const [prop, value] of twoPieceProps.out_of_combat.entries()) {
                twoPieceStats[prop] = value;
            }
            // 获取 4 件套属性
            const fourPieceProps = disc.getSetBuff(DriveDiskSetBonus.FOUR_PIECE);
            const fourPieceStats: Partial<Record<PropertyType, number>> = {};
            for (const [prop, value] of fourPieceProps.out_of_combat.entries()) {
                fourPieceStats[prop] = value;
            }
            // 注意：set bonus 序列化用于展示/调试；这里不混入 in_combat，避免静态/局内口径混淆

            // 4 件套可能有条件触发的 Buff，暂时设为空
            // TODO: 从 disc.set_buffs 提取
            const fourPieceBuffs: BuffData[] = [];
            if (disc.set_buffs) {
                for (const buff of disc.set_buffs) {
                    fourPieceBuffs.push(this.serializeBuff(buff));
                }
            }

            result[setId] = {
                setId,
                setName: disc.set_name,
                twoPieceStats,
                fourPieceStats,
                fourPieceBuffs,
            };
        }

        return result;
    }

    // ============================================================================
    // 敌人序列化
    // ============================================================================

    /**
     * 将 Enemy 转换为 SerializedEnemy
     *
     * @param enemy 敌人实例
     * @param level 敌人等级（默认 60）
     * @param isStunned 是否处于失衡状态（默认 false）
     */
    static serializeEnemy(
        enemy: Enemy,
        level: number = 60,
        isStunned: boolean = false,
        hasCorruptionShield: boolean = false
    ): SerializedEnemy {
        // 获取各元素抗性
        const resistance: Partial<Record<string, number>> = {
            ice: enemy.ice_dmg_resistance,
            fire: enemy.fire_dmg_resistance,
            electric: enemy.electric_dmg_resistance,
            physical: enemy.physical_dmg_resistance,
            ether: enemy.ether_dmg_resistance,
            wind: enemy.wind_dmg_resistance,
        };

        return {
            level,
            def: hasCorruptionShield ? enemy.defense * 2 : enemy.defense,
            resistance,
            isStunned,
            stunVulnerability: isStunned ? (1 + enemy.stun_vulnerability_multiplier) : 1.0,
        };
    }

    // ============================================================================
    // 技能序列化
    // ============================================================================



    /**
     * 创建 SerializedSkill
     */
    static createSkill(params: SkillParams): SerializedSkill {
        return {
            id: params.id,
            name: params.name,
            ratio: params.ratio,
            element: params.element,
            tags: params.tags,
            isPenetration: params.isPenetration,
            anomalyBuildup: params.anomalyBuildup ?? 0,
        };
    }

    static buildFastRequest = prepare;

    /** 兼容旧入口。手选有效词条只是偏好，不能证明实际收益或 Top K 支配关系。 */
    static applyDominancePruning(discs: DriveDisk[], _effectiveStats: PropertyType[]): DriveDisk[] {
        return discs;
    }

    /**
     * 主词条限定剪枝
     *
     * 只保留主词条在限定列表中的驱动盘（456位置）
     *
     * @param discs 驱动盘列表
     * @param mainStatFilters 主词条限定器 { [position]: PropertyType[] }
     * @returns 剪枝后的驱动盘列表
     */
    static applyMainStatFilterPruning(
        discs: DriveDisk[],
        mainStatFilters: Partial<Record<number, PropertyType[]>>
    ): DriveDisk[] {
        return discs.filter(disc => {
            const position = disc.position;
            const filters = mainStatFilters[position];

            // 如果该位置没有设置限定，保留所有盘
            if (!filters || filters.length === 0) {
                return true;
            }

            // 只保留主词条在限定列表中的盘
            return filters.includes(disc.main_stat);
        });
    }

    /**
     * 装备优先级排除剪枝
     *
     * 排除高优先级队伍身上的驱动盘
     *
     * @param discs 驱动盘列表
     * @param excludedDiscIds 排除的驱动盘ID列表
     * @returns 剪枝后的驱动盘列表
     */
    static applyTeamPriorityPruning(
        discs: DriveDisk[],
        excludedDiscIds: string[]
    ): DriveDisk[] {
        if (excludedDiscIds.length === 0) {
            return discs;
        }

        const excludedSet = new Set(excludedDiscIds);
        return discs.filter(disc => !excludedSet.has(disc.id));
    }
}
