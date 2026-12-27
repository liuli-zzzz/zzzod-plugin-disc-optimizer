<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { useSaveStore } from '../../stores/save.store'

const props = defineProps<{ welcome?: boolean; toolbar?: boolean; disabled?: boolean }>()
const store = useSaveStore()
const token = document.querySelector<HTMLMetaElement>('meta[name=disc-scan-dialog]')?.content
const seenKey = 'disc.scan.welcome.v1'
const visible = ref(!props.welcome)
const pending = ref(false)
const message = ref('')
let timeout: ReturnType<typeof setTimeout> | undefined
onUnmounted(() => clearTimeout(timeout))

onMounted(() => {
  if (!props.welcome || localStorage.getItem(seenKey)) return
  // 其他存档也算在内，切到空档无需重扫。
  if ([...store.rawSaves.values()].some(x => x.discs?.length || x.characters?.length || x.wengines?.length ||
    x.teams?.length || x.battles?.length || x.unresolved?.length)) return
  visible.value = true
  localStorage.setItem(seenKey, '1')
})

async function showDialog() {
  if (pending.value) return
  clearTimeout(timeout)
  if (!token) {
    message.value = '桌面选盘正在独立运行。请在启动窗口按回车停止服务，再到一条龙「驱动盘优化器」齿轮点「扫描一次」。'
    return
  }
  pending.value = true
  try {
    const res = await fetch('/scan-dialog', {
      method: 'POST', mode: 'same-origin', credentials: 'omit', redirect: 'error',
      headers: { 'X-Disc-Dialog': token },
    })
    if (!res.ok) throw Error()
    message.value = '请在一条龙窗口选择范围并确认。按 F10 可停止，完成后会打开同步结果。'
  } catch {
    message.value = '连接已失效。请在一条龙的「驱动盘优化器」齿轮中点「扫描一次」。'
  } finally {
    pending.value = false
    if (props.toolbar) timeout = setTimeout(() => { message.value = '' }, 7000)
  }
}
</script>

<template>
  <template v-if="toolbar">
    <button type="button" class="scan-open" :disabled="pending" @click="showDialog"
      title="扫描驱动盘、音擎或代理人影画">
      <svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
        <path d="M2 7V3a1 1 0 0 1 1-1h4m6 0h4a1 1 0 0 1 1 1v4M2 13v4a1 1 0 0 0 1 1h4m6 0h4a1 1 0 0 0 1-1v-4M3 10h14"/>
      </svg>
      扫描
    </button>
    <div v-if="message" class="scan-note" role="status">
      <span>{{ message }}</span>
      <button type="button" aria-label="关闭扫描提示" @click="message = ''">×</button>
    </div>
  </template>
  <section v-else-if="visible" :class="welcome ? 'scan-welcome' : 'scan-inline'" :data-testid="welcome?'scan-welcome':'scan-entry'">
    <div class="scan-copy">
      <strong v-if="welcome">第一次使用，先扫描一次仓库？</strong>
      <p v-if="message" role="status">{{ message }}</p>
      <p v-else-if="token">可读取驱动盘、音擎和代理人影画。仅在一条龙确认后扫描，下次打开仍默认关闭。</p>
      <p v-else>请先关闭桌面选盘服务，再到一条龙「驱动盘优化器」的齿轮点「扫描一次」。也可直接导入已有文件。</p>
    </div>
    <div class="scan-actions">
      <button v-if="token" type="button" class="btn btn-sm" :disabled="pending || disabled" @click="showDialog">打开扫描设置</button>
      <button v-if="welcome" type="button" class="btn btn-sm btn-ghost" @click="visible = false">暂时跳过</button>
    </div>
  </section>
</template>

<style scoped>
.scan-note {position:absolute;z-index:20;top:calc(100% + 8px);right:0;display:flex;align-items:center;gap:8px;
  width:min(330px,calc(100vw - 28px));background:#1c372e;color:#ecf8f1;border-radius:12px;padding:12px 8px 12px 16px;
  font-size:14px;line-height:1.6;box-shadow:0 5px 20px #11292224}
.scan-welcome,.scan-inline {display:flex;align-items:center;flex-wrap:wrap;gap:12px;font-size:14px}
.scan-welcome {background:#1c372e;color:#ecf8f1;padding:16px clamp(18px,4vw,56px);justify-content:center;column-gap:32px}
.scan-copy strong {font-size:16px;color:#d4ff90}
.scan-copy p {margin:3px 0;line-height:1.55}
.scan-actions {display:flex;align-items:center;gap:8px}
.scan-welcome .btn:first-child:not(.btn-ghost) {background:#c2f879;border-color:#c2f879;color:#14271d}
</style>
