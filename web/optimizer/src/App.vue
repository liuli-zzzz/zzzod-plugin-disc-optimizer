<template>
  <div class="flex flex-col h-screen overflow-hidden">
    <header class="app-head">
      <div class="head-row">
        <button class="app-brand" @click="currentView='workbench'">
          <img src="/disc.svg" alt="" width="32" height="32"/><span>驱动盘优化器</span>
        </button>
        <nav aria-label="主导航">
          <ul>
            <NavigationButton v-for="v in views" :key="v.key" :label="v.label" :icon="v.icon"
              :is-active="currentView===v.key" @click="currentView=v.key"/>
          </ul>
        </nav>
        <div class="head-actions">
          <ScanEntry v-if="isInstance && isAppInitialized" toolbar />
          <MarkEntry v-if="isAppInitialized" @review="openMarkReview" />
          <button class="head-save" type="button" @click="currentView='saves'" title="本机存档">
            <i aria-hidden="true" class="ri-hard-drive-3-line"></i>
            <span>{{space ? space+' · ' : ''}}{{saveStore.currentSaveName || '本地存档'}}</span>
          </button>
          <button type="button" @click="showAnnouncement=true" aria-label="说明和署名" title="说明和署名"><i aria-hidden="true" class="ri-information-line"></i></button>
          <button type="button" @click="toggleTheme" aria-label="切换主题" title="切换明暗主题">
            <i aria-hidden="true" :class="isDark?'ri-sun-line':'ri-moon-line'"></i>
          </button>
        </div>
      </div>
    </header>

     <dialog class="modal" :class="{ 'modal-open': showAnnouncement }">
      <div class="modal-box">
        <h3 class="font-bold text-lg">绝区零驱动盘优化器 · 社区版 {{ releaseVersion }}</h3>
        <div class="mt-3 text-sm text-base-content/80 leading-relaxed">
          <p>3.4 正式服数据。模型仅供选盘比较，导入、计算和保存均在本机进行。清理网站数据前请导出备份。</p>
          <p class="mt-3">基于 <a class="link" target="_blank" rel="noreferrer" href="https://github.com/kawayiYokami/zzz_optimizer">kawayiYokami / zzz_optimizer</a>，遵循 AGPL-3.0。技术数据参考 Nanoka 3.4。游戏相关名称及图像归原权利人所有。</p>
          <p class="mt-3">扫描器原作 kawayiYokami，由 <a class="link" target="_blank" rel="noreferrer" href="https://github.com/idk500/zzzod-plugin-inventory-scan">idk500 拆分维护</a>，沿用 GPL-3.0。感谢绝区零一条龙提供自动化和 OCR 支持。</p>
          <p class="mt-3"><a class="link" target="_blank" rel="noreferrer" :href="projectUrl + '/tree/v' + releaseVersion">本版源码与署名</a> · 非官方社区工具，游戏素材归各自权利人所有。</p>
          <p class="mt-3" v-if="space">当前空间为{{space}}。各实例的浏览器存档互相隔离。</p>
        </div>
        <div class="modal-action">
          <button class="btn" @click="showAnnouncement = false">关闭</button>
        </div>
      </div>
      <form method="dialog" class="modal-backdrop" @submit.prevent="showAnnouncement = false">
        <button aria-label="close">close</button>
      </form>
    </dialog>

     <!-- Content with KeepAlive -->
    <div ref="content" class="flex-1 overflow-y-auto" id="app-content">
      <div v-if="syncMessage&&currentView==='workbench'" class="flex flex-wrap items-center justify-center gap-3 bg-success/10 p-2 text-sm"
        role="status" data-testid="scan-synced">
        <span>{{syncMessage}}</span>
        <button class="link" @click="currentView='saves'">查看存档</button>
        <button aria-label="关闭同步提示" @click="syncMessage=''">×</button>
      </div>
      <ScanEntry v-if="isAppInitialized && !fromScanner && isInstance && currentView==='workbench'" welcome />
      <!-- 显示加载状态 -->
      <div v-if="!isAppInitialized" class="flex items-center justify-center h-full">
        <div class="text-center">
          <span v-if="!startupFailed" class="loading loading-spinner loading-lg"></span>
          <p class="mt-4 text-base-content/70">{{ loadingStatus }}</p>
          <button v-if="startupFailed" class="btn mt-3" @click="retryStartup">重新加载</button>
        </div>
      </div>
      <!-- 初始化完成后显示视图 -->
      <KeepAlive v-else include="CharacterView">
        <component :is="activeComponent" :key="currentView==='saves'?'saves':currentView+'-'+(saveStore.currentSaveName??'')"
          v-bind="currentView==='drive-disks' ? {lockRequest} : {}"
          @open-saves="currentView='saves'" @open-characters="currentView='characters'" @open-workbench="currentView='workbench'" @synced="showSynced" />
      </KeepAlive>
    </div>
  </div>
