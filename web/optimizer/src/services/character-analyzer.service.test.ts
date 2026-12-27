import { describe, expect, it } from 'vitest';
import { Agent } from '../model/agent';
import { ElementType, PropertyType, Rarity, WeaponType } from '../model/base';
import { CharacterAnalyzer } from './character-analyzer.service';
import { PresetGenerator } from './preset-generator.service';

describe('默认有效词条', () => {
  it('导入时保留手选词条和盘位，已有配置跳过默认预设', async () => {
    const loader = {
      characterData: new Map([['1181', { EN: 'Grace', type: WeaponType.ANOMALY, element: ElementType.ELECTRIC }]]),
    } as Parameters<typeof Agent.fromZodData>[1];
    const agent = await Agent.fromZodData({
      id: 'slot_2', key: 'Grace', level: 60, core: 6, mindscape: 0, promotion: 5, potential: 0,
      basic: 1, dodge: 1, assist: 1, special: 1, chain: 1, equippedDiscs: {}, equippedWengine: '',
      effectiveStats: ['PEN_', 'ATK_'], pinnedSlots: { 5: 'user_disc' },
    }, loader);
    expect(PresetGenerator.isDefaultAgentConfig(agent)).toBe(false);
    expect(agent.effective_stats).toEqual([PropertyType.PEN_, PropertyType.ATK_]);
    expect(agent.pinned_slots[5]).toBe('user_disc');
  });

  it('按游戏角色而非存档编号应用星见雅的烈霜例外', () => {
    const miyabi = new Agent('save_41', '1091', '星见雅', 60, Rarity.S, ElementType.ICE, WeaponType.ANOMALY);
    const grace = new Agent('1091', '1181', '格莉丝', 60, Rarity.S, ElementType.ELECTRIC, WeaponType.ANOMALY);
    expect(CharacterAnalyzer.recommendEffectiveStats(miyabi)).toContain(PropertyType.CRIT_DMG_);
    expect(CharacterAnalyzer.recommendEffectiveStats(grace)).not.toContain(PropertyType.CRIT_DMG_);
    expect(CharacterAnalyzer.recommendEffectiveStats(grace)).toContain(PropertyType.ANOM_PROF);
  });

  it('预设和角色详情的命破词条一致，生成结果可独立编辑', () => {
    const agent = new Agent('slot', 'sample', '', 60, Rarity.S, ElementType.ETHER, WeaponType.RUPTURE);
    PresetGenerator.generateRecommendedConfigForAgent(agent);
    expect(agent.effective_stats).toEqual(agent.getDefaultEffectiveStats());
    expect(agent.effective_stats).toContain(PropertyType.HP_);
    agent.effective_stats.length = 0;
    expect(CharacterAnalyzer.recommendEffectiveStats(agent)).toContain(PropertyType.HP_);
  });
});
