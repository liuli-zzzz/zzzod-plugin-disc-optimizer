<script setup lang="ts">
import {computed,ref,watch} from 'vue'
import type {DriveDisk} from '../../model/drive-disk'
import type {Review,ReviewKind} from '../../workbench/disc-review'
import type {MarkChange} from '../../services/disc-marks'
import {discId,label,subLines} from '../../workbench/inventory'

const props=defineProps<{
  rows:readonly DriveDisk[]
  all:readonly DriveDisk[]
  guards:ReadonlyMap<string,string>
  reviews:Map<string,Review>
  waiting:string
  busy:boolean
  error:string
}>()
const emit=defineEmits<{apply:[changes:MarkChange[]]}>()
const kind=defineModel<ReviewKind>('kind',{required:true})
const wide=defineModel<boolean>('wide',{required:true})
const names={trash:'建议弃置',lock:'建议锁定',keep:'暂留',locked:'已锁定',trashed:'已弃置'}
const actions={trash:'弃置',lock:'锁定',keep:'',locked:'解锁',trashed:'取消弃置'}
const action=computed(()=>actions[kind.value])
const counts=computed(()=>{
  const totals={trash:0,lock:0,keep:0,locked:0,trashed:0}
  for(const d of props.rows)totals[props.reviews.get(d.id)!.kind]++
  return totals
})
const dialog=ref<HTMLDialogElement>()
const rows=computed(()=>props.rows.filter(d=>props.reviews.get(d.id)?.kind===kind.value))
const selected=ref(new Set<string>())
const open=ref(false)
watch([kind,rows,()=>props.waiting],()=>{if(open.value)dialog.value?.close()},{flush:'sync'})
function selectAll(){
  selected.value=new Set(rows.value.map(d=>d.id))
}
const token=document.querySelector<HTMLMetaElement>('meta[name=disc-scan-dialog]')?.content
const pending=ref(false)
const notice=ref('')
const desired=computed(()=>kind.value==='locked'||kind.value==='lock'?'lock':kind.value==='keep'?null:'trash')
function identity(d:DriveDisk){
  return [d.game_id,d.position,d.level,d.propertyTypeToKey(d.main_stat),
    [...d.sub_stats].map(([k,v])=>[d.propertyTypeToKey(k),v.value]).sort()]
}
const identityCounts=computed(()=>{
  const counts=new Map<string,number>()
  for(const d of props.all){
    const key=JSON.stringify(identity(d))
    counts.set(key,(counts.get(key)??0)+1)
  }
  return counts
})
const exclusions=computed(()=>{
  const excluded=new Map<string,string>()
  if(!open.value || !token || !desired.value)return excluded
  for(const d of rows.value){
    const guard=props.guards.get(d.id)
    let reason=''
    if(d.levelCap!==15)reason='仅支持 S 级盘'
    else if(d.equipped_agent || d.ownerUncertain)reason='穿戴或归属不明'
    else if(guard && !(desired.value==='lock' && d.locked && guard==='已锁定'))reason=guard
    else if(desired.value==='trash' && (d.locked||d.level!==0||d.position>3))reason='仅限未强化的 1–3 号闲盘'
    else if(identityCounts.value.get(JSON.stringify(identity(d)))!==1)reason='仓库有同属性重复盘'
    if(reason)excluded.set(d.id,reason)
  }
  return excluded
})
const gameRows=computed(()=>rows.value.filter(d=>selected.value.has(d.id)&&!exclusions.value.has(d.id)))
function only(id:string){
  selected.value=new Set([id])
}
watch(selected,()=>{notice.value=''}, {deep:true})
async function offer(){
  if(!token||pending.value||props.waiting||!gameRows.value.length)return
  pending.value=true
  notice.value=''
  try{
    const body=JSON.stringify({action:desired.value,items:gameRows.value.map(d=>({id:d.id,disc:identity(d)}))})
    const reply=await fetch('/mark-dialog',{method:'POST',mode:'same-origin',credentials:'omit',redirect:'error',
      headers:{'X-Disc-Dialog':token,'Content-Type':'application/json'},body})
    if(!reply.ok)throw Error(reply.status===409?'一条龙已有待处理清单，请先关闭旧窗口。':'提交失败，请重开插件并核对盘的词条。')
    notice.value='已送到一条龙，请在原生窗口核对。以游戏回读为准。'
  }catch(e){notice.value=e instanceof Error?e.message:String(e)}
  finally{pending.value=false}
}
function preview(){
  notice.value=''
  selectAll()
  open.value=true
  dialog.value?.showModal()
}
function checklist(){
  const lines=['驱动盘 · '+action.value+'复核清单','仅供游戏内人工核对。盘号是本地编号，重扫可能变化，重名同词条请跳过。','']
  for(const d of rows.value){
    if(!selected.value.has(d.id))continue
    lines.push([discId(d.id),d.set_name,d.position+' 号位','+'+d.level,label(d.main_stat),
      subLines(d).map(s=>s.text).join(' / '),props.reviews.get(d.id)?.reason].join(' · '))
  }
  const url=URL.createObjectURL(new Blob(['\ufeff'+lines.join('\r\n')],{type:'text/plain;charset=utf-8'}))
  const link=document.createElement('a')
  link.href=url
  link.download='驱动盘-'+action.value+'-'+selected.value.size+'张.txt'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(url),1000)
}
function apply(){
  const mark=kind.value==='lock'||kind.value==='trash'?kind.value:'clear'
  emit('apply',rows.value.filter(d=>selected.value.has(d.id)).map(d=>({id:d.id,mark})))
}
</script>

