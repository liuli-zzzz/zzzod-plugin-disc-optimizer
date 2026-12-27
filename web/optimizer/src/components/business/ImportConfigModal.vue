<template>
  <dialog ref="dialog" @cancel.prevent="handleCancel" aria-labelledby="import-title" class="modal" :class="{ 'modal-open': show }">
    <div class="modal-box max-w-2xl">
      <h3 id="import-title" class="font-bold text-lg mb-4">预览本地存档</h3>

      <p class="text-sm break-all mb-1">{{ fileName }} · 只在本机处理</p>
      <p v-if="syncNotice" class="text-sm text-warning mb-2" data-testid="sync-review">{{syncNotice}}</p>
      <p v-if="fromScanner" class="text-sm font-semibold mb-2" data-testid="from-scanner">已从一条龙读取。各实例共用扫描导出目录，请核对账号和目标存档，取消不会写入。</p>
      <p class="text-xs break-all mb-3 text-base-content/80">文件声明的来源为 {{ typeof fileData?.source==='string' ? fileData.source.slice(0,100) : '未知' }}。<span v-if="!fromScanner">请核对文件与目标存档。</span></p>
      <!-- 导入选项 -->
      <div class="space-y-4 mb-6">
        <div class="form-control">
          <label class="label cursor-pointer justify-start gap-3 whitespace-normal">
            <input
              type="checkbox"
              v-model="options.detectDups"
              class="checkbox checkbox-primary"
              :disabled="isBusy"
            />
            <div>
              <span class="label-text font-semibold">检测更新与重复</span>
              <p class="text-xs text-base-content/60">
                识别导入数据中与本地相同或升级的项目，避免创建重复条目
              </p>
            </div>
          </label>
        </div>

        <div class="form-control">
          <label class="label cursor-pointer justify-start gap-3 whitespace-normal">
            <input
              type="checkbox"
              v-model="options.deleteNotInImport"
              class="checkbox checkbox-error"
              :disabled="isBusy || !previewResult?.canDeleteMissing || isParsingPreview"
            />
            <div>
              <span class="label-text font-semibold">清理全量扫描中缺席的驱动盘</span>
              <p class="text-xs text-base-content/60">
                仅全量核对通过时可用。锁盘、已穿戴盘、角色、音擎与队伍保留。
              </p>
            </div>
          </label>
        </div>
      </div>

      <!-- 模式说明 -->
      <div class="alert mb-4" :class="modeAlertClass">
        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" class="stroke-current shrink-0 w-6 h-6">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
        <div>
          <h4 class="font-bold">{{ modeTitle }}</h4>
          <p class="text-xs">{{ modeDescription }}</p>
        </div>
      </div>

      <!-- 目标存档选择 -->
      <div class="form-control mb-4">
        <label class="label">
          <span class="label-text font-semibold">目标存档</span>
        </label>
        <select aria-label="目标存档" v-model="targetSaveName" @change="options.deleteNotInImport=false" class="select select-bordered w-full" :disabled="isBusy">
          <option v-if="canCreateNew !== false" :value="suggestedSaveName">{{ suggestedSaveName }} (新建)</option>
          <option v-for="name in saveNames" :key="name" :value="name">
            {{ name }} (合并)
          </option>
        </select>
      </div>

      <!-- 预览与错误列表 -->
      <div class="space-y-3 mb-4">
        <div v-if="isParsingPreview" class="alert alert-info">
          <span class="loading loading-spinner loading-sm"></span>
          <span>正在解析并生成预览...</span>
        </div>

        <div v-if="previewError" class="alert alert-error">
          <span>{{ previewError }}</span>
        </div>

        <div v-if="previewResult" class="space-y-3">
          <div class="rounded-lg bg-base-200 p-3 text-sm" data-testid="import-summary">
            <strong>{{ previewResult.coverage === 'complete' ? '全量盘数一致' : previewResult.coverage === 'partial' ? '部分扫描' : '覆盖范围未知' }}</strong>
            · 读入 {{ previewResult.discs.import }} 张，保留旧盘 {{ previewResult.discs.notInImport }} 张，
            更新 {{ previewResult.discs.update.length + previewResult.discs.upgraded.length }} 张，
            跳过 {{ previewResult.discs.invalid.length }} 张
            <div v-if="previewResult.scanProfile" class="mt-2" data-testid="scan-profile">
              <p v-if="previewResult.scanProfile.valid">本次影画有记录 {{previewResult.scanProfile.mindscapes}} / {{previewResult.scanProfile.valid}} 人。<span v-if="!previewResult.scanProfile.mindscapes">未读到影画，未知不会当成零影。</span></p>
              <p v-else>这份扫描没有可用角色资料。</p>
              <p>保留旧影画 {{previewResult.scanProfile.retained}} 人。选盘默认按核心技 F 计算，无需扫描核心技。</p>
              <p v-if="previewResult.scanProfile.conflictedEngines" class="text-warning">{{previewResult.scanProfile.conflictedEngines}} 名角色有多把音擎，去选盘页核对穿戴。</p>
            </div>
            <p v-if="previewResult.discs.remove.length" class="font-bold text-error mt-2">确认后将从“{{targetSaveName}}”移除 {{previewResult.discs.remove.length}} 张盘。请先导出备份。</p>
            <p v-for="note in previewResult.notices" :key="note" class="mt-1">{{ note }}</p>
          </div>
          <div class="text-sm text-base-content/70">
            将新增：
            <span class="font-semibold text-success">+{{ previewResult.discs.new.length }}</span> 驱动盘，
            <span class="font-semibold text-success">+{{ previewResult.wengines.new.length }}</span> 音擎，
            <span class="font-semibold text-success">+{{ previewResult.characters.new.length }}</span> 角色
            <span v-if="parseErrors.length" class="text-warning ml-2">
              （{{ parseErrors.length }}条解析失败将被跳过）
            </span>
          </div>

          <!-- 三张统计卡片（并排 + 底色 base-200） -->
          <div class="stats stats-vertical sm:stats-horizontal shadow w-full bg-base-200">
            <div class="stat">
              <div class="stat-title">驱动盘</div>
              <div class="stat-value text-lg">{{ previewResult.discs.import }}</div>
              <div class="stat-desc">
                <span v-if="previewResult.discs.new.length" class="text-success">+{{ previewResult.discs.new.length }}新</span>
                <span v-if="previewResult.discs.upgraded.length" class="text-info ml-1">↑{{ previewResult.discs.upgraded.length }}升级</span>
                <span v-if="previewResult.discs.unchanged.length" class="text-base-content/60 ml-1">={{ previewResult.discs.unchanged.length }}重复</span>
                <span v-if="previewResult.discs.remove.length" class="text-error ml-1">-{{ previewResult.discs.remove.length }}删除</span>
                <span v-if="previewResult.discs.invalid.length" class="text-warning ml-1">!{{ previewResult.discs.invalid.length }}无效</span>
              </div>
            </div>

            <div class="stat">
              <div class="stat-title">音擎</div>
              <div class="stat-value text-lg">{{ previewResult.wengines.import }}</div>
              <div class="stat-desc">
                <span v-if="previewResult.wengines.new.length" class="text-success">+{{ previewResult.wengines.new.length }}新</span>
                <span v-if="previewResult.wengines.upgraded.length" class="text-info ml-1">↑{{ previewResult.wengines.upgraded.length }}升级</span>
                <span v-if="previewResult.wengines.unchanged.length" class="text-base-content/60 ml-1">={{ previewResult.wengines.unchanged.length }}重复</span>
                <span v-if="previewResult.wengines.remove.length" class="text-error ml-1">-{{ previewResult.wengines.remove.length }}删除</span>
                <span v-if="previewResult.wengines.invalid.length" class="text-warning ml-1">!{{ previewResult.wengines.invalid.length }}无效</span>
              </div>
            </div>

            <div class="stat">
              <div class="stat-title">角色</div>
              <div class="stat-value text-lg">{{ previewResult.characters.import }}</div>
              <div class="stat-desc">
                <span v-if="previewResult.characters.new.length" class="text-success">+{{ previewResult.characters.new.length }}新</span>
                <span v-if="previewResult.characters.upgraded.length" class="text-info ml-1">↑{{ previewResult.characters.upgraded.length }}升级</span>
                <span v-if="previewResult.characters.unchanged.length" class="text-base-content/60 ml-1">={{ previewResult.characters.unchanged.length }}重复</span>
                <span v-if="previewResult.characters.remove.length" class="text-error ml-1">-{{ previewResult.characters.remove.length }}删除</span>
                <span v-if="previewResult.characters.invalid.length" class="text-warning ml-1">!{{ previewResult.characters.invalid.length }}无效</span>
              </div>
            </div>
          </div>

          <details v-if="parseErrors.length" class="collapse collapse-arrow bg-base-200">
            <summary class="collapse-title text-sm font-semibold">
              解析失败条目 ({{ parseErrors.length }})
            </summary>
            <div class="collapse-content">
              <div class="max-h-60 overflow-auto space-y-2">
                <div v-for="(e, idx) in parseErrors" :key="idx" class="text-xs">
                  <div class="font-mono break-all">
                    {{ e.type }}: {{ e.displayName }} ({{ e.id }})
                  </div>
                  <div class="text-error/80 break-all">
                    {{ e.errorMessage }}
                  </div>
                </div>
              </div>
            </div>
          </details>
        </div>
      </div>

      <!-- 操作按钮 -->
      <div class="modal-action">
        <button class="btn" @click="handleCancel">取消</button>
        <button
          class="btn btn-primary"
          :disabled="isBusy || isParsingPreview || !fileData || !previewResult || !!previewError"
          @click="handleConfirm"
        >
          确认导入
        </button>
      </div>
    </div>
    <form method="dialog" class="modal-backdrop">
      <button @click="handleCancel">close</button>
    </form>
  </dialog>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { useSaveStore } from '../../stores/save.store';
