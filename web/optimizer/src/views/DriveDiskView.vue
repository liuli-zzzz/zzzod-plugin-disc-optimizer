<template>
  <div class="flex flex-col h-full min-h-0">
    <!-- 右侧滚动区域 -->
    <div class="flex-1 overflow-y-auto p-4 min-h-0 bg-base-200">
      <!-- 主容器（6XL宽度） -->
      <div class="max-w-6xl mx-auto warehouse">
        <!-- 过滤卡片 -->
        <section class="warehouse-filters bg-base-100" aria-label="筛选驱动盘">
          <div class="warehouse-toolbar">
            <div class="warehouse-heading">驱动盘 <span>{{ filteredAndSortedDisks.length }} 张</span></div>
            <button v-if="filters.sets.length" class="warehouse-clear" type="button" @click="clearSetFilters">清空套装</button>
            <button type="button" class="warehouse-add" @click="openCreateModal">
              <span aria-hidden="true">＋</span><span>添加驱动盘</span>
            </button>
          </div>
          <div class="warehouse-sets" :class="{'warehouse-folded': !showAllSets}">
            <button v-for="set in availableSets" :key="set" class="warehouse-choice" type="button"
              :aria-pressed="!onlyUpgrades&&filters.sets.includes(set)" @click="toggleSet(set)">
              <img :src="getSetIcon(set)" alt="" />
              <span>{{ set }}</span>
            </button>
          </div>
          <button v-if="availableSets.length>6" class="warehouse-expand" :aria-expanded="showAllSets"
            type="button" @click="showAllSets=!showAllSets">
            {{ showAllSets ? '收起套装' : '全部 ' + availableSets.length + ' 套' }}
            {{ filters.sets.length ? ' · 已选 ' + filters.sets.length : '' }}
          </button>
          <div class="warehouse-slots" role="group" aria-label="号位">
            <button v-for="pos in positions" :key="pos.value" type="button"
              :aria-pressed="!onlyUpgrades&&filters.positions.includes(pos.value)" @click="selectPosition(pos.value)">
              {{ pos.label }}<span> 号</span>
            </button>
          </div>
        </section>

        <div v-if="actor" class="disk-legend">
          <label>按角色看
            <select aria-label="驱动盘参考角色" v-model="actorId">
              <option v-for="agent in inventory.agents" :value="agent.id" :key="agent.id">{{ agent.name_cn }}</option>
            </select>
          </label>
          <span class="disk-key"><i class="disk-good"></i>有效副词条</span>
          <span class="disk-key"><i class="disk-max"></i>已满级</span>
          <button v-if="upgrades.size" type="button" class="disk-find" data-testid="only-upgrades"
            :aria-pressed="onlyUpgrades" @click="onlyUpgrades=!onlyUpgrades">
            {{ onlyUpgrades?'返回原筛选':'只看强化' }} · {{ upgrades.size }} 张
          </button>
          <button v-if="nextUpgrade" type="button" class="disk-find" data-testid="locate-upgrade" @click="locateUpgrade">
            <span>{{ nextUpgrade.disc.position }} 号 {{ nextUpgrade.disc.set_name }} {{discId(nextUpgrade.disc.id)}} · +{{nextUpgrade.disc.level}} → +{{ nextUpgrade.next }}</span>
            <strong>定位 ↓</strong>
          </button>
          <span v-else class="text-xs opacity-75">{{ subjectError || claimWarning || (!advice ? '正在核对角色…' :
            advice.diagnosis?.status==='review' ? '先核对角色与穿戴' :
            advice.diagnosis?.status==='preview' ? '试算中，暂不标记强化' : '当前没有推荐强化的盘') }}</span>
        </div>
        <div v-else class="mb-3 text-sm">导入角色后可查看有效词条和强化建议。</div>

        <div class="warehouse-grid" ref="grid">
          <DriveDiskCard
            v-for="disk in filteredAndSortedDisks"
            :key="disk.id"
            :disk="disk"
            :highlight-stats="advice?.active"
            :upgrade="upgrades.get(disk.id)"
            @edit="openEditModal"
            @update:locked="handleUpdateLocked"
            @update:trash="handleUpdateTrash"
          />
        </div>

        <!-- 空状态 -->
        <div v-if="filteredAndSortedDisks.length === 0" class="flex flex-col items-center justify-center min-h-100 text-base-content/50 text-xl">
          <div class="text-6xl mb-4">🔍</div>
          <p>没有找到符合条件的驱动盘</p>
        </div>
      </div>
    </div>

    <!-- 创建驱动盘弹窗 -->
    <DriveDiskCreateModal
      :show="showCreateModal"
      @cancel="closeCreateModal"
      @created="handleCreated"
    />

    <!-- 编辑驱动盘弹窗 -->
    <DriveDiskEditModal
      :show="showEditModal"
      :disk-id="editingDiskId"
      @cancel="closeEditModal"
      @saved="handleEdited"
      @deleted="handleDeleted"
    />
  </div>