</template>

<script setup lang="ts">
import { version as releaseVersion, homepage as projectUrl } from '../../../disc_optimizer/plugin.json';
import { ref, computed, onMounted, watch, defineAsyncComponent } from 'vue';
import DriveWorkbench from './views/DriveWorkbench.vue';
import ScanEntry from './components/business/ScanEntry.vue';
import MarkEntry from './components/business/MarkEntry.vue';
const ComponentGallery = defineAsyncComponent(()=>import('./views/ComponentGallery.vue'));
const CharacterView = defineAsyncComponent(()=>import('./views/CharacterView.vue'));
const TeamView = defineAsyncComponent(()=>import('./views/TeamView.vue'));
const DriveDiskView = defineAsyncComponent(()=>import('./views/DriveDiskView.vue'));
const WEngineView = defineAsyncComponent(()=>import('./views/WEngineView.vue'));
const SaveManagementView = defineAsyncComponent(()=>import('./views/SaveManagementView.vue'));
import NavigationButton from './components/common/NavigationButton.vue';
import { useGameDataStore } from './stores/game-data.store';
import { useSaveStore } from './stores/save.store';
import { dbService } from './services/db.service';
import { beginScannerPreview } from './services/scanner-preview';
import { dataLoaderService } from './services/data-loader.service';

declare const __DEV__: boolean;
const isDev = __DEV__;
const space=document.querySelector<HTMLMetaElement>('meta[name=disc-space]')?.content??''

const isInstance = /^实例 \d+$/.test(space)
const fromScanner = beginScannerPreview(space)
const gameDataStore = useGameDataStore();
const saveStore = useSaveStore();

const VIEW_STORAGE_KEY = 'zzz_optimizer.currentView';
const currentView = ref('workbench');
const lockRequest = ref(0)
function openMarkReview() {
  currentView.value = 'drive-disks'
  lockRequest.value++
}
const syncMessage=ref('')
function showSynced(message:string){
  syncMessage.value=message
  currentView.value='workbench'
}
const content=ref<HTMLElement>()
const views=[
  {key:'workbench',label:'选盘',icon:'ri-focus-3-line'},
  {key:'characters',label:'角色',icon:'ri-user-3-line'},
  {key:'teams',label:'队伍',icon:'ri-team-line'},
  {key:'wengines',label:'音擎',icon:'ri-sword-line'},
  {key:'drive-disks',label:'驱动盘',icon:'ri-disc-line'},
  {key:'saves',label:'存档',icon:'ri-folder-3-line'},
  ...(isDev?[{key:'gallery',label:'画廊',icon:'ri-gallery-line'}]:[]),
]
const isDark = ref(false);
const showAnnouncement = ref(false);
const isAppInitialized = ref(false); // 应用初始化状态
const startupFailed=ref(false)
function retryStartup(){window.location.reload()}
const loadingStatus = ref('正在加载游戏数据...'); // 加载状态提示

const activeComponent = computed(() => {
  if (currentView.value === 'workbench') return DriveWorkbench;
  if (__DEV__ && currentView.value === 'gallery') return ComponentGallery;
  if (currentView.value === 'characters') return CharacterView;
  if (currentView.value === 'teams') return TeamView;
  if (currentView.value === 'wengines') return WEngineView;
  if (currentView.value === 'drive-disks') return DriveDiskView;
  if (currentView.value === 'saves') return SaveManagementView;
  return DriveWorkbench;
});

// 主题切换
function toggleTheme() {
  isDark.value = !isDark.value;
  updateTheme();
}

function updateTheme() {
  const html = document.documentElement;
  if (isDark.value) {
    html.setAttribute('data-theme', 'halloween');
    localStorage.setItem('theme', 'halloween');
  } else {
    html.setAttribute('data-theme', 'fantasy');
    localStorage.setItem('theme', 'fantasy');
  }
}

