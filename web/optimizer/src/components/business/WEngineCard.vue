<template>
  <div
    class="card bg-base-100 shadow compact-card border border-base-300 w-52 overflow-hidden transition-all"
    :class="{ 'cursor-pointer hover:border-primary hover:shadow-2xl': !readonly }"
    @click="!readonly && $emit('edit', wengine.id)"
  >
    <!-- Image Section with Rarity Gradient -->
    <figure class="engine-cover" :data-rank="rarity.rank">
      <img :src="wengineIconUrl" class="engine-art" :alt="wengine.name" />
      <img :src="getWeaponTypeIconUrl()" class="engine-type" :alt="getWeaponTypeName()" />
      <span class="engine-rank">{{ rarity.label }}</span>
      <div class="engine-meta">
        <strong :title="wengine.name">{{ wengine.name }}</strong>
        <span>{{ engineLevelLabel(wengine) }}　R{{ wengine.refinement }}</span>
      </div>
    </figure>

    <div class="card-body p-3 gap-2">
      <!-- Base Stats -->
      <div class="flex justify-between items-center p-2 rounded">
        <div class="flex flex-col">
            <span class="text-xs text-base-content/60">基础攻击力</span>
            <span class="font-bold text-lg">{{ validEngineLevel(wengine.level, wengine.levelKnown) ? baseAtk.toFixed(0) : '—' }}</span>
        </div>
        <div class="flex flex-col items-end" v-if="randStatType">
            <span class="text-xs text-base-content/60">{{ getPropName(randStatType) }}</span>
            <span class="font-bold text-lg">{{ formatValue(randStat, isPercent(randStatType)) }}</span>
        </div>
      </div>

      <!-- Talent (Collapsible) -->
      <div class="collapse collapse-arrow border border-base-200 bg-base-200 rounded-box" @click.stop>
        <input type="checkbox" />
        <div class="collapse-title text-xs font-medium p-2 min-h-0 flex items-center">
          <span class="truncate">{{ activeTalentName }}</span>
        </div>
        <div class="collapse-content text-xs p-2 pt-0">
          <p class="opacity-80">{{ activeTalentDesc }}</p>
        </div>
      </div>

      <!-- Footer: Equipped -->
      <div v-if="wengine.equipped_agent" class="mt-auto pt-2 border-t border-base-200 flex items-center gap-1 text-xs text-base-content/60">
        <svg xmlns="http://www.w3.org/2000/svg" class="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
        </svg>
        <span>已装备</span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { engineLevelLabel, validEngineLevel } from '../../model/engine-level';
import { computed, ref, onMounted, watch } from 'vue';
import { WEngine } from '../../model/wengine';
import { dataLoaderService } from '../../services/data-loader.service';
import { Rarity, PropertyType, getPropertyCnName, isPercentageProperty, getWeaponCnName } from '../../model/base';
import { iconService } from '../../services/icon.service';

const props = defineProps<{
  wengine: WEngine;
  readonly?: boolean;
}>();

defineEmits<{
  edit: [wengineId: string];
}>();

const detailsVersion = ref(0);

async function ensureWengineReady() {
  if (typeof (props.wengine as any).ensureDetailsLoaded === 'function') {
    await (props.wengine as any).ensureDetailsLoaded();
  }
  detailsVersion.value++;
}

const rarity = computed(() => {
  const rank = dataLoaderService.weaponData?.get(props.wengine.wengine_id)?.rank
  switch (rank) {
    case Rarity.S: return {rank: 'S', label: 'S · 5★'}
    case Rarity.A: return {rank: 'A', label: 'A · 4★'}
    case Rarity.B: return {rank: 'B', label: 'B · 3★'}
    default: return {rank: 'unknown', label: '未知'}
  }
})

const wengineIconUrl = computed(() => {
    // 使用 wengine_id 获取武器图标
    return iconService.getWeaponIconById(props.wengine.wengine_id);
});

function getWeaponTypeIconUrl() {
    return iconService.getWeaponTypeIconUrl(props.wengine.weapon_type);
}

function getWeaponTypeName() {
    return getWeaponCnName(props.wengine.weapon_type);
}

const activeTalent = computed(() => {
    detailsVersion.value;
    return props.wengine.talents.find(t => t.level === props.wengine.refinement);
});

const activeTalentName = computed(() => activeTalent.value?.name || '未知天赋');
const activeTalentDesc = computed(() => activeTalent.value?.description || '无描述');

// 使用 getBaseStats() 获取基础属性
const baseStats = computed(() => {
  detailsVersion.value;
  return props.wengine.getBaseStats();
});

// 从属性集合中获取基础攻击力
const baseAtk = computed(() => {
  return baseStats.value.out_of_combat.get(PropertyType.ATK_BASE) || 0;
});

// 从属性集合中获取随机属性
const randStatType = computed(() => {
  // 遍历所有属性，找到非基础攻击力的属性
  for (const [prop, value] of baseStats.value.out_of_combat.entries()) {
    if (prop !== PropertyType.ATK_BASE && value !== 0) {
      return prop;
    }
  }
  return null;
});

const randStat = computed(() => {
  if (randStatType.value === null) return 0;
  return baseStats.value.out_of_combat.get(randStatType.value) || 0;
});

function getPropName(prop: PropertyType) {
  return getPropertyCnName(prop);
}

function isPercent(prop: PropertyType) {
    return isPercentageProperty(prop);
}

function formatValue(value: number, isPercent: boolean) {
  if (isPercent) {
    return (value * 100).toFixed(1) + '%';
  }
  return value.toFixed(0);
}

onMounted(async () => {
  await ensureWengineReady();
});

watch(() => props.wengine, async () => {
  await ensureWengineReady();
});
</script>

<style scoped>
.compact-card {
  min-height: 220px;
}

.engine-cover {
  --tint: #a3afbc;
  --deep: #596c80;
  position: relative;
  height: 148px;
  width: 100%;
  background: radial-gradient(ellipse at 48% 28%, #ffffff70, transparent 60%),
              linear-gradient(125deg,var(--tint) 30%,var(--deep));
}
.engine-cover[data-rank="S"] { --tint: #ffda64; --deep: #e79021; }
.engine-cover[data-rank="A"] { --tint: #ccacff; --deep: #8a57dc; }
.engine-cover[data-rank="B"] { --tint: #9ad5ff; --deep: #498ec8; }
.engine-art {
  position: absolute;
  height: 124px;
  top: 0;
  width: 100%;
  object-fit: contain;
  filter: drop-shadow(0 6px 5px #1b152733);
}
.engine-art[src^="data:"] { height: 80px; top: 19px; }
.engine-type,.engine-rank {
  position: absolute;
  background: #151922db;
  border-radius: 8px;
  top: 9px;
}
.engine-type { left: 9px; height: 28px; width: 28px; padding: 3px; }
.engine-rank { right: 9px; color: var(--tint); font-size: 12px; font-weight: 800; padding: 3px 7px; }
.engine-meta {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px;
  width: 100%;
  position: absolute;
  bottom: 0;
  padding: 26px 10px 9px;
  background: linear-gradient(transparent,#111622e8 61%);
  color: #fff;
  font-size: 13px;
}
.engine-meta strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; }
.engine-meta span { white-space: nowrap; font-size: 12px; font-weight: 600; }
</style>
