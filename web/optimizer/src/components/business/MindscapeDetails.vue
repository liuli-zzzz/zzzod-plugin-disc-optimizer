<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { dataLoaderService } from '../../services/data-loader.service'
import { iconService } from '../../services/icon.service'
import { readMindscapes, type Mindscape } from '../../model/mindscape'

const props = defineProps<{
  id: string
  name: string
  level?: number
  unowned?: boolean
  compact?: boolean
}>()
const dialog = ref<HTMLDialogElement>()
const body = ref<HTMLElement>()
const entries = shallowRef<Mindscape[]>([])
const selected = ref(1)
const entry = computed(() => entries.value[selected.value - 1])
const failed = ref(false)
const current = computed(() => props.unowned ? '未拥有'
  : props.level === undefined ? '影画等级未知' : '当前 ' + props.level + ' 影')

async function open(level = props.level || 1) {
  const id = props.id
  entries.value = []
  failed.value = false
  selected.value = level
  dialog.value?.showModal()
  try {
    const detail = await dataLoaderService.getCharacterDetail(id)
    if (props.id === id) entries.value = readMindscapes(detail, id)
  } catch {
    if (props.id === id) failed.value = true
  }
}
watch(() => props.id, () => dialog.value?.close())
watch(selected, () => body.value?.scrollTo(0, 0))
defineExpose({ open })
</script>

<template>
  <button type="button" class="mind-trigger" aria-haspopup="dialog" aria-label="影画详情"
    title="查看 1 至 6 影的效果和故事" @click="open()">
    {{ compact ? '影画 ' + (level ?? '未知') : '影画详情' }}<svg aria-hidden="true" width="13" height="13" viewBox="0 0 16 16" fill="none">
      <path d="m6 3 5 5-5 5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>
  </button>
  <Teleport to="body">
    <dialog ref="dialog" class="mind-dialog" :aria-label="name + '的影画详情'"
      @click.self="dialog?.close()" @close="entries = []">
      <div class="mind-layout">
        <header>
          <img :src="iconService.getCharacterAvatarById(id)" alt="" width="48" height="48"/>
          <div>
            <h2>{{ name }} · 影画</h2>
            <p>{{ current }}</p>
          </div>
          <button type="button" aria-label="关闭影画详情" autofocus @click="dialog?.close()">×</button>
        </header>
        <div class="levels" role="group" aria-label="查看各阶影画">
          <button v-for="n in 6" :key="n" :aria-pressed="selected === n" type="button"
            :class="{unlocked: n <= (level ?? 0)}" @click="selected = n">{{ n }} 影</button>
        </div>
        <div ref="body" class="mind-body" aria-live="polite">
          <template v-if="entry">
            <div class="mind-title">
              <h3>{{ entry.name }}</h3>
              <span v-if="level !== undefined" :class="{owned: selected <= level}">
                {{ selected <= level ? '已解锁' : '未解锁' }}
              </span>
            </div>
            <p class="effect" data-testid="mindscape-effect">{{ entry.effect }}</p>
            <section>
              <h4>影画故事</h4>
              <p data-testid="mindscape-story">{{ entry.story }}</p>
            </section>
          </template>
          <p v-else-if="failed" role="alert">无法读取该角色的影画资料，请刷新页面或检查本地安装包。</p>
          <p v-else>正在读取影画…</p>
        </div>
      </div>
    </dialog>
  </Teleport>
</template>

<style scoped>
.mind-trigger {
  display:inline-block;white-space:nowrap;
  background:#deefda;color:#1a533a;border-radius:7px;font-weight:700;font-size:13px;
  padding:4px 7px 4px 9px;cursor:pointer;vertical-align:baseline;
}
.mind-trigger svg {display:inline;vertical-align:-2px;margin-left:3px}
.mind-trigger:hover {box-shadow:inset 0 0 0 1px currentColor}
.mind-dialog {
  width:min(580px,94vw);max-width:none;max-height:none;margin:auto;padding:0;border:0;
  background:var(--color-base-100);color:var(--color-base-content);border-radius:21px;
  box-shadow:0 26px 84px #0005;overflow:hidden;
  --line:color-mix(in srgb,currentColor 13%,transparent);
  --muted:color-mix(in srgb,var(--color-base-content) 74%,transparent);
}
.mind-dialog::backdrop {background:rgb(9 19 24 / .56)}
.mind-layout {display:flex;flex-direction:column;max-height:88dvh;padding:22px 24px 0}
header,.mind-title {display:flex;align-items:center;gap:12px}
header img {border-radius:50%;background:var(--color-base-200)}
header h2,.mind-title h3 {font-size:20px;line-height:1.4;font-weight:800}
header p {font-size:13px;color:var(--muted)}
button {cursor:pointer}
header button {margin-left:auto;font-size:24px;line-height:36px;width:36px;border-radius:50%;background:var(--color-base-200)}
button:focus-visible {outline:2px solid #489663;outline-offset:2px}
.levels {display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:6px;margin:20px 0 0}
.levels button {position:relative;background:var(--color-base-200);border-radius:10px;font-size:15px;font-weight:700;line-height:40px}
.levels button:hover,header button:hover {box-shadow:inset 0 0 0 1px currentColor}
.levels button[aria-pressed=true] {background:#1b392e;color:#d2ff83}
.unlocked::after {content:"";position:absolute;bottom:4px;left:36%;width:28%;height:3px;border-radius:2px;background:#51926b}
.unlocked[aria-pressed=true]::after {background:currentColor}
.mind-body {overflow-y:auto;overscroll-behavior:contain;padding:20px 24px 24px;margin:0 -24px}
.mind-title span {font-size:12px;background:var(--color-base-200);border-radius:5px;padding:3px 7px;white-space:nowrap}
.mind-title .owned {background:#deefda;color:#1a533a}
.mind-body p {white-space:pre-line;overflow-wrap:anywhere;line-height:1.8;margin-top:8px}
.effect {font-size:15px}
section {border-top:1px solid var(--line);margin-top:18px;padding-top:15px;font-size:14px}
section h4 {font-weight:700}
section p {color:var(--muted)}
[data-theme=halloween] .mind-trigger,[data-theme=halloween] .mind-title .owned {background:#244432;color:#cefa97}
[data-theme=halloween] .levels button[aria-pressed=true] {background:#c6f87b;color:#14251f}
@media(max-width:500px) {
  .mind-layout {padding:16px 16px 0;max-height:91dvh}
  .mind-body {padding:16px;margin:0 -16px}
  .levels {gap:4px;margin-top:15px}
  .levels button {font-size:14px}
  header h2,.mind-title h3 {font-size:18px}
}
</style>
