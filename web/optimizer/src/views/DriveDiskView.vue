<template>
  <div class="flex flex-col h-full min-h-0">
    <!-- 右侧滚动区域 -->
    <div ref="warehouseScroll" class="flex-1 overflow-y-auto p-4 min-h-0 bg-base-200">
      <!-- 主容器（6XL宽度） -->
      <div class="max-w-6xl mx-auto warehouse">
        <!-- 过滤卡片 -->
        <section class="warehouse-filters bg-base-100" aria-label="筛选驱动盘">
          <div class="warehouse-toolbar">
            <div class="warehouse-heading">驱动盘 <span>{{ filteredAndSortedDisks.length }} 张</span></div>
            <button v-if="filters.sets.length" class="warehouse-clear" type="button" @click="clearSetFilters">清空套装</button>
            <button type="button" class="warehouse-add" :aria-pressed="organize"
              data-testid="organize" @click="toggleReview">{{organize?'退出整理':'整理驱动盘'}}</button>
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
          <div :class="{'review-slots':organize}" class="warehouse-slots" role="group" aria-label="号位">
            <button v-if="organize" type="button" :aria-pressed="!filters.positions.length" @click="filters.positions=[]">全号位</button>
            <button v-for="pos in positions" :key="pos.value" type="button"
              :aria-pressed="!onlyUpgrades&&filters.positions.includes(pos.value)" @click="selectPosition(pos.value)">
              {{ pos.label }}<span> 号</span>
            </button>
          </div>
          <DiscReviewPanel v-if="organize" v-model:kind="kind" v-model:wide="wide" :rows="filteredRows" :all="inventory.discs" :guards="guards"
            :reviews="reviews" :waiting="waiting" :busy="busy" :error="markError" @apply="apply" />
        </section>
        <div v-if="message || markError || busy" class="review-message" role="status">
          {{busy?'正在保存…':markError || message}}
          <button v-if="undo && !busy" type="button" class="warehouse-clear" @click="revert">撤销上次标记</button>
        </div>

        <div v-if="actor" class="disk-legend">
          <label>按角色看
            <select aria-label="驱动盘参考角色" v-model="actorId">
              <option v-for="agent in inventory.agents" :value="agent.id" :key="agent.id">{{ agent.name_cn }}</option>
            </select>
          </label>
          <span class="disk-key"><i class="disk-good"></i>有效副词条</span>
          <span class="disk-key"><i class="disk-max"></i>已满级</span>
          <button v-if="!organize && upgrades.size" type="button" class="disk-find" data-testid="only-upgrades"
            :aria-pressed="onlyUpgrades" @click="onlyUpgrades=!onlyUpgrades">
            {{ onlyUpgrades?'返回原筛选':'只看强化' }} · {{ upgrades.size }} 张
          </button>
          <button v-if="!organize && nextUpgrade" type="button" class="disk-find" data-testid="locate-upgrade" @click="locateUpgrade">
            <span>{{ nextUpgrade.disc.position }} 号 {{ nextUpgrade.disc.set_name }} {{discId(nextUpgrade.disc.id)}} · +{{nextUpgrade.disc.level}} → +{{ nextUpgrade.next }}</span>
            <strong>定位 ↓</strong>
          </button>
          <span v-else-if="!organize" class="text-xs opacity-75">{{ subjectError || claimWarning || (!advice ? '正在核对角色…' :
            advice.diagnosis?.status==='review' ? '先核对角色与穿戴' :
            advice.diagnosis?.status==='preview' ? '试算中，暂不标记强化' : '当前没有推荐强化的盘') }}</span>
        </div>
        <div v-else class="mb-3 text-sm">导入角色后可查看有效词条和强化建议。</div>

        <div class="warehouse-grid" ref="grid">
          <DriveDiskCard
            v-for="disk in visibleDiscs"
            :key="disk.id"
            :disk="disk"
            :reason="organize ? reviews.get(disk.id)?.reason : undefined"
            :protected-by="waiting || guards.get(disk.id)" :busy="busy"
            :highlight-stats="advice?.active"
            :upgrade="upgrades.get(disk.id)"
            @edit="openEditModal"
            @update:locked="handleUpdateLocked"
            @update:trash="handleUpdateTrash"
          />
        </div>

        <button v-if="visibleDiscs.length<filteredAndSortedDisks.length" class="warehouse-clear mx-auto block my-4"
          type="button" @click="limit+=60">继续显示 · 还有 {{filteredAndSortedDisks.length-visibleDiscs.length}} 张</button>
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
import DiscReviewPanel from '../components/business/DiscReviewPanel.vue'
import {protectedDiscs,type MarkChange} from '../services/disc-marks'
import {reviewDiscs,type ReviewKind} from '../workbench/disc-review'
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
const props = defineProps<{lockRequest?:number}>()
const warehouseScroll = ref<HTMLElement>()