</template>

<script setup lang="ts">
import './inventory.css'
import { ref, computed, onMounted, watch, nextTick } from 'vue';
import { useDiscPlan } from '../workbench/use-disc-plan'
import { choices,discId } from '../workbench/inventory'
import { useSaveStore } from '../stores/save.store';
import { useGameDataStore } from '../stores/game-data.store';
import DriveDiskCard from '../components/business/DriveDiskCard.vue';
import DriveDiskCreateModal from '../components/business/DriveDiskCreateModal.vue';
import DriveDiskEditModal from '../components/business/DriveDiskEditModal.vue';
import { DriveDiskPosition } from '../model/drive-disk';
import { iconService } from '../services/icon.service';

const saveStore = useSaveStore();
const gameDataStore = useGameDataStore();

// 创建弹窗控制
const showCreateModal = ref(false);
const showEditModal = ref(false);
const editingDiskId = ref<string | null>(null);

// 筛选条件
const { inventory, actor, actorId, s, advice, resume, subjectError, claimWarning } = useDiscPlan()
watch(actor, a => {
  if (a) actorId.value = a.id
  s.value = a ? choices(a) : undefined
}, { immediate: true })
resume()
const grid = ref<HTMLElement>()
const onlyUpgrades=ref(false)
watch(actor,()=>{onlyUpgrades.value=false})
const upgrades = computed(() => {
  const plan = advice.value
  const status = plan?.diagnosis?.status
  type Entry={disc:typeof inventory.value.discs[number];next:number;label:string;rank:number;risky?:boolean;hint?:string}
  const items=new Map<string,Entry>()
  if (!plan || claimWarning.value || status==='review' || status==='preview' || status==='fill')return items
  const step=plan.upgrades?.steps[0]
  if(step&&!step.disc.trash&&step.disc.level<step.disc.levelCap){
    const label = status==='change' ? '换后升' : step.current ? '推荐强化' : '备选强化'
    items.set(step.disc.id,{disc:step.disc,next:step.next,label,rank:0})
  }
  for(const row of plan.trials){
    const label=(row.margin?'试升':'高风险')+' '+discId(row.disc.id)
    const hint=row.watch+(row.hits?' · 剩 '+row.left+' 档需中 '+row.hits+' 次':' · 升后复查')
    items.set(row.disc.id,{disc:row.disc,next:row.next,label,hint,risky:!row.margin,rank:items.size})
  }
  return items
})
const nextUpgrade = computed(()=>upgrades.value.values().next().value)
async function locateUpgrade() {
  const target=nextUpgrade.value?.disc
  if (!target) return
  if(!onlyUpgrades.value){
    if (filters.value.sets.length && !filters.value.sets.includes(target.set_name)) clearSetFilters()
    selectPosition(target.position)
  }
  await nextTick()
  const card=grid.value?.querySelector<HTMLElement>('[data-upgrade]')
  card?.focus({preventScroll:true})
  card?.scrollIntoView({block:'center'})
}
const showAllSets = ref(false)
const filters = ref({
  sets: [] as string[],
  positions: [DriveDiskPosition.SLOT_1] as DriveDiskPosition[],
});