import type { ImportOptions, ImportResult } from '../../model/import-result';
import { DEFAULT_IMPORT_OPTIONS } from '../../model/import-result';

const props = defineProps<{
  show: boolean;
  fileData: any | null;
  fileName?: string;
  fromScanner?: boolean;
  syncNotice?: string;
  suggestedSaveName: string;
  saveNames: string[];
  canCreateNew?: boolean;
  defaultTargetSaveName?: string;
  isBusy?: boolean;
}>();

const emit = defineEmits<{
  cancel: [];
  confirm: [payload: { options: ImportOptions; targetSaveName: string }];
}>();

const saveStore = useSaveStore();
const dialog=ref<HTMLDialogElement>()
watch(()=>props.show,visible=>{
  if(visible)dialog.value?.showModal()
  else {
    ++previewReqId
    dialog.value?.close()
  }
},{flush:'post'})

const options = ref<ImportOptions>({ ...DEFAULT_IMPORT_OPTIONS });
const targetSaveName = ref('');
const previewResult = ref<ImportResult | null>(null);
const isParsingPreview = ref(false);
const previewError = ref<string | null>(null);
const isInitializing = ref(false);

const isBusy = computed(() => !!props.isBusy);
const fileData = computed(() => props.fileData);

const parseErrors = computed(() => previewResult.value?.parseErrors ?? []);

