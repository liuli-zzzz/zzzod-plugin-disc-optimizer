<script setup lang="ts">
import { onUnmounted, ref } from 'vue'

defineEmits<{ review: [] }>()
const token = document.querySelector<HTMLMetaElement>('meta[name=disc-scan-dialog]')?.content
const pending = ref(false)
const notice = ref('')
let timer: ReturnType<typeof setTimeout> | undefined
onUnmounted(() => clearTimeout(timer))

// This request has no payload and can only show the native sampling dialog.
async function calibrate() {
  if (!token || pending.value) return
  clearTimeout(timer)
  pending.value = true
  notice.value = ''
  try {
    const response = await fetch('/mark-calibration', {
      method:'POST', mode:'same-origin', credentials:'omit', redirect:'error',
      headers:{'X-Disc-Dialog':token},
    })
    if (response.status === 409) {
      notice.value = '请先检查一条龙当前实例，关闭已打开的校准或标记窗口。'
    } else if (response.ok) {
      notice.value = '请在一条龙校准窗口取样。同一张闲盘需要普通、锁定和弃置三种状态。'
    } else {
      throw Error()
    }
  } catch {
    notice.value = '未连接到校准窗口。请从新版一条龙插件点 ▶ 重新打开优化器。'
  } finally {
    pending.value = false
    timer = setTimeout(() => { notice.value = '' }, 8500)
  }
}
</script>

<template>
  <div class="mark-tools" role="group" aria-label="整理驱动盘">
    <button type="button" class="mark-open" data-testid="mark-open"
      title="直接查看建议锁定，亦可切换到建议弃置" @click="notice=''; $emit('review')">
      <i class="ri-lock-2-line" aria-hidden="true"></i>锁定 / 弃置
    </button>
    <button v-if="token" type="button" class="mark-calibrate" data-testid="mark-calibrate"
      title="校准游戏内锁定与弃置按钮，无需先选盘" :disabled="pending" @click="calibrate">
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
        <path d="M2 6h3m5 0h8M2 14h8m5 0h3"/><circle cx="7.5" cy="6" r="2.5"/><circle cx="12.5" cy="14" r="2.5"/>
      </svg>
      校准
    </button>
  </div>
  <div v-if="notice" class="mark-note" role="status">
    <span>{{ notice }}</span>
    <button type="button" aria-label="关闭校准提示" @click="notice=''">×</button>
  </div>
</template>

<style scoped>
.mark-tools {display:flex;align-items:stretch;border-radius:9px;background:#e7f4ea;color:#144f38}
.app-head .head-actions .mark-tools button {font-size:14px;font-weight:750;line-height:20px;padding:8px 11px}
.mark-tools button:hover {background:#d0ebd6}
.mark-tools button:focus-visible {outline-offset:-2px}
.mark-tools .mark-calibrate {position:relative}
.mark-calibrate::before {content:'';position:absolute;left:0;top:23%;height:54%;border-left:1px solid #47846255}
.mark-calibrate:disabled {opacity:.6}
[data-theme="halloween"] .mark-tools {background:#203f32;color:#c3f5d2}
[data-theme="halloween"] .mark-tools button:hover {background:#29503f}
.mark-note {position:absolute;z-index:21;top:calc(100% + 8px);right:0;display:flex;align-items:center;gap:10px;
  width:min(330px,calc(100vw - 28px));background:#1c372e;color:#ecf8f1;border-radius:12px;padding:12px 8px 12px 16px;
  font-size:14px;line-height:1.6;box-shadow:0 5px 20px #11292224}
@media(max-width:650px){
  .app-head .head-actions .mark-tools button {font-size:13px;gap:4px;padding:6px 8px}
  .mark-calibrate svg {display:none}
}
@media(max-width:370px){
  .app-head .head-actions .mark-tools button {padding:6px}
  .mark-open i {display:none}
}
</style>
