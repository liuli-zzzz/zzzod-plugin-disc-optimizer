<template>
  <div class="min-h-screen bg-base-200 p-4 md:p-8">
    <!-- 导入进度遮罩 -->
    <div v-if="isImporting" class="fixed inset-0 bg-black/50 z-50 flex items-center justify-center">
      <div class="card bg-base-100 shadow-xl w-96">
        <div class="card-body items-center text-center">
          <span class="loading loading-spinner loading-lg text-primary"></span>
          <h3 class="card-title mt-4">正在导入存档</h3>
          <p class="text-sm text-base-content/70">{{ importStatus }}</p>
          <progress aria-label="保存中" class="progress progress-primary w-full mt-2"></progress>
          <p class="text-xs text-base-content/50 mt-2">请勿离开此页面...</p>
        </div>
      </div>
    </div>

    <div class="max-w-5xl mx-auto space-y-6">
      <div v-if="legacy.length" class="alert alert-warning flex flex-wrap">
        <span>检测到未迁移的旧存储。本页显示 IndexedDB 中的存档。可先下载旧档，再预览导入到新存档。</span>
        <button class="btn btn-sm" v-for="[name,data] of legacy" :key="name"
          @click="downloadJson(JSON.stringify(data,null,2),name+'_旧存档.json')">下载旧档 · {{name}}</button>
      </div>
      <div v-if="saveStore.error && !importError" role="alert" class="alert alert-warning">{{ saveStore.error }}</div>
      <!-- 存档列表 -->
      <div class="card bg-base-100 shadow">
        <div class="card-body">
          <div class="flex justify-between items-center mb-4">
            <h3 class="card-title">存档列表 ({{ saveNames.length }}/5)</h3>
            <button
              @click="createNewSave"
              class="btn btn-primary btn-sm"
              :disabled="saveNames.length >= 5 || isImporting"
            >
              + 新建存档
            </button>
          </div>

          <div class="overflow-x-auto">
            <table class="table table-zebra local-saves">
              <thead>
                <tr>
                  <th>存档名</th>
                  <th>角色数</th>
                  <th>音擎数</th>
                  <th>驱动盘数</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="name in saveNames" :key="name" :class="{ 'bg-primary/20': name === currentSaveName }">
                  <td>
                    <span class="font-bold">{{ name }}</span>
                    <span v-if="name === currentSaveName" class="badge badge-primary ml-2">当前</span>
                  </td>
                  <td>{{ getSaveStats(name).characters }}</td>
                  <td>{{ getSaveStats(name).wengines }}</td>
                  <td>{{ getSaveStats(name).discs }}</td>
                  <td>
                    <div class="flex flex-wrap gap-2">
                      <button
                        v-if="name !== currentSaveName"
                        @click="switchToSave(name)"
                        class="btn btn-sm btn-primary"
                        :disabled="isImporting"
                      >
                        切换
                      </button>
                      <button
                        @click="exportSave(name)"
                        class="btn btn-sm btn-secondary"
                        :disabled="isImporting"
                      >
                        导出
                      </button>
                      <button class="btn btn-sm btn-ghost" :disabled="isImporting" @click="originalFile(name)">导出原件</button>
                      <button class="btn btn-sm btn-outline" :disabled="isImporting" @click="restore(name)">恢复备份</button>
                      <button
                        @click="deleteSave(name)"
                        class="btn btn-sm btn-error"
                        :disabled="saveNames.length === 1 || isImporting"
                      >
                        删除
                      </button>
                    </div>
                  </td>
                </tr>
                <tr v-if="saveNames.length === 0">
                  <td colspan="5" class="text-center text-gray-500">暂无存档</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <p class="text-sm text-base-content/75">这些存档只在当前浏览器和本机地址中可见。更换浏览器、清除站点数据或卸载前，请逐个导出。删除存档也会删除这个存档的原件与备份。</p>
      <!-- 导入存档 -->
      <div class="card bg-base-100 shadow">
        <div class="card-body">
          <section v-if="instance" class="space-y-2 mb-3">
            <h3 class="card-title">一条龙扫描同步</h3>
            <ScanEntry :disabled="isImporting || showConfigModal" />
            <label class="flex gap-3 items-center flex-wrap text-sm">扫描完成后
              <select class="select select-bordered max-w-full" :value="syncMode" aria-label="扫描同步目标"
                @change="setSyncMode(($event.target as HTMLSelectElement).value)" :disabled="isImporting">
                <option value="auto">自动识别唯一仓库</option>
                <option v-for="name in saveNames" :key="name" :value="'save:'+name">同步到「{{ name }}」</option>
                <option value="preview">每次先预览</option>
              </select>
            </label>
            <p class="text-sm" data-testid="sync-destination">{{destination?'下次自动合并到「'+destination+'」，不删除缺项。':'下次请在预览中选择目标存档。'}}可从存档列表恢复上次导入前的备份。</p>
            <p class="text-sm text-base-content/75">同一实例切换不同账号时，建议选「每次先预览」。</p>
          </section>
          <h3 class="card-title">导入存档</h3>
          <p class="text-sm text-base-content/75">找不到文件？从一条龙的优化器齿轮按时间选「预览所选导出」。若角色和盘分两次扫描，依次导入同一存档即可。</p>
          <label class="rounded-lg border border-dashed p-4 space-y-2 cursor-pointer"
            :class="dragging?'border-primary bg-primary/10':'border-base-content/30'"
            @dragover.prevent="dragging=true" @dragleave.prevent="dragging=false" @drop.prevent="dropFile">
            <span class="block text-sm">拖入扫描结果或 ZOD 文件，也可点击选择。确认前只预览。</span>
            <input type="file" accept=".json" @change="handleFileSelect"
              class="file-input file-input-bordered w-full max-w-xs" :disabled="isImporting"/>
          </label>
          <div v-if="saveNames.length >= 5" class="text-warning mt-2">
            已达 5 个存档。请选择要合并的存档，或先导出并整理旧档。
          </div>
          <div v-if="importError" class="alert alert-error mt-4">
            <span>{{ importError }}</span>
          </div>
          <div v-if="importSuccess" class="alert alert-success mt-4">
            <span>{{ importSuccessMessage }}</span>
            <button class="btn btn-sm" @click="$emit('openWorkbench')">去选盘</button>
          </div>
        </div>
      </div>
    </div>

    <ImportConfigModal
      :show="showConfigModal"
      :fileData="pendingFileData"
      :file-name="pendingFileName"
      :from-scanner="fromScanner"
      :sync-notice="syncNotice"
      :suggestedSaveName="pendingSaveName"
      :saveNames="saveNames"
      :canCreateNew="saveNames.length < 5"
      :defaultTargetSaveName="syncNotice && destination || currentSaveName || undefined"
      :isBusy="isImporting"
      @cancel="closeConfigModal"
      @confirm="handleModalConfirm"
    />
  </div>
