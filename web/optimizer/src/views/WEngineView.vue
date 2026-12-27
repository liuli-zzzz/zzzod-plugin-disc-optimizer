<template>
  <div class="flex flex-col h-full min-h-0">
    <!-- 右侧滚动区域 -->
    <div class="flex-1 overflow-y-auto p-4 min-h-0 bg-base-200">
      <!-- 主容器（6XL宽度） -->
      <div class="max-w-6xl mx-auto warehouse">
        <!-- 过滤卡片 -->
        <section class="warehouse-filters bg-base-100" aria-label="按职业筛选音擎">
          <div class="warehouse-toolbar">
            <div class="warehouse-heading">音擎 <span>{{ filteredAndSortedWEngines.length }} 把</span></div>
            <button type="button" class="warehouse-add" @click="openCreateModal">
              <span aria-hidden="true">＋</span><span>添加音擎</span>
            </button>
          </div>
          <div class="warehouse-types">
            <button v-for="type in weaponTypes" :key="type.value" type="button" class="warehouse-choice"
              :aria-pressed="filters.weaponTypes.includes(type.value)" @click="selectWeaponType(type.value)">
              <img :src="getWeaponTypeIcon(type.value)" alt="" />
              {{ type.label }}
            </button>
          </div>
        </section>

        <div class="warehouse-grid">
          <WEngineCard
            v-for="wengine in filteredAndSortedWEngines"
            :key="wengine.id"
            :wengine="wengine"
            @edit="openEditModal"
          />
        </div>

        <!-- 空状态 -->
        <div v-if="filteredAndSortedWEngines.length === 0" class="flex flex-col items-center justify-center min-h-100 text-base-content/50 text-xl">
          <div class="text-6xl mb-4">🔍</div>
          <p>没有找到符合条件的音擎</p>
        </div>
      </div>
    </div>

    <!-- 创建音擎弹窗 -->
    <WEngineCreateModal
      :show="showCreateModal"
      @cancel="closeCreateModal"
      @created="handleCreated"
    />

    <!-- 编辑音擎弹窗 -->
    <WEngineEditModal
      :show="showEditModal"
      :wengine-id="editingWengineId"
      @cancel="closeEditModal"
      @saved="handleEdited"
    />
  </div>
</template>

<script setup lang="ts">
import './inventory.css'
import { ref, computed, onMounted } from 'vue';
import { useSaveStore } from '../stores/save.store';
import { useGameDataStore } from '../stores/game-data.store';
import WEngineCard from '../components/business/WEngineCard.vue';
import WEngineCreateModal from '../components/business/WEngineCreateModal.vue';
import WEngineEditModal from '../components/business/WEngineEditModal.vue';
import { WeaponType } from '../model/base';
import { iconService } from '../services/icon.service';

const saveStore = useSaveStore();
const gameDataStore = useGameDataStore();

// 创建弹窗控制
const showCreateModal = ref(false);
const showEditModal = ref(false);
const editingWengineId = ref<string | null>(null);

// 筛选条件
const filters = ref({
  weaponTypes: [WeaponType.ATTACK] as WeaponType[],
});

// 武器类型选项
const weaponTypes = [
  { value: WeaponType.ATTACK, label: '强攻' },
  { value: WeaponType.STUN, label: '击破' },
  { value: WeaponType.ANOMALY, label: '异常' },
  { value: WeaponType.SUPPORT, label: '支援' },
  { value: WeaponType.DEFENSE, label: '防护' },
  { value: WeaponType.RUPTURE, label: '命破' },
  { value: WeaponType.VANGUARD, label: '锋御' },
];

// 计算属性
const allWEngines = computed(() => saveStore.wengines);

// 筛选和排序后的音擎
const filteredAndSortedWEngines = computed(() => {
  let result = [...allWEngines.value];

  // 应用武器类型筛选
  if (filters.value.weaponTypes.length > 0) {
    result = result.filter(wengine =>
      filters.value.weaponTypes.includes(wengine.weapon_type)
    );
  }

  // 排序：按等级（从高到低），再按序号（从大到小）
  result.sort((a, b) => {
    // 等级排序（从高到低）
    if (a.level !== b.level) return b.level - a.level;

    // 序号排序（从大到小）
    return b.id.localeCompare(a.id);
  });

  return result;
});

// 选择武器类型（单选模式）
function selectWeaponType(weaponType: WeaponType) {
  filters.value.weaponTypes = [weaponType];
}

// 获取武器类型图标
function getWeaponTypeIcon(weaponType: WeaponType): string {
  return iconService.getWeaponTypeIconUrl(weaponType);
}

// 打开创建弹窗
function openCreateModal() {
  showCreateModal.value = true;
}

// 关闭创建弹窗
function closeCreateModal() {
  showCreateModal.value = false;
}

// 创建成功回调
function handleCreated() {
  closeCreateModal();
}

function openEditModal(wengineId: string) {
  editingWengineId.value = wengineId;
  showEditModal.value = true;
}

function closeEditModal() {
  showEditModal.value = false;
  editingWengineId.value = null;
}

function handleEdited() {
  closeEditModal();
}

// 生命周期
onMounted(async () => {
  // 初始化游戏数据
  if (!gameDataStore.isInitialized) {
    await gameDataStore.initialize();
  }
});
</script>

<style scoped>
</style>