// 部位选项
const positions = [
  { value: DriveDiskPosition.SLOT_1, label: '1' },
  { value: DriveDiskPosition.SLOT_2, label: '2' },
  { value: DriveDiskPosition.SLOT_3, label: '3' },
  { value: DriveDiskPosition.SLOT_4, label: '4' },
  { value: DriveDiskPosition.SLOT_5, label: '5' },
  { value: DriveDiskPosition.SLOT_6, label: '6' },
];

// 计算属性
const allDisks = computed(() => saveStore.driveDisks);

// 可用套装列表（从所有驱动盘中提取）
const availableSets = computed(() => {
  const setNames = new Set<string>();
  allDisks.value.forEach(disk => {
    if (disk.set_name) {
      setNames.add(disk.set_name);
    }
  });
  return Array.from(setNames).sort();
});

// 筛选和排序后的驱动盘
const filteredAndSortedDisks = computed(() => {
  if(onlyUpgrades.value&&upgrades.value.size)return [...upgrades.value.values()].map(row=>row.disc)
  let result = [...allDisks.value];

  // 应用套装筛选
  if (filters.value.sets.length > 0) {
    result = result.filter(disk =>
      filters.value.sets.includes(disk.set_name)
    );
  }

  // 应用部位筛选
  if (filters.value.positions.length > 0) {
    result = result.filter(disk =>
      filters.value.positions.includes(disk.position)
    );
  }

  // 排序：先按套装，再按部位，再按稀有度
  result.sort((a, b) => {
    const rank=(upgrades.value.get(a.id)?.rank??Infinity)-(upgrades.value.get(b.id)?.rank??Infinity)
    if(rank)return rank
    // 套装名称排序
    const setCompare = a.set_name.localeCompare(b.set_name);
    if (setCompare !== 0) return setCompare;

    // 部位排序
    if (a.position !== b.position) return a.position - b.position;

    // 稀有度排序（S级在前）
    return b.rarity - a.rarity;
  });

  return result;
});

// 选择部位（单选模式）
function selectPosition(position: DriveDiskPosition) {
  onlyUpgrades.value=false
  filters.value.positions = [position];
}

// 清除套装筛选
function clearSetFilters() {
  onlyUpgrades.value=false
  filters.value.sets = [];
}

// 切换套装筛选
function toggleSet(setName: string) {
  onlyUpgrades.value=false
  const index = filters.value.sets.indexOf(setName);
  if (index === -1) {
    filters.value.sets.push(setName);
  } else {
    filters.value.sets.splice(index, 1);
  }
}

// 获取套装图标
function getSetIcon(setName: string): string {
  // 从所有驱动盘中找到该套装的game_id
  const disk = allDisks.value.find(d => d.set_name === setName);
  if (disk) {
    return iconService.getEquipmentIconById(disk.game_id);
  }
  return '';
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

function openEditModal(diskId: string) {
  editingDiskId.value = diskId;
  showEditModal.value = true;
}

function closeEditModal() {
  showEditModal.value = false;
  editingDiskId.value = null;
}

function handleEdited() {
  closeEditModal();
}

function handleDeleted() {
  closeEditModal();
}

// 处理锁定状态更新
async function handleUpdateLocked(diskId: string, locked: boolean) {
  await saveStore.updateDriveDiskLocked(diskId, locked);
}

// 处理弃置状态更新
async function handleUpdateTrash(diskId: string, trash: boolean) {
  await saveStore.updateDriveDiskTrash(diskId, trash);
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
