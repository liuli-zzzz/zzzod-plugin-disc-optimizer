/**
 * 图标服务
 * 负责统一管理和获取游戏内各种资源的图标 URL
 */

import { DataLoaderService } from './data-loader.service';

declare const __BUNDLED_WEBP__: string[]
const available = new Set(typeof __BUNDLED_WEBP__ === 'undefined' ? [] : __BUNDLED_WEBP__)

// These variants used the resource key instead of a matching catalog name.
// Keep them selectable in the legacy view even without their WebP files.
const legacyEnemyVariants = new Set([
  'Monster_DubiousHero', 'Monster_FrenziedManiac', 'Monster_Geppetto', 'Monster_Gloomaron',
  'Monster_GreedyGunner', 'Monster_Guardian', 'Monster_HeavyStriker', 'Monster_HeavyStrikerBoss',
  'Monster_LightfootRover', 'Monster_MetalGorilla', 'Monster_MiasmaDubiousHero',
  'Monster_MiasmaNoranoSlime', 'Monster_MiasmaTerrorBird', 'Monster_Nineveh', 'Monster_Norano',
  'Monster_RagingGuy', 'Monster_RuthlessFiend', 'Monster_SecurityUnitLAAndroid',
  'Monster_SecurityUnitPatroller', 'Monster_ThugAssaulter', 'Monster_ThugBulkyAbuser',
  'Monster_ThugBulkyEnforcer', 'Monster_ThugPoacher', 'Monster_ThugPyromaniac',
  'Monster_ThugRaider', 'Monster_ViciousStriker',
])

function bundled(name:string) {
  return available.has(name+'.webp') ? '/game-data/icons/'+encodeURIComponent(name)+'.webp' : ''
}