<template>
  <section class="review-panel" aria-label="整理建议">
    <div class="review-bar">
      <button v-for="(name,key) in names" :key="key" :data-kind="key"
        type="button" :aria-pressed="key===kind" @click="kind=key">{{name}} · {{counts[key]}}</button>
      <button v-if="action" class="review-primary" type="button" data-testid="review-preview"
        :disabled="!!waiting||busy||!rows.length" @click="preview">复核{{names[kind]}} {{rows.length}} 张</button>
    </div>
    <div class="review-info">
      <label><input type="checkbox" v-model="wide"> 扩大弃置范围</label>
      <span>{{waiting || (token?'首次用游戏标记可先点顶部「校准」，复核后发送至一条龙。':'独立版只改本地标记。')+'锁定仍参与选盘，弃置会排除。'}}</span>
      <details>
        <summary>整理依据</summary>
        <p>按全仓判断，再按所选套装和号位显示。保护已穿戴、固定、归属不明、当前角色方案及强化候选。其他角色的未固定方案未逐一试算。</p>
        <p>锁定优先考虑 S 级双暴、精通配攻击% 和符合套装路线的多有效词条。强化后还要复查有效强化次数。暂留包括已强化盘和 4–6 号位中未入选的盘。</p>
        <p>建议弃置只看未强化的 S 级 1–3 号盘，要求同套同位另有至少两张备用。默认不含暴击率、暴伤、攻击%或精通。扩大后可含单攻击%或单精通，仍保留适配路线的关键属性。</p>
        <p>参考 B 站《全驱动盘留弃指南》BV17HfyYCE32 和一丁尼 2.5 套装篇 BV1MDrSBoE34 评论汇总。阈值由本项目设定，建议仅供复核。</p>
      </details>
    </div>
    <dialog ref="dialog" class="review-dialog" aria-labelledby="review-title" @close="open=false">
      <template v-if="open">
        <h3 id="review-title">复核{{names[kind]}} · {{selected.size}} / {{rows.length}} 张</h3>
        <p>本地标记只改优化器，游戏执行结果请看一条龙。{{token?'游戏标记需在一条龙另行确认，不会自动解锁或分解。':'如需游戏内标记，请从一条龙插件打开。'}}</p>
        <div class="review-list">
          <div class="review-row" v-for="d in rows" :key="d.id">
          <label>
            <input v-model="selected" type="checkbox" :value="d.id" :disabled="busy||pending">
            <span><b>{{discId(d.id)}} · {{d.set_name}} [{{d.position}}] · {{label(d.main_stat)}} +{{d.level}}</b>
              <small>{{subLines(d).map(s=>s.text).join(' / ')}}</small>
              <small class="reason">{{reviews.get(d.id)?.reason}}</small>
              <small v-if="exclusions.has(d.id)" class="skip">游戏跳过 · {{exclusions.get(d.id)}}</small>
            </span>
          </label>
          <button v-if="rows.length>1" class="only" type="button" @click="only(d.id)" :disabled="busy||pending">只选这张</button>
          </div>
        </div>
        <div v-if="token && desired" class="game-offer">
          <button type="button" data-testid="game-review" :disabled="pending||busy||!!waiting||!gameRows.length"
            @click="offer">发送至一条龙 · 游戏内{{desired==='lock'?'锁定':'弃置'}} {{gameRows.length}} 张</button>
          <span v-if="selected.size>gameRows.length">已跳过 {{selected.size-gameRows.length}} 张重复、受保护或不符合条件的盘</span>
          <span v-if="notice" role="status">{{notice}}</span>
        </div>
        <p v-if="error" role="alert">{{error}}</p>
        <div class="review-bar">
          <button type="button" @click="selectAll" :disabled="busy||pending">全选</button>
          <button type="button" @click="selected.clear()" :disabled="busy||pending">全不选</button>
          <button type="button" @click="checklist" :disabled="busy||!selected.size">导出清单</button>
          <button type="button" @click="dialog?.close()" :disabled="busy">取消</button>
          <button type="button" class="review-primary" :disabled="pending||busy||!selected.size" @click="apply"
            data-testid="review-apply">本地{{action}} {{selected.size}} 张</button>
        </div>
      </template>
    </dialog>
  </section>
