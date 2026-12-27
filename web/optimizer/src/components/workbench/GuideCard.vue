<script setup lang="ts">
import { computed,ref,watch } from 'vue'
import { displayOnly } from '../../workbench/role-goals'
import { iconService } from '../../services/icon.service'
import { checkedOn,discGuides,guideVersion,potentialSince,potentialReference } from '../../workbench/disc-guides'
import type { Suggestion } from '../../workbench/suggest'
import { discId,discSource,discName,flexible,label,number,setName,subLines,type candidates,type Selection,type Inventory } from '../../workbench/inventory'
import DiscComparison from './DiscComparison.vue'
import GraceGuide from './GraceGuide.vue'
import Priorities from './Priorities.vue'
import RolePanel from './RolePanel.vue'
import TeamCheck from './TeamCheck.vue'
import { isFocus } from '../../workbench/team-check'

const s=defineModel<Selection>({required:true})
const props=defineProps<{
  id:string
  advice:Suggestion
  pool:ReturnType<typeof candidates>
  inventory:Inventory
  simple:boolean
  busy:boolean
  review:boolean
}>()
defineEmits<{pin:[slot:number,id:string];selectAgent:[id:string]}>()
const guide=computed(()=>props.advice.guide)
const actual=computed(()=>{
  const {four,two}=props.advice.actual
  return [four?setName(four)+' ×4':'',...two.map(id=>setName(id)+' ×2')].filter(Boolean).join(' + ')||'散件'
})
const reason=computed(()=>{
  if(!guide.value||!props.advice.cards)return ''
  const {actual,copies}=props.advice
  const first=copies[0]
  if(s.value.pattern==='noFour'||s.value.pattern==='threePairs')return '已按你选择的套装结构匹配。'
  if(s.value.four&&s.value.four!==first.id)return '已保留手选四件套。'
  if(actual.four!==first.id) {
    return first.slots<4?setName(first.id)+'只覆盖 '+first.slots+' 个盘位，先用以下方案过渡。':
      '结合主属性、现有词条和固定盘，其他搭配更符合当前偏好。'
  }
  if(!actual.two.some(v=>props.advice.hints.two.includes(v)))return s.value.pairs.length?
    '已保留手选两件套。':'未配到建议的两件套，已保留四件效果。'
  return ''
})
const sourceName=computed(()=>({guide:'攻略顺序',manual:'手选词条',legacy:'原版词条'})[props.advice.source])
const selected=ref(1)
const firstSlot=computed(()=>props.advice.mainTradeoffs[0]?.disc.position??props.advice.swaps[0]?.discs[0]?.position??
  props.advice.cards?.find((d,i)=>d.id!==props.pool.equipped[i]?.id)?.position??
  props.advice.upgrades?.steps[0]?.disc.position??1)
watch([()=>props.id,firstSlot,()=>props.advice.cards?.map(d=>d.id).join('|')],()=>{
  selected.value=firstSlot.value
},{immediate:true})
const overview=computed(()=>{
  const {cards,diagnosis,upgrades}=props.advice
  const step=upgrades?.steps[0]
  const review=diagnosis?.status==='review'||diagnosis?.status==='preview'||props.advice.mainTradeoffs.length>0
  return (cards??[]).map((d,i)=>{
    const original=props.pool.equipped[i]
    const changed=d.id!==original?.id
    const action=review?(changed?'候选':'现穿'):s.value.pinned[i+1]?'固定':
      changed?(original?'换入':'补位'):step?.disc.id===d.id?(diagnosis?.status==='change'?'换后升':'先升'):'沿用'
    return {d,original,action,icon:iconService.getEquipmentIconById(d.game_id),stat:label(d.main_stat),
      upgrade:!review&&step?.disc.id===d.id?step.next:undefined,
      swap:!review&&changed}
  })
})
const planDetail=ref<HTMLDetailsElement>()
function showPlan() {
  const target=planDetail.value
  if(!target)return
  target.open=true
  target.scrollIntoView({block:'start',behavior:'smooth'})
}
defineExpose({showPlan})
const variants=computed(()=>discGuides[props.id]?.four??[])
</script>

