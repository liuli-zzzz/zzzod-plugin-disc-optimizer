<script setup lang="ts">
import { computed } from 'vue'
import type { GraceOptions } from '../../optimizer/core/grace'
import { graceGuides,reviewedGuides } from '../../workbench/guides'
import { setName } from '../../workbench/inventory'

const props=defineProps<{options:GraceOptions;review:boolean}>()
const guide=reviewedGuides[0]
const choice=computed(()=>graceGuides[props.options.style])
</script>
<template>
  <section class="wb-sharp" data-testid="grace-guide">
    <div class="wb-row"><h2>{{choice.label}} · 先试{{setName(choice.four)}}</h2><span class="wb-badge">加强后</span></div>
    <p>{{choice.description}}</p>
    <div class="wb-main-recs">
      <div v-for="(m,i) in choice.main" :key="m"><small>{{i+4}} 号位</small><b>{{m}}</b></div>
    </div>
    <p>两件可试 <b>{{choice.two.map(setName).join('、')}}</b>。副词条先看{{guide.substats.join('、')}}。{{choice.why}}</p>
    <p v-if="review" class="wb-muted">当前感电覆盖 {{options.shockCoverage}}% · 速切窗口 {{options.jazzCoverage}}%。其他套装照常参与，不按使用率筛盘。</p>
    <details class="wb-fold">
      <summary>来源与适用条件 <span>正式服 {{guide.version}} · {{guide.reviewed}}</span></summary>
      <div class="wb-fold-body">
        <p>格莉丝 {{guide.agent}}，自 {{guide.enabledSince}} 加强。技能表取 {{guide.version}} 修订 {{guide.revision}}。异放按 357% 固定倍率，攻略只用于确定试算条件。方案可随时退回手动。</p>
        <p v-for="source in guide.sources" :key="source.name"><b>{{source.name}}</b><br><span class="wb-source">{{source.url}}</span></p>
      </div>
    </details>
  </section>
</template>