</template>

<style scoped>
.game-offer { color:var(--accent); display:flex; align-items:center; flex-wrap:wrap; gap:8px; padding-bottom:12px }
.game-offer button { background:var(--soft); border:1px solid var(--accent); font-weight:700; border-radius:9px; padding:8px 12px }
.game-offer button:disabled { opacity:.5 }

.review-panel { border-top:1px solid var(--line); padding-top:12px; margin-top:12px }
.review-bar,.review-info { display:flex; flex-wrap:wrap; align-items:center; gap:7px; font-size:13px }
.review-bar button { padding:7px 10px; background:var(--soft); border-radius:9px; font-weight:650 }
.review-bar button.review-primary { margin-left:auto; background:var(--accent); color:var(--color-base-100) }
.review-bar button:disabled { opacity:.52; cursor:default }
.review-info { margin-top:9px; gap:6px 16px; font-size:12px }
.review-info label,.review-list label { display:flex; align-items:center; gap:6px; cursor:pointer }
input { accent-color:#197750 }
summary { cursor:pointer; color:var(--accent); font-weight:650 }
details[open] { width:100% }
p { margin:6px 0; line-height:1.65 }
.review-dialog { margin:auto; width:min(640px,95vw); color:var(--ink); background:var(--color-base-100); border-radius:18px; padding:18px; font-size:13px }
.review-dialog::backdrop { background:#041b17a6 }
h3 { font-weight:750; font-size:18px }
.review-list { max-height:46dvh; overflow:auto; margin:12px 0; border-block:1px solid var(--line) }
.review-row { display:flex; gap:6px; align-items:center; border-bottom:1px solid var(--line) }
.review-list label { flex:1; padding:9px; gap:12px; overflow-wrap:anywhere }
.only { font-size:12px; flex:none; padding:6px; color:var(--accent); background:var(--soft); border-radius:7px }
.review-list input { flex:none; width:17px; height:17px }
.review-list label:hover { background:var(--soft) }
.review-list small { display:block; font-size:12px }
.review-list small.reason { color:var(--accent) }
.review-list small.skip { font-weight:650; color:var(--ink) }
</style>