</template>

<script setup lang="ts">
const emit=defineEmits<{openWorkbench:[];synced:[message:string]}>()
import { ref, computed, onMounted } from 'vue';
import { takeScannerPreview, scanTarget, syncKey } from '../services/scanner-preview';
import { dbService } from '../services/db.service'
import { legacySaves } from '../services/inventory-storage'
import { useSaveStore } from '../stores/save.store';
import type { ImportOptions, ImportResult } from '../model/import-result';
import { DEFAULT_IMPORT_OPTIONS } from '../model/import-result';
import ImportConfigModal from '../components/business/ImportConfigModal.vue';
import ScanEntry from '../components/business/ScanEntry.vue';

const saveStore = useSaveStore();
function oldSaves(){
  try {return dbService.isAvailable?[...legacySaves()]:[]}
  catch {return []}
}
const legacy=oldSaves()

// 基础状态
const importError = ref<string | null>(null);
const importSuccess = ref(false);
const importSuccessMessage = ref('数据导入成功！');

// 进度状态
const isImporting = ref(false);
const importStatus = ref('准备中...');

// 配置对话框状态
const showConfigModal = ref(false);
const pendingFileName = ref('');
const fromScanner = ref(false);
const instance=/^实例 \d+$/.test(document.querySelector<HTMLMetaElement>('meta[name=disc-space]')?.content??'')
const syncNotice=ref('')
const dragging=ref(false)
const syncMode=ref(localStorage.getItem(syncKey)??'auto')
const destination=computed(()=>scanTarget(saveStore.rawSaves,saveStore.currentSaveName,syncMode.value))
function setSyncMode(mode:string){
  try{
    localStorage.setItem(syncKey,mode)
    syncMode.value=mode
  }catch{importError.value='无法保存同步偏好，请检查浏览器存储权限。'}
}
const pendingFileData = ref<any>(null);
const pendingSaveName = ref('');
const targetSaveName = ref('');
const importOptions = ref<ImportOptions>({ ...DEFAULT_IMPORT_OPTIONS });

