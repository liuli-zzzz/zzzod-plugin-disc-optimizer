<script setup lang="ts">
import { computed,ref,shallowRef,watch,onBeforeUnmount,markRaw,nextTick } from 'vue'
import { useSaveStore } from '../stores/save.store'
import { SaveData } from '../model/save-data-instance'
import { calculationCore,coreLabels,type AgentProgress } from '../model/agent-progress'
import MindscapeDetails from '../components/business/MindscapeDetails.vue'
import { dataLoaderService } from '../services/data-loader.service'
import { getElementCnName,getWeaponCnName } from '../model/base'
import { sampleInventory } from '../workbench/sample'
import { compare,type Comparison } from '../workbench/compare'
import { choices,manual,number,setName,discName,type Inventory,type Selection } from '../workbench/inventory'
import GraceControls from '../components/workbench/GraceControls.vue'
import GuideCard from '../components/workbench/GuideCard.vue'
import { useDiscPlan } from '../workbench/use-disc-plan'
import { engineOptions,type EngineEdit } from '../workbench/ownership'
import { engineLevelLabel } from '../model/engine-level'
import { openTrial,trial } from '../workbench/guides'
import type { GraceStyle } from '../optimizer/core/grace'
import SharpControls from '../components/workbench/SharpControls.vue'
import SharpResults from '../components/workbench/SharpResults.vue'
import { isVanguard } from '../optimizer/core/vanguard'
import SearchControls from '../components/workbench/SearchControls.vue'
import BuildResults from '../components/workbench/BuildResults.vue'
import DiscDiagram from '../components/workbench/DiscDiagram.vue'
import '../workbench/workbench.css'

defineEmits<{openSaves:[];openCharacters:[]}>()
const store=useSaveStore()
const {demo,evidence,checking,claimWarning,inventory,actorId,actor,engine,s,pool,mode,subjectError,retry,advice,resume,manualDraft}=useDiscPlan()
const sets=computed(()=>[...new Set([
  ...inventory.value.discs.map(d=>d.game_id),s.value?.four??'',...(s.value?.pairs??[]),
])].filter(Boolean).sort((a,b)=>setName(a).localeCompare(setName(b),'zh')))
const expanded=ref(false)
const simple=computed(()=>mode.value==='plan'&&!expanded.value)
const guidePanel=ref<InstanceType<typeof GuideCard>>()
const report=shallowRef<Comparison>()
const progress=ref(0)
const running=ref(false)
const saving=ref(false)
const error=ref('')
const notice=ref('')
const output=ref<HTMLElement>()
const large=computed(()=>(pool.value?.total??0)>2e7)
let controller:AbortController|undefined

function stop() {
  controller?.abort()
  controller=undefined
  running.value=false
  progress.value=0
}
function resetResults() {
  stop()
  report.value=undefined
  error.value=''
  notice.value=''
}
function switchStyle(style:GraceStyle|'manual') {
  if(!s.value || actor.value?.game_id!=='1181' || running.value || saving.value)return
  if(style==='manual'){
    if(manualDraft.value)s.value=manualDraft.value
    manualDraft.value=undefined
    return
  }
  const previous=s.value.grace
  if(!previous)manualDraft.value=JSON.parse(JSON.stringify(s.value))
  const next=trial(s.value,style)
  if(previous) {
    const {engineStacks,cinemaDebuff,electricBoost,threshold,buildupResistance}=previous
    Object.assign(next.grace!,{engineStacks,cinemaDebuff,electricBoost,threshold,buildupResistance})
  }
  s.value=next
}
function restore() {
  manualDraft.value=undefined
  mode.value='plan'
  resetResults()
  if(actor.value)s.value=choices(actor.value)
}
const edited=ref<AgentProgress>({})
const confirmedEngine=ref<EngineEdit>('')
const ownerOptions=computed(()=>{
  const a=actor.value
  if(!a||demo.value||checking.value||!store.currentRawSave)return {linked:[],free:[]}
  const {linked,free}=engineOptions(store.currentRawSave,a.id,evidence.value)
  const models=new Map(inventory.value.weapons.map(w=>[w.id,w]))
  const identified=linked.flatMap(row=>{
    const w=models.get(row.id)
    if(!w)return []
    const state=row.ownerRecognition?.state
    const note=state==='confirmed'?'手动确认':state==='matched'?'头像匹配':state==='withheld'?'历史待核对':'穿戴记录'
    return [{w,note}]
  })
  // Only show compatible, unclaimed inventory. Never preselect by level.
  const ids=new Set(free.map(row=>row.id))
  const options=inventory.value.weapons.filter(w=>ids.has(w.id)&&!w.equipped_agent&&!w.ownerUncertain&&
    w.weapon_type===a.weapon_type).sort((x,y)=>y.level-x.level||x.name.localeCompare(y.name,'zh')||
      x.id.localeCompare(y.id,'zh',{numeric:true}))
  return {linked:identified,free:options}
})
const ownerWarning=computed(()=>!actor.value.engineEmptyConfirmed&&(!engine.value||
  (pool.value?.linkedEngines.length??0)>1||engine.value.weapon_type!==actor.value.weapon_type))