/** Text marks indicate an asset not included in this offline version. No remote fallback. */
function mark(name:string) {
  const label = name.replace(/[^\u3400-\u9fffA-Za-z0-9]/g,'').slice(0,2) || '·'
  const size=label.length>1?38:54
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
    <circle cx="50" cy="50" r="48" fill="#1e4339"/>
    <circle cx="50" cy="50" r="43" fill="none" stroke="#bad98f" stroke-width="2"/>
    <text x="50" y="51" font-size="${size}" font-family="sans-serif" font-weight="bold"
      text-anchor="middle" dominant-baseline="central" fill="#e5ffc4">${label}</text></svg>`
  return 'data:image/svg+xml,'+encodeURIComponent(svg)
}

export enum CharacterIconType {
  FULL_BODY = 'full_body', // 全身立绘
  AVATAR = 'avatar',       // 圆形头像
  PORTRAIT = 'portrait',   // 半身像
}

export class IconService {
  private static instance: IconService;

  private constructor() {}

  public static getInstance(): IconService {
    if (!IconService.instance) {
      IconService.instance = new IconService();
    }
    return IconService.instance;
  }

  /**
   * 获取角色图标
   * @param iconCode 角色图标代码 (如 "IconRole09")
   * @param type 图标类型
   */
  public getCharacterIconUrl(iconCode: string, type: CharacterIconType = CharacterIconType.FULL_BODY): string {

    if (!iconCode) {
      console.warn('[IconService.getCharacterIconUrl] Empty iconCode provided');
      return '';
    }

    // 移除可能的路径和扩展名
    let filename = this.extractFilename(iconCode);

    // 根据类型调整文件名
    // 假设基础 filename 是 "IconRoleXX"
    if (filename.startsWith('IconRole')) {
      switch (type) {
        case CharacterIconType.AVATAR:
          // 圆形头像 (IconRoleCircleXX)
          if (!filename.startsWith('IconRoleCircle')) {
            filename = filename.replace('IconRole', 'IconRoleCircle');
          }
          break;
        case CharacterIconType.PORTRAIT:
          // 半身像 (IconRoleCropXX)
          if (!filename.startsWith('IconRoleCrop')) {
            filename = filename.replace('IconRole', 'IconRoleCrop');
          }
          break;
        case CharacterIconType.FULL_BODY:
        default:
          // 全身立绘 (IconRoleXX，保持原样)
          // 确保不包含 Circle 或 Crop
          if (filename.startsWith('IconRoleCircle')) {
            filename = filename.replace('IconRoleCircle', 'IconRole');
          } else if (filename.startsWith('IconRoleCrop')) {
            filename = filename.replace('IconRoleCrop', 'IconRole');
          }
          break;
      }
    }

    const finalUrl = bundled(filename);
    return finalUrl;
  }

  /**
   * 获取角色全身立绘（大图展示）
   * @param characterId 角色游戏ID
   */
  public getCharacterFullBodyById(characterId: string): string {
    return this.getCharacterIconById(characterId, CharacterIconType.FULL_BODY);
  }

  /**
   * 获取角色头像（圆形）
   * @param characterId 角色游戏ID
   */
  public getCharacterAvatarById(characterId: string): string {
    return this.getCharacterIconById(characterId, CharacterIconType.AVATAR);
  }

  /**
   * 获取角色半身像（用于卡片背景）
   * @param characterId 角色游戏ID
   */
  public getCharacterPortraitById(characterId: string): string {
    return this.getCharacterIconById(characterId, CharacterIconType.PORTRAIT);
  }

  /**
   * 通过角色ID获取图标（内部方法）
   * @param characterId 角色游戏ID
   * @param type 图标类型
   */
  private getCharacterIconById(characterId: string, type: CharacterIconType): string {

    const dataLoader = DataLoaderService.getInstance();
    const character = dataLoader.characterData?.get(characterId);

    if (!character) {
      console.warn('[IconService.getCharacterIconById] Character not found:', characterId);
      return '';
    }

    if (!character.icon) {
      console.warn('[IconService.getCharacterIconById] Character has no icon:', characterId, character);
      return '';
    }

    // A verified avatar also works on compact cards when a crop isn't available.
    return this.getCharacterIconUrl(character.icon, type)
      || (type !== CharacterIconType.AVATAR && this.getCharacterIconUrl(character.icon, CharacterIconType.AVATAR))
      || mark(character.CHS || '角色');
  }

  /**
   * 获取音擎(武器)图标
   * @param iconCode 音擎图标代码 (如 "Weapon_A_1081")
   */
  public getWeaponIconUrl(iconCode: string): string {
    if (!iconCode) return '';
    const filename = this.extractFilename(iconCode);
    return bundled(filename);
  }

  /**
   * 通过音擎ID获取图标
   * @param weaponId 音擎ID
   */
  public getWeaponIconById(weaponId: string): string {
    if (!weaponId) return '';

    const dataLoader = DataLoaderService.getInstance();
    const weapon = dataLoader.weaponData?.get(weaponId);

    // 如果找到了数据且有icon字段，直接使用
    if (weapon && weapon.icon) {
      return this.getWeaponIconUrl(weapon.icon) || mark(weapon.CHS || '音擎');
    }

    // Fallback logic from image-helper.ts
    // 如果 ID 包含 "Weapon_" 前缀，直接使用
    if (weaponId.startsWith('Weapon_')) {
      return bundled(weaponId) || mark('音擎');
    }

    // 尝试构造 S 级图标作为默认
    return bundled('Weapon_S_'+weaponId) || mark('音擎');
  }

  /**
   * 获取驱动盘(装备)图标
   * @param iconPath 完整图标路径 (如 "UI/Sprite/.../SuitWhiteWaterBallad.png")
   */
  public getEquipmentIconUrl(iconPath: string): string {
    if (!iconPath) return '';
    const filename = this.extractFilename(iconPath);
    return bundled(filename);
  }

  /**
   * 通过驱动盘ID获取图标
   * @param equipmentId 驱动盘ID
   */
  public getEquipmentIconById(equipmentId: string): string {
    if (!equipmentId) return '';

    const dataLoader = DataLoaderService.getInstance();
    const equipment = dataLoader.equipmentData?.get(equipmentId);
    if (!equipment || !equipment.icon) {
      return '';
    }
    return this.getEquipmentIconUrl(equipment.icon) || mark(equipment.CHS?.name || '套装');
  }

  /**
   * 获取邦布图标
   * @param iconPath 完整图标路径
   */
  public getBangbooIconUrl(iconPath: string): string {
    if (!iconPath) return '';
    const filename = this.extractFilename(iconPath);
    return bundled(filename);
  }

  /**
   * 通过邦布ID获取图标
   * @param bangbooId 邦布ID
   */
  public getBangbooIconById(bangbooId: string): string {
    const dataLoader = DataLoaderService.getInstance();

    const index = dataLoader.bangbooIndexData?.get(bangbooId);
    const name = dataLoader.bangbooData?.get(bangbooId)?.CHS || index?.CHS;
    // Eous has a battle ID but no garage entry. Never substitute catalog-only 阿饭 (54010).
    return (index?.icon && this.getBangbooIconUrl(index.icon))
      || (bangbooId === '50001' && bundled('BangbooEous'))
      || (name ? mark(name) : '');
  }

  /**
   * 获取敌人图标
   * @param iconPath 完整图标路径
   */
  public getEnemyIconUrl(iconPath: string): string {
    if (!iconPath) return '';
    const filename = this.extractFilename(iconPath);
    return bundled(filename);
  }

  public hasEnemyIcon(enemyId: string): boolean {
    const loader = DataLoaderService.getInstance()
    const enemy = loader.enemyData?.get(enemyId)
    if (!enemy) return false
    if (legacyEnemyVariants.has(enemy.code_name)) return true
    for (const entry of loader.enemyIndexData?.values() ?? []) {
      if (enemy.CHS && entry.CHS === enemy.CHS && entry.icon) return true
    }
    return false
  }

  public getEnemyIconById(enemyId: string): string {
    const enemy = DataLoaderService.getInstance().enemyData?.get(enemyId)
    return enemy ? mark(enemy.CHS || enemy.full_name || '敌人') : ''
  }

  /**
   * 获取属性图标
   * @param element 属性名称 (如 "Ice", "Fire", "Electric", "Physical", "Ether")
   */
  public getElementIconUrl(element: string | number): string {

    if (!element) {
      console.warn('[IconService.getElementIconUrl] Empty element provided');
      return '';
    }

    let elementStr = String(element);
    if (elementStr === '300') return bundled('IconLuminous') || mark('流明');

    // 如果是数字ID，尝试转换 (虽然这里直接用英文名更方便)
    // 200: Physical, 201: Fire, 202: Ice, 203: Electric, 205: Ether
    const idMap: Record<string, string> = {
      '200': 'Physical',
      '201': 'Fire',
      '202': 'Ice',
      '203': 'Electric',
      '204': 'Wind',
      '205': 'Ether'
    };

    if (idMap[elementStr]) {
      elementStr = idMap[elementStr];
    }

    // 首字母大写
    const normalized = elementStr.charAt(0).toUpperCase() + elementStr.slice(1).toLowerCase();
    const finalUrl = bundled('Icon'+normalized) || mark(normalized==='Wind'?'风':'属性');
    return finalUrl;
  }

  /**
   * 获取技能图标
   * @param skillType 技能类型 (e.g., 'normal', 'dodge', 'core')
   */
  public getSkillIconUrl(skillType: string): string {
    const skillIconMap: Record<string, string> = {
      normal: 'Icon_Normal',
      dodge: 'Icon_Evade',
      assist: 'Icon_Switch',
      special: 'Icon_SpecialReady',
      chain: 'Icon_UltimateReady',
      core: 'Icon_CoreSkill',
    };
    const filename = skillIconMap[skillType.toLowerCase()];
    if (filename) {
      return bundled(filename);
    }
    return '';
  }

  /**
   * 获取武器类型图标
   * @param weaponType 武器类型枚举值 (1-7)
   */
  public getWeaponTypeIconUrl(weaponType: number): string {
    const weaponTypeIconMap: Record<number, string> = {
      1: 'IconAttackType',    // 强攻
      2: 'IconStun',          // 击破
      3: 'IconAnomaly',       // 异常
      4: 'IconSupport',       // 支援
      5: 'IconDefense',       // 防护
      7: 'IconVanguard',
      6: 'IconRupture',       // 未知类型6
    };
    const filename = weaponTypeIconMap[weaponType];
    if (filename) {
      return bundled(filename) || mark(weaponType===7?'锋御':'职业');
    }
    return '';
  }

  /**
   * 从路径中提取文件名 (不含扩展名)
   */
  private extractFilename(path: string): string {
    if (!path) return '';
    // 获取最后一部分
    const basename = path.split('/').pop() || path;
    // 移除扩展名
    const result = basename.replace(/\.(png|jpg|jpeg|webp)$/i, '');
    return result;
  }
}

export const iconService = IconService.getInstance();