const saveNames = computed(() => saveStore.saveNames);
const currentSaveName = computed(() => saveStore.currentSaveName);

function getSaveStats(name: string) {
  const save = saveStore.saves.get(name);
  if (save) {
    return {
      characters: save.getAllAgents().length,
      wengines: save.getAllWEngines().length,
      discs: save.getAllDriveDisks().length,
    };
  }

  const rawSave = saveStore.rawSaves.get(name);
  if (rawSave) {
    return {
      characters: rawSave.characters?.length ?? 0,
      wengines: rawSave.wengines?.length ?? 0,
      discs: rawSave.discs?.length ?? 0,
    };
  }

  return { characters: 0, wengines: 0, discs: 0 };
}

async function createNewSave() {
  if (saveNames.value.length >= 5) {
    alert('存档已满（5个），请先删除一个存档');
    return;
  }

  const name = prompt('请输入存档名称：');
  if (!name) return;

  if (saveNames.value.includes(name)) {
    alert('存档名称已存在');
    return;
  }

  try {
    await saveStore.createSave(name.trim());
    importSuccess.value=false
  } catch (err) {
    alert('创建存档失败: ' + (err instanceof Error ? err.message : '未知错误'));
  }
}

async function switchToSave(name: string) {
  try {
    const success = await saveStore.switchSave(name);
    importSuccess.value=false
    if (!success) {
      alert('切换存档失败');
    }
  } catch (err) {
    alert('切换存档失败: ' + (err instanceof Error ? err.message : '未知错误'));
  }
}

async function deleteSave(name: string) {
  if (!confirm(`确定要删除存档“${name}”、最近导入原件和备份吗？此操作无法撤销。`)) {
    return;
  }

  try {
    importSuccess.value=false
    if(!await saveStore.deleteSave(name))alert('无法删除，请刷新后重新选择存档')
    else if(syncMode.value==='save:'+name)setSyncMode('preview')
  } catch(e){alert(e instanceof Error?e.message:'删除失败')}
}

function exportSave(name: string) {
  try {
    const data = saveStore.exportSingleSave(name);
    downloadJson(data, `${name}_${Date.now()}.json`);
  } catch (err) {
    alert('导出存档失败: ' + (err instanceof Error ? err.message : '未知错误'));
  }
}

// 选择文件后，先解析数据再弹出配置对话框
async function originalFile(name:string) {
  const source = await saveStore.getImportRecord(name,'input')
  if (source) downloadJson(JSON.stringify(source,null,2), name+'_原始导入.json')
  else alert('本存档尚无导入原件')
}

