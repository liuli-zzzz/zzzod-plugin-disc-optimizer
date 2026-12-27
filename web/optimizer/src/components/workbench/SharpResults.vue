<script setup lang="ts">
import { computed } from 'vue'
import type { OptimizationBuildResult } from '../../optimizer/types/precomputed'
import { number } from '../../workbench/inventory'
const props=defineProps<{row:OptimizationBuildResult;current?:OptimizationBuildResult}>()
const stages=computed(()=>props.row.snapshots!)
const hits=computed(()=>props.row.segments?.filter(seg=>seg.sharp)??[])
const pct=(n:number|undefined)=>number((n??0)*100,3)+'%'
const excess=computed(()=>hits.value.some(s=>s.sharp!.crit>2))
const delta=computed(()=>stages.value.convertedInitial!.crit!-stages.value.snapshot1.crit!)
</script>
<template>
  <section class="wb-box wb-sharp" data-testid="sharp-result" v-if="stages?.convertedInitial">
    <div class="wb-row"><h2>锐化伤害拆解</h2><span class="wb-badge">模型 · 未实测</span></div>
    <p>初始暴击率 {{pct(stages.snapshot1.crit)}}，初始暴伤 {{pct(stages.snapshot1.cd)}} × 35% 转入 {{number(delta*100,3)}} 个百分点，得到 <b>{{pct(stages.convertedInitial.crit)}}</b>。局内暴伤不再转换。</p>
    <div class="wb-scroll">
      <table class="wb-table">
        <thead><tr><th>招式与状态</th><th>占比</th><th>暴击率</th><th>首判 / 再判</th><th>锐暴区</th><th>无视防御</th><th>期望贡献</th></tr></thead>
        <tbody><tr v-for="(seg,i) in hits" :key="i">
          <td>{{seg.name}} {{seg.sharp!.maim?'×'+seg.sharp!.count:''}}<br><small>{{seg.sharp!.window}}</small></td>
          <td data-label="占比">{{pct(seg.sharp!.weight)}}</td><td data-label="暴击率">{{pct(seg.sharp!.crit)}}</td>
          <td data-label="首判 / 再判">{{pct(seg.sharp!.p1)}} / {{pct(seg.sharp!.p2)}}</td><td data-label="锐暴区">×{{number(seg.crit,4)}}</td>
          <td data-label="无视防御">{{pct(seg.sharp!.ignore)}}</td><td data-label="期望贡献">{{number(seg.direct+seg.sharp!.released,2)}}</td>
        </tr></tbody>
      </table>
    </div>
    <p v-if="hits.length">每次锐暴伤害 +{{pct(hits[0].sharp!.sharpCrit)}}，锐化增伤区 ×{{number(hits[0].sharp!.sharpMultiplier,4)}}。贡献已乘占比。局内面板列出各段共有的增益，部分覆盖的效果逐行列出。</p>
    <p v-if="excess" class="wb-warning">有状态下暴击率超过 200%，溢出部分不再增加锐暴期望。此时防御力和增伤可能更划算。</p>
    <p v-if="row.breakdown.released">已含本招烬灭 {{number(row.breakdown.released,2)}}，按实际积攒量直接扣除。</p>
    <p v-else-if="hits.some(s=>s.sharp!.accrued>0)">本招积攒 {{number(hits.reduce((n,s)=>n+s.sharp!.accrued,0),2)}} 烬痕，待后续招式结算，本次未计入分数。</p>
    <details class="wb-fold">
      <summary>逐段复核 <span>倍率与乘区</span></summary>
      <div class="wb-fold-body">
        <p v-for="(s,i) in hits" :key="i"><b>{{s.name}} · {{s.sharp!.window}}</b><br>
          防御 {{number(stages.snapshot3.def,3)}} × {{pct(s.ratio)}} × {{s.sharp!.count}} 次 · 普通增伤 ×{{number(s.damageBonus,4)}} · 锐化 ×{{number(s.sharp!.sharpMultiplier,4)}} · 锐暴 ×{{number(s.crit,5)}} · 防御 ×{{number(s.defense,5)}} · 抗性 ×{{number(s.resistance,4)}}
          <template v-if="s.sharp!.overflowBonus"> · 含溢出增伤 {{pct(s.sharp!.overflowBonus)}}</template>
          <template v-if="current?.segments?.[i]"><br>当前同段 {{number(current.segments[i].direct+(current.segments[i].sharp?.released??0),2)}}</template>
        </p>
      </div>
    </details>
  </section>
</template>