// 创建弹窗控制
const showCreateModal = ref(false);
const showEditModal = ref(false);
const editingDiskId = ref<string | null>(null);

// 筛选条件
const { inventory, actor, actorId, s, advice, resume, subjectError, claimWarning, checking, evidence } = useDiscPlan()
const busy=ref(false)
watch(actor, (a,previous) => {
  if(busy.value && a && previous?.id===a.id)return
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

const organize=ref(false)
const kind=ref<ReviewKind>('trash')
const wide=ref(false)
const limit=ref(60)
const message=ref('')
const markError=ref('')
const undo=ref<()=>Promise<void>>()
const waiting=computed(()=>claimWarning.value || subjectError.value ||
  (checking.value || actor.value && !advice.value ? '正在核对穿戴与选盘…' : ''))
const guards=computed(()=>{
  const map=saveStore.currentRawSave ? protectedDiscs(saveStore.currentRawSave) : new Map<string,string>()
  for(const id of evidence.value?.discs.keys()??[])map.set(id,'历史穿戴待核对')
  for(const id of Object.values(s.value?.pinned??{}))map.set(id,'当前固定盘')
  const plan=advice.value
  for(const d of plan?.cards??[])if(!map.has(d.id))map.set(d.id,'当前选盘方案')
  for(const d of plan?.upgrades?.target??[])if(!map.has(d.id))map.set(d.id,'强化目标')
  for(const row of plan?.trials??[])map.set(row.disc.id,'试升候选')
  return map
})
const reviews=computed(()=>reviewDiscs(inventory.value.discs,guards.value,wide.value))
let previousSlots:DriveDiskPosition[]=[]
function toggleReview(){
  onlyUpgrades.value=false
  if(!organize.value){
    previousSlots=filters.value.positions
    filters.value.positions=[]
    wide.value=false
    kind.value='trash'
  }else filters.value.positions=previousSlots
  organize.value=!organize.value
}
// Keep the current inventory, filters and undo operation when already in the warehouse.
watch(()=>props.lockRequest, async request=>{
  if(!request)return
  if(!organize.value)toggleReview()
  kind.value='lock'
  showAllSets.value=false
  await nextTick()
  if(warehouseScroll.value)warehouseScroll.value.scrollTop=0
},{immediate:true})
watch(()=>saveStore.currentRawSave,()=>{
  undo.value=undefined
  message.value=''
  markError.value=''
  if(!busy.value)wide.value=false
})
// 筛选和排序后的驱动盘
const filteredRows = computed(() => {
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

const filteredAndSortedDisks=computed(()=>organize.value
  ? filteredRows.value.filter(d=>reviews.value.get(d.id)?.kind===kind.value) : filteredRows.value)
watch([kind,wide,filters,organize],()=>{limit.value=60},{deep:true})
const visibleDiscs=computed(()=>organize.value?filteredAndSortedDisks.value.slice(0,limit.value):filteredAndSortedDisks.value)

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

function handleUpdateLocked(id:string,locked:boolean){
  return apply([{id,mark:locked?'lock':'clear'}])
}
function handleUpdateTrash(id:string,trash:boolean){
  return apply([{id,mark:trash?'trash':'clear'}])
}
async function apply(changes:MarkChange[]){
  if(busy.value || !changes.length)return
  markError.value=''
  busy.value=true
  try{
    if(waiting.value && changes.some(c=>c.mark==='trash'))throw Error(waiting.value)
    const reverse=await saveStore.markDiscs(changes,new Set(guards.value.keys()))
    undo.value=reverse
    const verb={lock:'锁定',trash:'弃置',clear:'移除标记'}[changes[0].mark]
    message.value='已在本地'+verb+' '+changes.length+' 张盘，游戏内未改动。'
  }catch(e){markError.value=e instanceof Error?e.message:String(e)}
  finally{busy.value=false}
}
async function revert(){
  if(!undo.value || busy.value)return
  busy.value=true
  try{
    await undo.value()
    message.value='已撤销上次标记'
    undo.value=undefined
  }catch(e){markError.value=e instanceof Error?e.message:String(e)}
  finally{busy.value=false}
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
.warehouse-toolbar { flex-wrap:wrap }
.review-slots { grid-template-columns:repeat(7,1fr) }
.review-message { margin-bottom:12px; display:flex; align-items:center; flex-wrap:wrap; gap:12px; font-size:13px }
@media(max-width:480px){ .warehouse-heading { width:100% } .review-slots button { font-size:12px } }

</style>