async function restore(name:string) {
  if (!await saveStore.getImportRecord(name,'backup')) return alert('该存档还没有导入前备份')
  if (!confirm('恢复“'+name+'”的上一份备份？当前数据会保存为下一次可恢复的备份。')) return
  isImporting.value = true
  importStatus.value = '正在恢复存档'
  try {
    await saveStore.restoreImport(name)
    importSuccessMessage.value = '已恢复“'+name+'”的上一份备份'
    importSuccess.value = true
    importError.value = null
  } catch(e) { importError.value = String(e) }
  finally { isImporting.value = false }
}

onMounted(async () => {
  const request = takeScannerPreview()
  if (!request) return
  isImporting.value = true
  importStatus.value = '正在接收仓库扫描器导出'
  try {
    const snapshot = await request
    if (snapshot) await previewFile(snapshot.file, true, snapshot.sync)
    else importError.value = '未收到导出文件。请从一条龙齿轮再次预览，或在这里手选 JSON。'
  } finally {
    isImporting.value = false
  }
})

async function dropFile(event:DragEvent){
  dragging.value=false
  if(isImporting.value || showConfigModal.value)return
  const files=event.dataTransfer?.files
  if(files?.length!==1||!files[0].name.toLowerCase().endsWith('.json')){
    importError.value='请一次拖入一个 JSON 文件。'
    return
  }
  await previewFile(files[0],false)
}

async function handleFileSelect(event: Event) {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]
  if (!file) return
  target.value = ''
  await previewFile(file, false)
}

async function previewFile(file: File, direct: boolean, sync=false) {
  syncNotice.value=''
  fromScanner.value = direct
  importError.value = null;
  importSuccess.value = false;

  try {
    const content = await readFileAsText(file);
    const data = JSON.parse(content.replace(/^\uFEFF/, ''));
    if (!saveStore.isZodSaveData(data)) throw Error('请选择 ZOD 格式的仓库 JSON 文件')
    pendingFileName.value = file.name
    if(sync&&direct&&instance){
      const name=destination.value
      if(!name||legacy.length||saveStore.error){
        syncNotice.value=syncMode.value==='preview'?'已设置为每次预览。':'请核对账号并选择目标存档。可在存档页指定以后的同步目标。'
      }else{
        try{
          importStatus.value='正在合并到「'+name+'」，保留未扫描的项目'
          const {result,unchanged}=await saveStore.importZodDataWithOptions(data,
            {autoSync:true,detectDups:true,deleteNotInImport:false,fileName:file.name},name)
          const raw=saveStore.rawSaves.get(name)!
          const counts=raw.characters.length+' 人 · '+raw.discs.length+' 张盘 · '+raw.wengines.length+' 条音擎记录'
          const status=unchanged?'仓库无变化':result.coverage==='complete'?'已自动同步':'已增量同步，保留旧数据'
          const message='「'+name+'」'+status+' · '+counts
          if(raw.characters.length && raw.discs.length)emit('synced',message)
          else {
            importSuccess.value=true
            importSuccessMessage.value=message+'。请继续扫描或导入'+(!raw.characters.length?'角色':'驱动盘')+'，合并到这个存档。'
          }
          return
        }catch(e){
          syncNotice.value=e instanceof Error?e.message:'自动同步未完成，请先核对预览。'
        }
      }
    }

    // 生成新的存档名
    const originalName = typeof data.name === 'string' && data.name.trim() ? data.name : '导入存档';
    let saveName = originalName;
    let counter = 1;

    while (saveNames.value.includes(saveName)) {
      saveName = `${originalName}_${counter}`;
      counter++;
    }

    // 设置待导入数据并打开配置对话框
    pendingFileData.value = data;
    pendingSaveName.value = saveName;
    targetSaveName.value = saveName; // 默认新建
    importOptions.value = { ...DEFAULT_IMPORT_OPTIONS };
    showConfigModal.value = true;
  } catch (err) {
    importError.value = err instanceof Error ? err.message : 'JSON解析失败';
  }
}