// 重置状态
watch(
  () => props.show,
  (show) => {
    if (!show) return;

    // 标记正在初始化，避免触发预览
    isInitializing.value = true;

    options.value = { ...DEFAULT_IMPORT_OPTIONS, fileName:props.fileName };
    if (props.defaultTargetSaveName) {
      targetSaveName.value = props.defaultTargetSaveName;
    } else if (props.canCreateNew === false) {
      targetSaveName.value = props.saveNames[0] ?? props.suggestedSaveName;
    } else {
      targetSaveName.value = props.suggestedSaveName;
    }
    previewResult.value = null;
    previewError.value = null;

    // 初始化完成，手动调用一次预览
    setTimeout(async () => {
      isInitializing.value = false;
      await generatePreview();
    }, 0);
  }
);

// 计算模式说明
const modeTitle = computed(() => options.value.deleteNotInImport && previewResult.value?.canDeleteMissing
  ? '全量合并并清理缺席盘' : options.value.detectDups ? '合并并保留未扫描项目' : '追加驱动盘与音擎')
const modeDescription = computed(() => options.value.detectDups
  ? '按内容逐张匹配。未能确认升级关系的扫描盘另存，保留角色手选。'
  : '重复的盘也会新增，角色仍按角色名保留偏好。')

const modeAlertClass = computed(() => {
  const { detectDups, deleteNotInImport } = options.value;
  if (detectDups && deleteNotInImport) return 'alert-warning';
  if (detectDups && !deleteNotInImport) return 'alert-success';
  if (!detectDups && deleteNotInImport) return 'alert-error';
  return 'alert-info';
});

// 是否有变更（用于决定是否展示统计块）
function handleCancel() {
  emit('cancel');
}

function handleConfirm() {
  if(isParsingPreview.value || !previewResult.value || isBusy.value)return
  emit('confirm', { options: {...options.value}, targetSaveName: targetSaveName.value });
}

let previewReqId = 0;
async function generatePreview() {
  if (!props.show || !props.fileData) {
    previewResult.value = null;
    previewError.value = null;
    return;
  }

  const reqId = ++previewReqId;
  isParsingPreview.value = true;
  previewError.value = null;

  try {
    const { result } = await saveStore.previewZodImportWithOptions(
      props.fileData,
      options.value,
      targetSaveName.value
    );

    // 忽略过期请求（避免 watch + async 竞态）
    if (reqId !== previewReqId) return;

    previewResult.value = result;
    if (!result.canDeleteMissing) options.value.deleteNotInImport = false;
  } catch (err) {
    if (reqId !== previewReqId) return;
    previewResult.value = null;
    previewError.value = err instanceof Error ? err.message : '预览失败';
  } finally {
    if (reqId === previewReqId) {
      isParsingPreview.value = false;
    }
  }
}

watch(
  () => [props.show, props.fileData, targetSaveName.value, options.value.detectDups, options.value.deleteNotInImport] as const,
  async ([show], [oldShow]) => {
    // 如果是 show 从 false 变为 true（对话框刚打开），跳过预览（由重置逻辑处理）
    if (show && !oldShow && isInitializing.value) {
      return;
    }
    if (!show) return;
    if (isBusy.value) return;
    await generatePreview();
  }
);
</script>