<template>
  <section class="wb-box wb-advice" data-testid="advice">
    <div class="wb-plan" v-if="advice.cards" data-testid="ready-plan"
      :data-role="simple?advice.diagnosis?.id:undefined" :data-status="simple?advice.diagnosis?.status:undefined">
      <div class="wb-row">
        <div><div class="wb-best-label">{{advice.diagnosis?guide?.name+' · '+(advice.diagnosis.status==='fill'?'补位方案':advice.diagnosis.status==='review'?'参考配装':advice.diagnosis.status==='preview'?'试配对比':'配装诊断'):advice.mainTradeoffs.length?'词条偏好 · 候选方案':'本仓最优方案'}}</div>
          <small v-if="!advice.diagnosis">按{{sourceName}}与手选条件 · {{advice.changedSlots?advice.changedSlots+' 个位置不同':'沿用现穿'}}</small>
          <small v-else-if="!simple&&advice.source!=='guide'">{{sourceName}} · {{displayOnly(id)?'仅供参考':'已按角色复核'}}</small>
          <strong data-testid="layout-sets">{{actual}}</strong></div>
        <span class="wb-fit-count" v-if="advice.diagnosis">{{guide?.aim}}</span>
        <span class="wb-fit-count" v-else-if="guide">主属性相符 {{3-advice.missingMains.length}} / 3</span>
      </div>
      <p v-if="reason&&!advice.diagnosis">{{reason}}</p>
      <p v-if="!advice.diagnosis&&advice.previous&&advice.evaluated&&advice.previous.total>advice.evaluated.total+1e-6" class="wb-warning">现穿偏好分更高，但不满足当前筛选。请先核对限制，再决定是否换盘。</p>
      <p v-if="advice.missingMains.length&&advice.diagnosis?.id!=='1031'" class="wb-warning">{{advice.missingMains.join('、')}} 号位主属性未配齐，暂用过渡盘。</p>
      <Priorities :advice="advice"/>
      <div class="wb-six" aria-label="本次六盘方案" role="group" data-testid="six-overview">
        <button v-for="({d,original,action,stat,icon,swap,upgrade},i) in overview" :key="d.id" type="button"
          :aria-pressed="selected===i+1" :data-plan-id="d.id"
          :class="{'wb-swap':swap,'wb-upgrade':upgrade}" :title="discName(d)+' · '+d.id"
          :aria-label="'查看'+(i+1)+'号盘详情，'+action+'，'+discName(d)+'，'+d.id" @click="selected=i+1">
          <span class="wb-six-top"><b>{{i+1}} 号</b><em>{{action}}</em></span>
          <span class="wb-six-main">
            <img v-if="icon" :src="icon" alt="" width="30" height="30">
            <span>{{stat}}<small>+{{d.level}}<template v-if="upgrade"> → +{{upgrade}}</template></small></span>
          </span>
          <span class="wb-six-name">{{setName(d.game_id)}}</span>
          <span class="wb-six-id"><template v-if="original&&original.id!==d.id">{{discId(original.id)}} → </template>{{discId(d.id)}}</span>
        </button>
      </div>
      <div class="wb-six-hint">
        <span>点上方盘位，切换下方同位对比</span>
        <span v-if="advice.diagnosis?.carry">固定四件套 · 已复核可选两件套</span>
        <span v-if="advice.diagnosis?.search==='exact'">已遍历筛选内组合 · 保留关键属性</span>
        <span v-if="advice.diagnosis?.search==='bounded'">已比较单换、双盘和整套候选</span>
      </div>
      <DiscComparison :slot="selected" :advice="advice" :inventory="inventory" :pool="pool"/>
      <RolePanel v-if="!simple&&advice.diagnosis" v-model="s" :role="advice.diagnosis" :pool="pool" :busy="busy"/>
      <TeamCheck v-if="!simple&&!review&&advice.diagnosis&&isFocus(id)" :id="id" :role="advice.diagnosis"
        :busy="busy" :pool="pool" :inventory="inventory" @select-agent="$emit('selectAgent',$event)"/>
      <details class="wb-fold" ref="planDetail" data-testid="plan-detail">
        <summary>六盘清单与固定设置<span>按现有强化等级</span></summary>
        <p v-if="advice.diagnosis?.carry" class="wb-muted">保留四件套，在推荐主属性和两件套内比较 {{number(advice.diagnosis.carry.count,0)}} 种组合。按{{advice.diagnosis.carry.window}}，单项模型相对现穿 {{number(advice.diagnosis.carry.percent,2)}}%。{{advice.diagnosis.carry.primaryOnly?'排序不计副词条小攻击和穿透值，另复核完整面板。':''}}未计音擎被动，不代表实战总伤变化。</p>
        <div class="wb-disc-list">
          <div v-for="(d,i) in advice.cards" :key="d.id" class="wb-disc" :data-slot-number="i+1">
            <span :class="['wb-slot',{changed:pool.equipped[i]?.id!==d.id}]">{{i+1}}</span>
            <div>
              <div class="wb-old" v-if="pool.equipped[i]&&pool.equipped[i]?.id!==d.id">现穿 {{discName(pool.equipped[i])}} · {{discId(pool.equipped[i]!.id)}}</div>
              <small v-else-if="!pool.equipped[i]">{{pool.uncertainSlots.includes(i+1)?'原穿戴冲突':'原穿戴未知'}} · 候选</small>
              <div class="wb-disc-name">{{discName(d)}} <small>+{{d.level}}</small></div>
              <div class="wb-sub"><span v-for="t in subLines(d)" :key="t.prop"
                :class="{hit:advice.active.includes(t.prop)}">{{t.text}}</span></div>
              <div class="wb-id">{{discId(d.id)}} · {{pool.equipped[i]?.id===d.id?'沿用':discSource(d,inventory)}}{{d.locked?' · 已锁定':''}}</div>
              <small v-if="advice.details&&!advice.diagnosis">
                {{s.pinned[i+1]?'已固定':!advice.details[i].fit?'主属性过渡':i>2?'主属性相符':'固定主属性'}} · 副词条分
                <template v-if="advice.current[i]&&d.id!==pool.equipped[i]?.id">{{number(advice.current[i]!.usable)}} → </template>
                {{number(advice.details[i].usable)}}
              </small>
            </div>
            <button class="wb-pin-btn" :disabled="busy" :aria-label="(s.pinned[i+1]?'取消固定推荐':'固定推荐')+(i+1)+'号盘'"
              @click="$emit('pin',i+1,d.id)">
              <i aria-hidden="true" :class="s.pinned[i+1]?'ri-pushpin-fill':'ri-pushpin-line'"></i></button>
          </div>
        </div>
        <p v-if="advice.diagnosis" class="wb-muted">只为所选角色试配。合并导出后编号可能变化，请同时核对套装、盘位和词条。</p>
        <p v-else class="wb-muted">优先凑套、匹配主属性并看已强化的有效副词条。换盘可能为凑套牺牲单张词条分。此处不估算伤害或未来强化。</p>
      </details>
    </div>
    <p v-else class="wb-warning">暂时配不齐六张。{{pool.messages[0]||'几个套装需要的盘位互相冲突，请核对套装结构和固定盘。'}}</p>
    <template v-if="!simple">
    <GraceGuide v-if="s.grace" :review="review" :options="s.grace"/>
    <template v-else-if="guide">
      <div class="wb-row">
        <h2>{{guide.name}} · {{guide.aim}}</h2><span class="wb-badge">{{potentialSince[id]?'加强后':'配盘参考'}}</span>
      </div>
      <div class="wb-plan-line">
        <small>四件</small>
        <div class="wb-chips" role="group" aria-label="优先考虑的四件套">
          <button v-for="id in variants" :key="id" :aria-pressed="id===guide.four[0]"
            :title="'优先考虑'+setName(id)+'，保留手选条件'" :disabled="busy||variants.length===1"
            @click="s.preferredFour=s.preferredFour===id?undefined:id">{{setName(id)}}</button>
          <button v-if="s.preferredFour" class="wb-link" @click="delete s.preferredFour">恢复攻略顺序</button>
        </div>
      </div>
      <div class="wb-plan-line"><small>两件</small><b>{{guide.two.filter(id=>id!==guide!.four[0]).map(setName).join(' / ')}}</b></div>
      <div class="wb-main-recs">
        <div v-for="i in flexible" :key="i"><small>{{i}} 号位</small>
          <b>{{guide.main[i].map(label).join(' / ')}}</b></div>
      </div>
      <p v-if="advice.diagnosis?.id==='1031'" class="wb-sub-order">4、5 号仅供参考，常规辅助不追副词条。</p>
      <p v-else class="wb-sub-order">副词条　{{guide.subs.map(label).join(' › ')}}</p>
      <p>{{guide.note}}</p>
    </template>
    <p v-else>该角色暂未整理攻略，先按原有词条与手选条件找盘。</p>
    <details class="wb-fold" data-testid="guide-basis">
      <summary>选盘依据与来源<span>正式服 {{guideVersion}} · {{checkedOn}}</span></summary>
      <div class="wb-fold-body">
        <div class="wb-chips" role="group" aria-label="副词条依据">
          <button :aria-pressed="!s.guidePreference" :disabled="busy" @click="delete s.guidePreference">自动</button>
          <button v-if="guide" :aria-pressed="s.guidePreference==='guide'" :disabled="busy" @click="s.guidePreference='guide'">攻略顺序</button>
          <button :aria-pressed="s.guidePreference==='legacy'" :disabled="busy" @click="s.guidePreference='legacy'">原版词条</button>
        </div>
        <template v-if="advice.diagnosis">
          <p v-if="displayOnly(id)">仅展示可核对的面板与公开配装参考。切换副词条偏好也不会启用自动换盘与强化。</p>
          <p v-else>唯一推荐的主词条自动固定，多种主词条按整套表现比较。提升很小就保留现穿。保留手选套装、固定盘位及主属性限制，不改游戏装备。</p>
          <p v-if="advice.diagnosis.carry">固定四件效果，按现有等级复核 {{number(advice.diagnosis.carry.count,0)}} 种组合。比较{{advice.diagnosis.carry.window}}时的指数，同时要求常态和其他核对条件不低于现穿。个别属性可能下降，指数差不等于整场伤害提升。</p>
          <p v-else-if="advice.diagnosis.status==='fill'">只在未识别盘位挑选符合主属性的仓库盘，保留其他位置。请先确认这些位置是否空着。</p>
          <p v-else-if="id==='1091'">按 5 号主属性各找一套代表搭配，比较套装、有效词条和暴击率。合理现穿优先保留。只在关键属性不降且至少一项提高时建议同路线替换，手动切换路线可查看其他取舍。</p>
          <p v-else-if="id==='1391'">四件套和主属性可用时，优先满足山大王的额外暴伤条件，再看初始攻击档位和冲击力。门槛依据试算面板，队友与临时增益未计入。</p>
          <p v-else-if="id==='1031'">常规辅助优先保留已有支援四件套与 6 号回能。缺件时先满足套装和回能，尽量保留已穿位置。若要走其他玩法，可手选词条。</p>
          <p v-else>检查同套替换和整套候选。遇到关键属性取舍，优先保留可用现穿。已有成品可换时先换，再检查下一档主属性。</p>
          <p>初始面板计入角色、音擎的基础与高级属性、盘的已知属性和两件套。默认按核心技 F 计算。触发效果单列，不预测副词条或伤害。</p>
        </template>
        <template v-else>
        <p>当前按{{sourceName}}挑副词条。{{advice.active.map(label).join('、')||'未选用副词条'}}。自动时优先使用手选，其次用攻略。切换只影响本次搭配，不改存档和固定盘。</p>
        <p>原版{{id==='1091'?'雅专用':'职业'}}词条中可作副词条的有{{advice.legacy.map(label).join('、')||'零项'}}。手选主属性和套装始终生效。</p>
        <p v-if="advice.equivalent.length">相同两件效果也按相同分数考虑，包括{{advice.equivalent.map(setName).join('、')}}。手选限定仍按套装名称执行，同一套不能既算四件又算额外一对。</p>
        <p v-if="advice.evaluated">推荐的偏好分为 {{number(advice.evaluated.stats,2)}} 词条 + {{number(advice.evaluated.sets)}} 套装 = {{number(advice.evaluated.total,2)}}<template v-if="advice.previous">，现穿 {{number(advice.previous.total,2)}}</template>。这套方案在当前条件下偏好分最高，同分尽量少换。分数不代表实战伤害。</p>
        <p>首选四件套 12 分，备选四件 10 分，建议两件套 4 分。指定优先套装或格莉丝打法后，其他四件不再加四件偏好分。每套取一次。4 到 6 号合适的主属性加 3 分，按攻略顺序另加 1、0.5 或 0 分。主属性按当前数值占 S 级满值的比例计分，可选位置最多 8 分，符合用途的固定位置最多 6 分。</p>
        <p>每条副属性折算成同属性 S 级初始条数，攻略依次乘 1、0.88、0.76，逐级减 0.12，最低 0.4。手选与原版等权。主属性、套装另计偏好分。快速比较和精确复核按所选模型独立评分。</p>
        </template>
        <template v-if="guide&&!s.grace">
          <p v-if="potentialSince[id]">按加强后规则推荐。潜能激发版本 {{potentialSince[id]}}，不假设已满潜能或影画。</p>
          <span v-if="potentialSince[id]&&potentialSince[id]!=='3.4'" class="wb-source">{{potentialReference}}</span>
          <p>角色 {{id}}。依据攻略及本地套装效果整理，列出可尝试的搭配。未模拟完整队伍或验证所有触发条件。下列网址可复制，程序不会联网读取。</p>
          <span class="wb-source" v-for="url in guide.sources" :key="url">{{url}}</span>
        </template>
      </div>
    </details>
    </template>
  </section>
</template>