const profileDirty=computed(()=>actor.value&&(confirmedEngine.value||edited.value.core!==(actor.value.core_skill||undefined)||
  edited.value.mindscape!==(actor.value.cinemaKnown?actor.value.cinema:undefined)))
watch(actor,a=>{
  if(a)actorId.value=a.id
  confirmedEngine.value=''
  edited.value={core:a?.core_skill||undefined,mindscape:a?.cinemaKnown?a.cinema:undefined}
  if(!saving.value)restore()
},{immediate:true})
resume()
watch(mode,resetResults,{flush:'sync'})
watch(s,resetResults,{deep:true,flush:'sync'})
onBeforeUnmount(stop)
async function previewDemo() {
  try {
    const raw=sampleInventory(true)
    const save=await SaveData.fromZod('合成示例',raw,dataLoaderService)
    demo.value=markRaw({agents:save.getAllAgents(),weapons:save.getAllWEngines(),discs:save.getAllDriveDisks(),raw:raw.characters})
    actorId.value=raw.characters[0].id
    mode.value='plan'
  }catch(e){error.value=String(e)}
}
function exitDemo() {
  resetResults()
  demo.value=undefined
  actorId.value=inventory.value.agents[0]?.id??''
}
function pin(slot:number,id:string) {
  if(!s.value)return
  if(s.value.pinned[slot])delete s.value.pinned[slot]
  else if(id)s.value.pinned[slot]=id
}
async function saveProfile() {
  if(!actor.value||demo.value||running.value||saving.value||!profileDirty.value)return
  saving.value=true
  resetResults()
  try {
    const chosen=confirmedEngine.value
    await store.saveAgentProgress(actor.value.id,{...edited.value},chosen,evidence.value)
    if(s.value){
      delete s.value.previewCore
      if(chosen)delete s.value.previewEngine
    }
    notice.value=chosen?'已保存本地音擎记录，按当前穿戴重新选盘。':'已保存到当前角色。下次合并扫描时，未知项会保留已确认的等级。'
  }catch(e){error.value=e instanceof Error?e.message:String(e)}
  finally{saving.value=false}
}
async function save() {
  if(!s.value||!actor.value||demo.value||s.value.grace)return
  saving.value=true
  try {
    await store.saveManualChoices(actor.value.id,manual(s.value,actor.value))
    notice.value='已保存当前角色的套装、词条和盘位。'
  }catch(e){error.value=e instanceof Error?e.message:String(e)}
  finally{saving.value=false}
}
async function run(scroll=true) {
  if(!actor.value||!s.value)return
  if(mode.value==='plan'){
    guidePanel.value?.showPlan()
    return
  }
  resetResults()
  const token=controller=new AbortController()
  running.value=true
  try {
    const data=await compare(inventory.value,actor.value,JSON.parse(JSON.stringify(s.value)),token.signal,
      n=>{if(token===controller)progress.value=n},mode.value,advice.value?.hints)
    if(token!==controller)return
    report.value=data
    if(scroll) {
      await nextTick()
      output.value?.scrollIntoView({block:'start',behavior:'smooth'})
    }
  }catch(e){
    if(token!==controller)return
    error.value=e instanceof Error?e.message:String(e)
  }finally {
    if(token===controller) {running.value=false;controller=undefined}
  }
}
</script>
<template>
<main class="wb">
  <div class="wb-wrap" :class="{'wb-simple':actor&&simple}">
    <template v-if="!actor || !s || !pool">
      <section class="wb-welcome">
        <div class="wb-hero-copy">
          <div class="wb-eyebrow"><i aria-hidden="true" class="ri-hard-drive-3-line"></i>本地计算 · 正式服 3.4</div>
          <h1>从仓库里挑出<br>更合适的六张盘</h1>
          <p>选你正在培养的角色，先看现在的盘够不够用。需要调整时，再看仓库里的替换和强化建议。</p>
          <div class="wb-actions">
            <button class="wb-btn action" @click="$emit('openSaves')"><i aria-hidden="true" class="ri-folder-open-line"></i>导入本地存档</button>
            <button class="wb-btn outline" @click="previewDemo">体验示例仓库<i aria-hidden="true" class="ri-arrow-right-line"></i></button>
          </div>
        </div>
        <DiscDiagram/>
      </section>
      <p class="wb-alert" v-if="error">{{error}}</p>
      <section class="wb-guide">
        <div><i aria-hidden="true" class="ri-file-list-3-line"></i><h2>先预览，再导入</h2>
          <p>从一条龙的优化器齿轮点“预览所选导出”，也可手选 inventory 或 ZOD 文件。部分扫描保留旧盘，原件和备份在存档页。</p></div>
        <div><i aria-hidden="true" class="ri-pushpin-line"></i><h2>保留你想穿的盘</h2>
          <p>可固定任意盘位，设定 4、5、6 号主属性。默认排除弃置盘与其他角色正在穿的盘。</p></div>
        <div><i aria-hidden="true" class="ri-scales-3-line"></i><h2>查看强化顺序</h2>
          <p>按现有词条和主属性成长决定先升哪张。只给建议，不操作游戏，也不预测下一条副词条。</p></div>
      </section>
      <div class="wb-actions wb-empty-actions"><button class="wb-link" @click="$emit('openCharacters')">手动添加角色</button><span>示例仅在本次页面有效，不写入存档。</span></div>
    </template>
    <template v-else>
      <div class="wb-toolbar">
        <div>
          <div class="wb-eyebrow">
            <span class="wb-badge" v-if="demo">合成示例</span>
            <span v-else>本机存档</span><span>{{demo?'体验模式':store.currentSaveName}}</span>
            <span>3.4 正式服</span>
          </div>
          <div class="wb-actor">
            <select aria-label="角色" v-model="actorId" :disabled="saving">
              <option v-for="a in inventory.agents" :key="a.id" :value="a.id">{{a.name_cn}} · Lv.{{a.level}}</option>
            </select>
            <span data-testid="profile-summary">{{getElementCnName(actor.element)}} · {{getWeaponCnName(actor.weapon_type)}} · <MindscapeDetails compact :id="actor.game_id" :name="actor.name_cn" :level="actor.cinemaKnown ? actor.cinema : undefined"/> · 核心技 {{coreLabels[calculationCore(s.previewCore)]}}{{s.previewCore===undefined?'（默认满级）':'（试算）'}} · {{pool.linkedEngines.length>1||engine&&engine.weapon_type!==actor.weapon_type?'音擎归属待核对':engine?engine.name+' · '+engineLevelLabel(engine):actor.engineEmptyConfirmed?'已确认未装备音擎':'未读到音擎'}}</span>
          </div>
          <p v-if="engine" class="wb-engine-plan" data-testid="engine-plan">
            <template v-if="mode==='plan'">存档等级保留 · 选盘按音擎 60 级满突破，不计精炼与被动</template>
            <template v-else>比较按存档中的音擎等级和突破计算</template>
          </p>
          <details v-if="!demo" class="wb-profile" data-testid="agent-progress">
            <summary>{{ownerWarning?'核对音擎 · 补录影画':'补录影画 · 核对音擎'}} · 计算设置</summary>
            <div>
              <label>影画
                <select v-model="edited.mindscape" aria-label="保存的影画" :disabled="saving">
                  <option :value="undefined">未知</option>
                  <option v-for="i in 7" :key="i" :value="i-1">{{i-1}} 影</option>
                </select>
              </label>
              <label>存档核心技
                <select v-model="edited.core" aria-label="保存的核心技" :disabled="saving">
                  <option v-for="(label,i) in coreLabels" :key="i" :value="i||undefined">{{label}}</option>
                </select>
              </label>
              <label>试算核心技
                <select aria-label="试算核心技" v-model="s.previewCore" :disabled="running||saving">
                  <option :value="undefined">F（默认满级）</option>
                  <option v-for="k in 6" :key="k" :value="k">{{coreLabels[k]}}</option>
                </select>
              </label>
              <label class="wb-owner-select">实际音擎
                <select v-model="confirmedEngine" aria-label="确认穿戴音擎" :disabled="saving||running||checking">
                  <option value="">保留原记录</option>
                  <optgroup v-if="ownerOptions.linked.length" label="本角色的穿戴记录">
                    <option v-for="{w,note} in ownerOptions.linked" :key="w.id" :value="w.id">{{w.name}} · {{engineLevelLabel(w)}} · {{note}} · {{w.id}}{{w.weapon_type!==actor.weapon_type?'（特性不符）':''}}</option>
                  </optgroup>
                  <optgroup v-if="ownerOptions.free.length" label="同特性 · 仓库未标注穿戴">
                    <option v-for="w in ownerOptions.free" :key="w.id" :value="w.id">{{w.name}} · {{engineLevelLabel(w)}} · {{w.id}}</option>
                  </optgroup>
                  <option :value="{kind:'empty'}">已核实，当前未装备</option>
                  <option v-if="actor.engineEmptyConfirmed||ownerOptions.linked.length" :value="{kind:'unknown'}">撤销确认，恢复待核对</option>
                </select>
              </label>
              <button class="wb-btn secondary" :disabled="saving||running||checking||!profileDirty" @click="saveProfile">保存角色资料</button>
            </div>
            <small>只选游戏里实际穿戴的那一把。同名看等级和编号，拿不准就保留原记录。确认空位后按无音擎计算。</small>
            <small v-if="ownerOptions.linked.length>1">其他穿戴记录会保留待核对，不分配给队友。</small>
            <small>选盘与复核默认按核心技 F 计算，无需扫描或补录。存档等级只作记录，试算不会写入存档。</small>
          </details>
        </div>
        <div class="wb-actions">
          <button v-if="demo" class="wb-btn secondary" @click="exitDemo">退出示例</button>
          <button v-else class="wb-btn secondary" @click="$emit('openSaves')">切换存档</button>
          <button v-if="mode==='plan'" type="button" class="wb-btn secondary" data-testid="plan-settings"
            :aria-expanded="expanded" @click="expanded=!expanded">{{expanded?'收起设置':'更多设置'}}</button>
          <select aria-label="计算方式" v-model="mode" :disabled="running||saving" class="wb-mode">
            <option value="plan">推荐方案</option><option value="quick">快速比较</option><option value="exact">精确复核</option>
          </select>
          <button v-if="running" class="wb-btn primary" @click="stop">停止计算 · {{number(progress*100)}}%</button>
          <button v-else class="wb-btn primary" :disabled="saving || checking || !!pool.messages.length || (mode==='plan'&&!advice?.cards)" @click="run()">
            <i aria-hidden="true" :class="mode==='plan'?'ri-file-list-3-line':'ri-play-fill'"></i>{{mode==='plan'?'查看六盘':'比较仓库'}}</button>
        </div>
      </div>
      <div v-if="!demo && store.currentRawSave?.unresolved?.length" class="wb-alert">有 {{store.currentRawSave?.unresolved?.length}} 条未识别记录，排名仅包含可计算项目。可在存档管理中导出核对。</div>
      <div v-if="notice" role="status" class="wb-notice">{{notice}}</div>
      <div v-if="!demo&&claimWarning" role="alert" class="wb-alert">{{claimWarning}}</div>
      <div v-if="error" role="alert" class="wb-alert">{{error}}</div>
      <div v-if="running" class="wb-progress"><progress :value="progress" max="1"></progress>本地计算中 · {{number(progress*100)}}%</div>
      <div v-if="simple&&pool.conflicts.size" class="wb-alert">穿戴记录冲突，已排除 {{pool.conflicts.size}} 张盘。可在更多设置里核对。</div>
      <div v-if="simple&&s.otherOwners" class="wb-alert">当前允许借用其他角色的盘，可在更多设置里关闭。</div>
      <div class="wb-layout">
        <SearchControls v-show="!simple" :review="mode!=='plan'" v-model="s" :pool="pool" :sets="sets" :busy="running||saving" :demo="!!demo" @save="save" @restore="restore">
          <template #recommendation v-if="actor.game_id==='1181'">
            <div class="wb-styles" role="group" aria-label="格莉丝打法">
              <button :aria-pressed="!s.grace" :disabled="running||saving" @click="switchStyle('manual')">手动</button>
              <button :aria-pressed="s.grace?.style==='shock'" :disabled="running||saving" @click="switchStyle('shock')">高感电覆盖</button>
              <button :aria-pressed="s.grace?.style==='swap'" :disabled="running||saving" @click="switchStyle('swap')">速切</button>
            </div>
            <div v-if="s.grace" class="wb-trial">
              保留手选和固定盘。切换打法会调整优先套装，点“手动”恢复原稿。
              <button class="wb-link" v-if="s.four||s.pairs.length||s.pattern!=='any'||Object.values(s.mains).some(a=>a.length)"
                :disabled="running||saving" @click="openTrial(s)">临时放宽套装和主属性</button>
            </div>
          </template>
          <template #mechanic v-if="s.grace">
            <GraceControls v-model="s.grace" :engine="engine?.wengine_id" :cinema="actor.cinema"/>
          </template>
          <template #mechanic v-else-if="s.sharp && s.objective==='damage' && isVanguard(actor.game_id)">
            <SharpControls :id="actor.game_id" :core="calculationCore(s.previewCore)" :engine="engine?.wengine_id" v-model="s.sharp"/>
          </template>
          <template #attack v-if="s.sharp||s.grace"><p>倍率使用存档显示的技能等级。未计入未确认的队伍效果。</p></template>
        </SearchControls>
        <div class="wb-stack wb-output">
          <GuideCard v-if="advice" :simple="simple" :review="mode!=='plan'" ref="guidePanel" v-model="s" :key="actor.id" :id="actor.game_id" :advice="advice" :pool="pool" :inventory="inventory" @select-agent="actorId=$event"
            :busy="running||saving" @pin="pin"/>
          <div v-else-if="subjectError" class="wb-alert" role="alert">{{subjectError}} <button class="wb-link" @click="retry++">重试</button></div>
          <div v-else class="wb-box" role="status">正在核对{{actor.name_cn}}的穿戴记录和初始面板…</div>
          <div v-show="!simple" class="wb-box wb-pool">
            <div class="wb-row">
              <h2>可选驱动盘 <small>{{pool.cards.length}} / {{inventory.discs.length}}</small></h2>
              <span class="wb-muted">{{mode!=='exact'?'点击盘位固定现穿':Number.isSafeInteger(pool.total)?'至多 '+number(pool.total,0)+' 种组合':'已超出精确计数范围'}}</span>
            </div>
            <div class="wb-slots">
              <button v-for="(row,i) in pool.selected" :key="i" :class="{empty:!row.length,pinned:!!s.pinned[i+1]}"
                :disabled="running || (!s.pinned[i+1]&&!pool.equipped[i])"
                :aria-label="(s.pinned[i+1]?'取消固定':'固定当前')+(i+1)+' 号位'"
                :title="s.pinned[i+1]?'点此取消固定 '+s.pinned[i+1]:pool.equipped[i]?'固定当前 '+discName(pool.equipped[i]):'当前没有装备'"
                @click="pin(i+1,pool.equipped[i]?.id??'')">
                <span>{{i+1}} 号位</span>
                <b>{{row.length}} <small>张</small><i aria-hidden="true" v-if="s.pinned[i+1]" class="ri-pushpin-fill"></i></b>
              </button>
            </div>
            <p v-for="msg in pool.messages" :key="msg" class="wb-warning">{{msg}}</p>
            <p v-if="pool.conflicts.size" class="wb-warning" data-testid="held-conflicts">已排除 {{pool.conflicts.size}} 张穿戴冲突盘，允许借盘也不会使用。{{pool.uncertainSlots.length?'本角色的 '+pool.uncertainSlots.join('、')+' 号位都有多条穿戴记录。':''}}</p>
            <p v-if="mode==='plan'" class="wb-muted">选盘与强化顺序随筛选自动更新。想核对面板或技能时，可在上方选择快速比较或精确复核。</p>
            <p v-else-if="mode==='quick'" class="wb-muted">快速比较只复算候选。选盘时请结合角色用途，直伤样本不含异常和团队收益。</p>
            <p v-else-if="large" class="wb-warning">精确复核可能很慢。可限定套装或固定盘位，运行中可停止。</p>
            <p v-else class="wb-muted">精确复核覆盖筛选内的组合。点击盘位可固定当前装备。</p>
          </div>
          <div v-if="report" ref="output">
            <BuildResults :report="report" :pool="pool" :settings="s" @pin="pin">
              <template #explanation="{chosen,current}">
                <SharpResults v-if="s.sharp && s.objective==='damage'" :row="chosen" :current="current"/>
              </template>
            </BuildResults>
          </div>
          <div v-else-if="!simple" class="wb-box">
            <div class="wb-row"><h2>当前装备</h2><span class="wb-muted">{{pool.equipped.filter(Boolean).length}} / 6</span></div>
            <div class="wb-start" v-for="(d,i) in pool.equipped" :key="i"><span class="wb-slot">{{i+1}}</span>{{d?discName(d):pool.uncertainSlots.includes(i+1)?'多条穿戴记录，待核对':'未读到穿戴'}}<small v-if="d">{{d.id}}</small></div>
            <p class="wb-muted wb-meta" v-if="mode==='plan'">建议不会改动实际装备、强化等级或游戏。</p>
            <p class="wb-muted wb-meta" v-else-if="s.grace">将比较同预算样本与本仓可行的六盘组合。切换条件后请重新计算。</p>
            <p class="wb-muted wb-meta" v-else-if="s.sharp && s.objective==='damage'">按已选锐化招式与条件，分别比较当前和候选配装。输入残痕层数后可核对毁伤。</p>
            <p class="wb-muted wb-meta" v-else>当前按{{s.objective==='damage'?'所选属性的直伤样本':'所选面板'}}比较。{{s.objective==='damage'?'不自动计算被动、异常或紊乱。':''}}开始计算后可逐位核对差异。</p>
          </div>
        </div>
      </div>
      <div class="wb-mobile-run"><button class="wb-btn primary" :disabled="!running&&(saving||checking||!!pool.messages.length||(mode==='plan'&&!advice?.cards))" @click="running?stop():run()">{{running?'停止计算':mode==='plan'?'查看六盘':'比较仓库'}}</button></div>
    </template>
  </div>
</main>
</template>