function closeConfigModal() {
  showConfigModal.value = false;
  pendingFileData.value = null;
}

function handleModalConfirm(payload: { options: ImportOptions; targetSaveName: string }) {
  importOptions.value = payload.options;
  targetSaveName.value = payload.targetSaveName;
  void confirmImport();
}

// 确认导入，显示进度条并执行
async function confirmImport() {
  if (!pendingFileData.value) return;

  showConfigModal.value = false;
  isImporting.value = true;
  importStatus.value = '正在核对数据并保存到本机';
  try {
    // 使用带选项的导入方法
    const { result } = await saveStore.importZodDataWithOptions(
      pendingFileData.value,
      importOptions.value,
      targetSaveName.value
    );

    // 生成成功消息
    importSuccessMessage.value = '“'+targetSaveName.value+'” '+formatResultMessage(result);
    importSuccess.value = true;
    importError.value = null;

  } catch (err) {
    importError.value = err instanceof Error ? err.message : '导入失败';
    importSuccess.value = false;
  } finally {
    isImporting.value = false;
    importStatus.value = '准备中...';
    pendingFileData.value = null;
  }
}

function formatResultMessage(result: ImportResult): string {
  const parts: string[] = [];

  const discNew = result.discs.new.length;
  const discUpgraded = result.discs.upgraded.length;
  const discUnchanged = result.discs.unchanged.length;
  const discRemoved = result.discs.remove.length;

  if (discNew > 0 || discUpgraded > 0 || discUnchanged > 0 || discRemoved > 0) {
    const discParts: string[] = [];
    if (discNew > 0) discParts.push(`+${discNew}新`);
    if (discUpgraded > 0) discParts.push(`↑${discUpgraded}升级`);
    if (discUnchanged > 0) discParts.push(`=${discUnchanged}重复`);
    if (discRemoved > 0) discParts.push(`-${discRemoved}删除`);
    parts.push(`驱动盘: ${discParts.join(' ')}`);
  }

  const wengineNew = result.wengines.new.length;
  const wengineUpgraded = result.wengines.upgraded.length;
  if (wengineNew > 0 || wengineUpgraded > 0) {
    const wengineParts: string[] = [];
    if (wengineNew > 0) wengineParts.push(`+${wengineNew}新`);
    if (wengineUpgraded > 0) wengineParts.push(`↑${wengineUpgraded}升级`);
    parts.push(`音擎: ${wengineParts.join(' ')}`);
  }

  const charNew = result.characters.new.length;
  const charUpgraded = result.characters.upgraded.length;
  if (charNew > 0 || charUpgraded > 0) {
    const charParts: string[] = [];
    if (charNew > 0) charParts.push(`+${charNew}新`);
    if (charUpgraded > 0) charParts.push(`↑${charUpgraded}升级`);
    parts.push(`角色: ${charParts.join(' ')}`);
  }

  return parts.length > 0 ? `导入成功！${parts.join('，')}` : '导入成功！';
}

function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      resolve(e.target?.result as string);
    };
    reader.onerror = () => {
      reject(new Error('文件读取失败'));
    };
    reader.readAsText(file);
  });
}

function downloadJson(content: string, filename: string) {
  const blob = new Blob([content], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
</script>

<style scoped>
.local-saves td:first-child {overflow-wrap:anywhere;max-width:13rem}
@media(max-width:760px) {
  .local-saves thead {display:none}
  .local-saves tr {display:grid;grid-template-columns:repeat(3,1fr);padding-block:8px}
  .local-saves td {padding:7px 4px}
  .local-saves td:first-child,.local-saves td:last-child {grid-column:1/-1;max-width:none}
  .local-saves td:nth-child(2)::before {content:'角色 '}
  .local-saves td:nth-child(3)::before {content:'音擎 '}
  .local-saves td:nth-child(4)::before {content:'驱动盘 '}
}
</style>
