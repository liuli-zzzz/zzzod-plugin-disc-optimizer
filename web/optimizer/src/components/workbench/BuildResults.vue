<script setup lang="ts">
import { computed,ref,shallowRef } from 'vue'
import GraceResults from './GraceResults.vue'
import type { candidates, Selection } from '../../workbench/inventory'
import { slots,discName,setName,number,subLines } from '../../workbench/inventory'
import type { Comparison } from '../../workbench/compare'
import type { OptimizationBuildResult as Row } from '../../optimizer/types/precomputed'
import { PROP_IDX as P } from '../../optimizer/types/property-index'

const props=defineProps<{report:Comparison;pool:ReturnType<typeof candidates>;settings:Selection}>()
const emit=defineEmits<{pin:[slot:number,id:string]}>()
const index=ref(0)
const inspected=shallowRef<Row>()
function inspect(r:Row) {
  const n=props.report.builds.findIndex(x=>x.discIds.every((id,i)=>id===r.discIds[i]))
  index.value=n
  inspected.value=n<0?r:undefined
}
function rank(i:number) {index.value=i;inspected.value=undefined}
const current=computed(()=>props.report.current)
const chosen=computed(()=>inspected.value??props.report.builds[index.value]??props.report.builds[0])
const title=computed(()=>({damage:props.settings.sharp?'单招锐化期望 · 模型':props.settings.grace?'格莉丝样本贡献 · 模型':'样本期望伤害',atk:'攻击力',hp:'生命值',def:'防御力'} as Record<string,string>)[props.report.objective])
const cards=computed(()=>chosen.value.discIds.map(id=>props.pool.discById.get(id)!))
const changes=computed(()=>slots.filter(i=>cards.value[i-1].id!==props.pool.equipped[i-1]?.id))
const increase=computed(()=>current.value?.damage?100*(chosen.value.damage/current.value.damage-1):null)
const beforeAfter=computed(()=>[
  ['攻击力',P.ATK],['防御力',P.DEF],['生命值',P.HP],['暴击率',P.CRIT_,true],['暴击伤害',P.CRIT_DMG_,true],
  ['穿透率',P.PEN_,true],['穿透值',P.PEN],['异常精通',P.ANOM_PROF],['异常掌控',P.ANOM_MAS],
  ['冲击力',P.IMPACT],['能量回复',P.ENER_REGEN],
].map(([key,idx,pct])=>{
  const pos=Number(idx),scale=pct?100:1
  const after=chosen.value.finalStats[pos]*scale
  const before=current.value?current.value.finalStats[pos]*scale:null
  return {key:String(key),before,after,pct,delta:before==null?null:after-before}
}))
const sets=(r:Row)=>{
  const f=r.setInfo.fourPieceSet
  return [f?setName(f)+' ×4':'',...r.setInfo.twoPieceSets.map(id=>setName(id)+' ×2')].filter(Boolean).join(' + ')||'散件'
}
const delta=(n:number,unit='')=>(n>0?'+':'')+number(n,2)+unit
const percent=(n:number|undefined)=>number((n??0)*100,2)+'%'
const explanation=computed(()=>{
  const old=current.value, next=chosen.value
  if(!old || !changes.value.length)return ''
  const change=next.damage-old.damage
  if(Math.abs(change)<1e-6)return '这组和现穿同分，保留现穿即可。'
  if(change<0)return '这组低于现穿。请检查固定盘和限定条件，或选回排名更高的组合。'
  if(props.report.objective!=='damage')return '在当前限制下，'+title.value+'比现穿高 '+number(change,2)+'。'
  const contributions=next.grace&&old.grace ? [
    ['感电',next.grace.shock-old.grace.shock],['异放',next.grace.abloom-old.grace.abloom],
    ['直伤',next.breakdown.direct-old.breakdown.direct]] as const : null
  if(contributions) {
    const gains=[...contributions].sort((a,b)=>b[1]-a[1])
    const low=gains[2]
    return '收益主要来自'+gains[0][0]+'增加 '+number(gains[0][1],2)+
      (low[1]<-.01?'，同时'+low[0]+'减少 '+number(-low[1],2):'')+'。三项合计提高 '+number(change,2)+'。'
  }
  const a=next.segments?.[0],b=old.segments?.[0]
  if(!a||!b)return ''
  if(a.sharp&&next.segments!.length>1) {
    const gains=next.segments!.map((s,i)=>{
      const was=old.segments![i]
      return {name:s.name,window:s.sharp?.window,delta:s.direct+(s.sharp?.released??0)-was.direct-(was.sharp?.released??0)}
    }).sort((x,y)=>y.delta-x.delta)
    return '提升最大的是'+gains[0].window+'的'+gains[0].name+'，加权贡献增加 '+number(gains[0].delta,2)+'。'
  }
  const ratios=[['基础伤害',a.base,b.base],['增伤区',a.damageBonus,b.damageBonus],
    [a.sharp?'锐暴区':'暴击区',a.crit,b.crit],['防御区',a.defense,b.defense],['抗性区',a.resistance,b.resistance]] as const
  const high=ratios.map(([label,x,y])=>({label,ratio:y>0?x/y:0})).sort((x,y)=>y.ratio-x.ratio)[0]
  return high.ratio>1?'相对提升最大的是'+high.label+'，比现穿高 '+number((high.ratio-1)*100,2)+'%。':''
})
const stages=computed(()=>[
  ['初始',chosen.value.snapshots?.snapshot1],
  ...(chosen.value.snapshots?.convertedInitial ? [['初始转换后',chosen.value.snapshots.convertedInitial] as const] : []),
  ['局内',chosen.value.snapshots?.snapshot2],['转换后',chosen.value.snapshots?.snapshot3]
] as const)
</script>
<template>
  <section aria-label="计算结果" class="wb-stack" data-testid="results">
    <div class="wb-score">
      <div class="wb-row"><span>{{title}}</span><small>{{inspected?(report.quick?'单套快速候选':'单套最佳 · 未进总榜前十'):(report.quick?'快速候选':'筛选内完整排名')+' · 第 '+(index+1)+' 名'}}</small></div>
      <div class="wb-score-line">
        <strong data-testid="score">{{number(chosen.damage,2)}}</strong>
        <span v-if="increase!==null" :class="{down:increase<0}" data-testid="delta">{{delta(increase,'%')}}</span>
      </div>
      <b data-testid="winning-sets">{{sets(chosen)}}</b>
      <p v-if="current">当前 {{number(current.damage,2)}} · {{sets(current)}} · {{changes.length?'替换 '+changes.length+' 个位置':'保持原盘'}}</p>
      <p v-else>当前装备不完整 · 暂不计算提升</p>
      <p v-if="explanation" data-testid="why">{{explanation}}</p>
      <div class="wb-rank" role="group" aria-label="切换候选">
        <button v-for="(r,i) in report.builds" :key="i" :aria-pressed="i===index" @click="rank(i)" :title="sets(r)">
          {{i+1}} <small>{{number(r.damage,0)}}</small>
        </button>
      </div>
    </div>
    <GraceResults v-if="report.guide&&chosen.grace" :rows="report.guide" :quick="report.quick" :chosen="chosen" :best="report.builds[0]" :current="current" @inspect="inspect"/>
    <slot name="explanation" :chosen="chosen" :current="current"/>
    <div class="wb-box">
      <div class="wb-row">
        <h2>逐位换盘</h2><span class="wb-muted">绿色为关注词条 · 只作建议</span>
      </div>
      <div class="wb-disc-list">
        <div class="wb-disc" v-for="(d,k) in cards" :key="d.id" :data-slot="k+1">
          <span :class="['wb-slot',{'changed':changes.includes(k+1)}]">{{k+1}}</span>
          <div>
            <div class="wb-old" v-if="changes.includes(k+1)">{{discName(pool.equipped[k])}} <i aria-hidden="true" class="ri-arrow-down-line"></i></div>
            <div class="wb-disc-name">{{discName(d)}} <small>+{{d.level}}</small></div>
            <div class="wb-sub"><span v-for="t in subLines(d)" :key="t.prop" :class="{hit:settings.effective.includes(t.prop)}">{{t.text}}</span></div>
            <small class="wb-id">{{d.id}} · {{changes.includes(k+1)?(d.equipped_agent?'需从其他角色换下':'仓库'):'沿用'}}{{d.locked?' · 已锁定':''}}</small>
          </div>
          <button class="wb-pin-btn" :aria-label="(settings.pinned[k+1]?'取消固定':'固定')+(k+1)+'号盘'"
            :title="settings.pinned[k+1]?'取消固定':'固定此盘再算'" @click="emit('pin',k+1,d.id)">
            <i aria-hidden="true" :class="settings.pinned[k+1]?'ri-pushpin-fill':'ri-pushpin-line'"></i>
          </button>
        </div>
      </div>
    </div>
    <div class="wb-box">
      <h2>属性变化</h2>
      <div class="wb-scroll">
        <table class="wb-table">
          <thead><tr><th>最终面板</th><th>当前</th><th>候选</th><th>变化</th></tr></thead>
          <tbody><tr v-for="r in beforeAfter" :key="r.key">
            <td>{{r.key}}</td><td>{{r.before==null?'—':number(r.before,2)+(r.pct?'%':'')}}</td>
            <td>{{number(r.after,2)}}{{r.pct?'%':''}}</td>
            <td :class="r.delta&&r.delta>1e-6?'hit':''">{{r.delta!=null&&Math.abs(r.delta)>1e-6?delta(r.delta,r.pct?' 个百分点':''):'—'}}</td>
          </tr></tbody>
        </table>
      </div>
      <details class="wb-fold" data-testid="stages">
        <summary>面板与计算明细</summary>
        <div class="wb-scroll">
          <table class="wb-table">
            <thead><tr><th>阶段</th><th>攻击</th><th>防御</th><th>暴击率</th><th>暴伤</th><th>精通</th><th>掌控</th></tr></thead>
            <tbody><tr v-for="[stage,v] in stages" :key="stage"><td>{{stage}}</td>
              <td>{{number(v?.atk??0,2)}}</td><td>{{number(v?.def??0,2)}}</td><td>{{percent(v?.crit)}}</td>
              <td>{{percent(v?.cd)}}</td><td>{{number(v?.prof??0)}}</td><td>{{number(v?.mastery??0)}}</td></tr></tbody>
          </table>
        </div>
        <div class="wb-fold-body" v-if="report.objective==='damage'">
          <p v-for="(seg,i) in chosen.segments?.filter(x=>!x.sharp)" :key="i">{{seg.name}} · {{number(seg.direct,2)}} 直伤<br>
            基础 {{number(seg.base,2)}} · 增伤区 ×{{number(seg.damageBonus,4)}} · 暴击区 ×{{number(seg.crit,4)}} · 防御区 ×{{number(seg.defense,5)}} · 抗性区 ×{{number(seg.resistance,4)}}</p>
          <p>失衡倍率 ×{{settings.stunned?settings.vulnerability/100:1}}<template v-if="chosen.grace"> · 感电 {{number(chosen.grace.shock,2)}} · 异放 {{number(chosen.grace.abloom,2)}}</template><template v-else-if="!settings.sharp"> · 异常 {{number(chosen.breakdown.anomaly,2)}} · 紊乱 {{number(chosen.breakdown.disorder,2)}}</template></p>
        </div>
      </details>
      <p class="wb-muted wb-meta" v-if="report.quick" data-testid="quick-stats">快速比较 · 主榜试算 {{number(report.processed,0)}} 组 · {{number(report.elapsed)}} ms · 可能遗漏更好的组合，可切换精确复核。</p>
      <p class="wb-muted wb-meta" v-else data-testid="exact-stats">{{number(report.total,0)}} 种组合 · 计算 {{number(report.processed,0)}} · 跳过 {{number(report.pruned,0)}} · {{report.threads}} 线程 · {{number(report.elapsed)}} ms</p>
      <p v-if="report.focused" class="wb-muted">另为攻略指定套装计算 {{number(report.focused,0)}} 组。</p>
      <p class="wb-muted" v-for="n in report.notes" :key="n">{{n}}</p>
    </div>
  </section>
</template>
