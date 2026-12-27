<script setup lang="ts">
import { computed } from 'vue'
import type { GuideRow } from '../../workbench/guide-comparison'
import type { OptimizationBuildResult as Row } from '../../optimizer/types/precomputed'
import { number,setName } from '../../workbench/inventory'

const props=defineProps<{rows:GuideRow[];quick:boolean;chosen:Row;best:Row;current?:Row}>()
defineEmits<{inspect:[result:Row]}>()
const g=computed(()=>props.chosen.grace!)
const winner=(key:'actual'|'budget')=>{
  if(props.rows.length!==2 || (key==='actual' && props.rows.some(r=>!r.best)))return '条件不足'
  const [a,b]=props.rows
  const av=key==='actual'?a.best!.damage:a.reference
  const bv=key==='actual'?b.best!.damage:b.reference
  return Math.abs(av-bv)<1e-7?'两套并列':setName(av>bv?a.id:b.id)+'领先 '+number(100*(Math.max(av,bv)/Math.min(av,bv)-1),2)+'%'
}
const pct=(v:number)=>number(v*100,2)+'%'
const overall=computed(()=>props.best.setInfo.fourPieceSet)
const portions=computed(()=>[
  {label:'直伤',value:props.chosen.breakdown.direct,before:props.current?.breakdown.direct},
  {label:'感电',value:g.value.shock,before:props.current?.grace?.shock},
  {label:'异放',value:g.value.abloom,before:props.current?.grace?.abloom},
])
</script>
<template>
  <section class="wb-box wb-sharp" data-testid="grace-comparison">
    <div class="wb-row"><h2>两种四件套对照</h2><small>同角色 · 同敌人 · 同打法</small></div>
    <div class="wb-guide-compare">
      <div v-for="row in rows" :key="row.id" :data-variant="row.id">
        <b>{{setName(row.id)}}</b>
        <div><small>同预算</small><strong>{{number(row.reference,2)}}</strong></div>
        <div><small>{{quick?'本仓候选':'本仓最佳'}}</small><strong>{{row.best?number(row.best.damage,2):'—'}}</strong></div>
        <button v-if="row.best" class="wb-link" :aria-label="'查看'+setName(row.id)+'配盘'" @click="$emit('inspect',row.best)">查看六盘 <i class="ri-arrow-right-line" aria-hidden="true"></i></button>
        <small v-else>{{row.reason}}</small>
      </div>
    </div>
    <p>同预算下，{{winner('budget')}}。本仓两套对比，{{winner('actual')}}。</p>
    <p v-if="!rows.some(r=>r.id===overall)" class="wb-warning">{{quick?'快速比较领先的是':'本仓总榜第一为'}}{{overall?setName(overall)+'四件':'无四件套组合'}}，已保留在结果中。</p>
    <p class="wb-muted">同预算样本用六张 S 级 +15 盘，4 至 6 号位为异常精通、穿透率、异常掌控，均配河豚电音两件，每张同位置副词条相同。仓库结果服从当前固定和筛选条件。</p>
    <div class="wb-main-recs" data-testid="contributions">
      <div v-for="part in portions" :key="part.label">
        <small>{{part.label}}</small><b>{{number(part.value,2)}}</b>
        <small v-if="part.before!=null">当前 {{number(part.before,2)}}</small>
      </div>
    </div>
    <p>本次电积蓄约 {{number(g.buildup,2)}}，感电按 {{pct(g.share)}} 份额 × {{g.shockHits}} 跳。异放按原感电中 {{pct(g.pulseShare)}} 的贡献另算。</p>
    <details class="wb-fold">
      <summary>异常分数如何算 <span>仅格莉丝贡献 · 模型</span></summary>
      <div class="wb-fold-body">
        <p>感电基础倍率每跳 125%。脉冲手雷直接命中已计直伤，异放的固定倍率为 357%。单位贡献 {{number(g.unit,4)}} 已含攻击、精通、等级、感电增益和敌方乘区。</p>
        <p>感电 {{number(g.unit,4)}} × 1.25 × {{g.shockHits}} × {{pct(g.share)}} ≈ {{number(g.shock,2)}}。<br>
        异放 {{number(g.unit,4)}} × 3.57 × {{pct(g.pulseShare)}} ≈ {{number(g.abloom,2)}}。</p>
        <p>套装按命中窗口加权，面板显示对应等效值。队友或未知来源的异放贡献不计入选盘。单次样本未模拟完整轮转。</p>
      </div>
    </details>
  </section>
</template>
