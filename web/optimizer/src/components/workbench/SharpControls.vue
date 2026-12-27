<script setup lang="ts">
import { computed } from 'vue'
import { coreWindow,engineConditions,moves,type VanguardId,type SharpOptions } from '../../optimizer/core/vanguard'
import { number } from '../../workbench/inventory'

const props=defineProps<{id:VanguardId;core:number;engine?:string}>()
const o=defineModel<SharpOptions>({required:true})
const sun=computed(()=>props.id==='1601')
const state=computed(()=>sun.value?'极昼':'猩红铭刻')
const move=computed(()=>moves[props.id].find(m=>m.ids[0]===o.value.move)!)
const level=computed(()=>coreWindow(props.id,props.core>=0&&props.core<=7?props.core:0))
const label=computed(()=>sun.value?'众愿一心 · 击破、防护或其他锋御在队，接战或指定招式后 45 秒内':
  '残锋 · 击破、其他锋御或同属性在队，已触发毁伤 40 秒内')
</script>
<template>
  <div class="wb-mechanic wb-stack">
    <div class="wb-row"><b>锋御 · 防御力结算</b><small>3.4 模型</small></div>
    <label class="wb-field">锐化招式
      <select v-model="o.move" aria-label="锐化招式">
        <option v-for="m in moves[id]" :key="m.ids[0]" :value="m.ids[0]">{{m.name}}</option>
      </select>
    </label>
    <div class="wb-two">
      <label class="wb-field">{{state}}覆盖 %
        <input v-if="sun&&!move.active" v-model.number="o.coverage" type="number" min="0" max="100" :aria-label="state+'覆盖率'"/>
        <input v-else type="number" disabled :value="move.active?100:0" :aria-label="state+'覆盖率'"/>
      </label>
      <label class="wb-field">可用残痕
        <select aria-label="可用残痕" v-model.number="o.remnants" :disabled="!move.capacity">
          <option v-for="n in 4" :key="n" :value="n-1">{{n-1}} 层</option>
        </select>
      </label>
    </div>
    <p v-if="!core" class="wb-warning">核心等级未知，省略等级属性和核心窗口增益。仍保留锋御基础转换。</p>
    <p v-else>{{move.active?'此招自带、刷新或需要该状态。':sun?'按命中时的有效占比分开结算。':'锤击样本按状态外计算。'}}{{state}}内暴击率 +{{number(level.crit*100,2)}}%{{sun?'，无视 '+number(level.ignore*100,2)+'% 防御，持续 20 秒。':'，连携和终结技等也享受该增益。'}}</p>
    <p v-if="move.capacity">{{sun?'仅填主控重击且愿火未满时可消耗的层数。':'仅填实际命中可消耗的层数。'}}本招最多消耗 {{move.capacity}} 层。</p>
    <p v-else>此招不消耗残痕。{{move.settle?'只结算本招积攒的烬痕。':''}}</p>
    <label class="wb-check"><input type="checkbox" v-model="o.additional" aria-label="触发额外能力"/>{{label}}，锐暴伤害 +25%</label>
    <label class="wb-check" v-if="engine&&engineConditions[engine]"><input type="checkbox" v-model="o.engineWindow" aria-label="音擎触发窗口"/>{{engineConditions[engine]}}</label>
    <label class="wb-check" v-if="engine==='13022'"><input type="checkbox" v-model="o.lowHealth"/>敌人生命低于 50%</label>
    <p v-if="engine==='13021'">血髓秘匣按局内超出 100% 的暴击率计算，最多计 50 个百分点。</p>
    <details class="wb-fold">
      <summary>额外锐化增益 <span>默认关闭</span></summary>
      <div class="wb-fold-body">
        <div class="wb-two">
          <label class="wb-field">锐暴伤害 %<input type="number" min="0" max="100" v-model.number="o.extraSharpCrit"/></label>
          <label class="wb-field">锐化增伤 %<input type="number" min="0" max="100" v-model.number="o.extraSharpDamage"/></label>
        </div>
        <p>只填已触发的外部加成，勿重复填音擎和上方额外能力。击破队友满足赤翼夜曲条件时，锐化增伤可填 8。</p>
      </div>
    </details>
  </div>
</template>