// 初始化主题
onMounted(async () => {
  const savedView = localStorage.getItem(VIEW_STORAGE_KEY);
  if (fromScanner) currentView.value = 'saves'
  else if (savedView && views.some(v=>v.key===savedView)) currentView.value = savedView;
  else if (savedView === 'optimizer') localStorage.setItem(VIEW_STORAGE_KEY, 'workbench');

  const savedTheme = localStorage.getItem('theme');
  if (savedTheme) {
    isDark.value = savedTheme === 'halloween';
  } else {
    // 检测系统主题偏好
    isDark.value = window.matchMedia('(prefers-color-scheme: dark)').matches;
  }
  updateTheme();

  // 全局初始化：数据库 → 版本检查 → 游戏数据 → 存档
  try {
    // 1. 初始化数据库服务
    loadingStatus.value = '正在初始化数据库...';
    await dbService.initialize();

    // 2. 检查游戏数据版本（可能触发缓存刷新）
    loadingStatus.value = '正在检查游戏数据版本...';
    await dataLoaderService.checkGameDataVersion();

    // 3. 加载游戏数据（优先从缓存）
    loadingStatus.value = '正在加载游戏数据...';
    await gameDataStore.initialize();

    // 4. 加载存档（包含自动迁移）
    loadingStatus.value = '正在加载存档...';
    await saveStore.loadFromStorage();

    isAppInitialized.value = true;
  } catch (err) {
    console.error('[App] 全局初始化失败:', err);
    startupFailed.value=true
    loadingStatus.value = '本地初始化失败，请检查启动窗口和浏览器存储权限，保留站点数据后重试。'
  }
});

watch(currentView, (v) => {
  if(v!=='drive-disks')lockRequest.value=0
  if(v!=='workbench')syncMessage.value=''
  localStorage.setItem(VIEW_STORAGE_KEY, v);
  if(content.value)content.value.scrollTop=0;
});
</script>
<style>
.app-head {flex:none;background:var(--color-base-100);border-bottom:1px solid color-mix(in oklab,currentColor 12%,transparent)}
.head-row {max-width:1512px;margin:auto;display:flex;gap:26px;align-items:center;padding:12px 32px;justify-content:space-between}
.app-head button {cursor:pointer;display:flex;align-items:center;gap:6px;white-space:nowrap;background:none;color:inherit}
.app-head .app-brand {font-weight:850;gap:10px;font-size:19px;letter-spacing:-.7px}
.app-head nav ul,.head-actions {display:flex;align-items:center;gap:4px}
.app-head nav button,.head-actions button {border-radius:9px;padding:9px 12px;font-size:14px;line-height:20px;font-weight:600}
.app-head .head-actions button {padding:8px;font-size:18px}
.head-actions {position:relative}
.app-head .head-actions .scan-open {padding:8px 14px;background:#c2f879;color:#14271d;font-size:14px;font-weight:750;line-height:20px}
.app-head .head-actions .scan-open:hover {background:#afe369}
.app-head .head-save span {font-size:13px;max-width:125px;overflow:hidden;text-overflow:ellipsis}
.app-head button:hover {background:color-mix(in oklab,currentColor 7%,transparent)}
.app-head [aria-current=page] {background:#1c3029!important;color:#d0ff81!important}
.app-head button:focus-visible {outline:2px solid #569223}
@media(max-width:1360px) {
 .head-row {padding:10px 18px;gap:10px}
 .app-head nav button {padding:8px 10px}
 .app-head nav i {display:none}
}
@media(max-width:1140px) {
 .head-row {flex-wrap:wrap;gap:6px;padding:8px 14px}
 .app-head nav {order:3;overflow-x:auto;flex-basis:100%;scrollbar-width:thin}
 .app-head nav ul {gap:2px;justify-content:space-between}
 .app-head nav button {padding:6px clamp(3px,1.4vw,10px);font-size:clamp(12px,3.3vw,14px)}
 .app-head .app-brand {font-size:16px;gap:7px}
 .app-brand img {width:27px}
 .head-actions {gap:1px}
 .app-head .head-save span {max-width:82px}
}
@media(max-width:650px) {
 .app-head .head-save span {display:none}
 .app-head .head-actions .scan-open {padding:6px 10px}
 .app-head .head-actions button {padding:6px}
}
@media(max-width:545px) {
 .app-head .app-brand span {position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden}
 .head-row {padding-inline:9px}
}
@media(max-width:370px) {
 .app-head .head-actions .scan-open {padding:6px 7px}
 .app-head .head-actions .scan-open svg {display:none}
 .app-head .head-actions button {padding:4px}
}
</style>
