<script setup lang="ts">
import { computed } from 'vue'
import { type GraceOptions } from '../../optimizer/core/grace'
import { engineStacks } from '../../optimizer/services/grace-profile'
const o=defineModel<GraceOptions>({required:true})
const props=defineProps<{engine?:string;cinema:number}>()
const engineRule=computed(()=>engineStacks[props.engine??''])
</script>
<template>
  <div class="wb-mechanic wb-stack">
    <div class="wb-row"><b>满电能 · 强化特殊技</b><small>单次样本</small></div>
    <div class="wb-two">
      <label class="wb-field">感电覆盖 %<input aria-label="感电覆盖率" type="number" min="0" max="100" v-model.number="o.shockCoverage"/></label>
      <label class="wb-field">速切窗口 %<input aria-label="速切窗口覆盖率" type="number" min="0" max="100" v-model.number="o.jazzCoverage"/></label>
    </div>
    <p>按格莉丝积蓄和命中时的覆盖计算。雷暴看场上感电，爵士看后台或切入后 5 秒。</p>
    <div class="wb-two">
      <label class="wb-field">感电跳数
        <select aria-label="感电跳数" v-model.number="o.ticks">
          <option v-for="n in 11" :key="n" :value="n-1">{{n-1}} 跳</option>
        </select>
      </label>
      <label class="wb-field">额外能力
        <select aria-label="下次感电增益" v-model.number="o.shockStacks">
          <option v-for="n in 3" :key="n" :value="n-1">{{n===1?'不计':(n-1)+' 层'}}</option>
        </select>
      </label>
    </div>
    <p v-if="o.shockStacks">须有同属性、同阵营或其他异常队友。每次强化特殊技最多叠一层，下次感电每层 +18%。</p>
    <label class="wb-field">脉冲手雷与原异常
      <select v-model="o.pulse" aria-label="脉冲手雷与原异常">
        <option value="none">未获得脉冲手雷</option>
        <option value="clear">命中时没有异常</option>
        <option value="shared">原感电沿用本次积蓄份额</option>
        <option value="custom">原感电按已知份额</option>
        <option value="other">队友施加或来源不明</option>
      </select>
    </label>
    <label v-if="o.pulse==='custom'" class="wb-field">原感电中格莉丝的份额 %
      <input aria-label="原感电贡献比例" type="number" min="0" max="100" v-model.number="o.originalShare"/>
    </label>
    <p v-if="o.pulse!=='none'">假设已发动终结技并消耗脉冲获得 8 层电能，本次额外投出一枚。{{o.pulse==='other'?'队友或未知来源只计手雷直伤。':'手雷直伤与异放分开计。'}}</p>
    <details class="wb-fold">
      <summary>感电贡献 <span>{{o.useMeasuredShare?o.shockShare+'% 已知份额':'阈值 '+o.threshold}}</span></summary>
      <div class="wb-fold-body">
        <label class="wb-check"><input type="checkbox" v-model="o.useMeasuredShare"/>已知本次感电中格莉丝的积蓄占比</label>
        <label v-if="o.useMeasuredShare" class="wb-field">本次格莉丝的份额 %
          <input aria-label="本次感电贡献比例" type="number" min="0" max="100" v-model.number="o.shockShare"/>
        </label>
        <template v-else>
          <label class="wb-field">目标电异常积蓄阈值
            <input type="number" min="1" max="1000000" v-model.number="o.threshold"/>
          </label>
          <label class="wb-field">目标电积蓄抗性 %
            <input type="number" min="0" max="100" v-model.number="o.buildupResistance"/>
          </label>
          <p>用本次积蓄除以阈值估算一条已完成感电中本角色的份额，最高 100%。默认取 2250。不同目标和触发次数会改变阈值。</p>
        </template>
        <p>只比较格莉丝贡献的部分。若没有完成感电，把跳数设为 0。</p>
      </div>
    </details>
    <details class="wb-fold">
      <summary>其他增益 <span>按本次窗口填写</span></summary>
      <div class="wb-fold-body">
        <label v-if="engineRule" class="wb-field">{{engineRule.label}}
          <select aria-label="音擎效果层数" v-model.number="o.engineStacks">
            <option v-for="n in engineRule.max+1" :key="n" :value="n-1">{{n===1?'关闭':(n-1)+' 层'}}</option>
          </select>
        </label>
        <label v-if="cinema>=2" class="wb-check"><input type="checkbox" v-model="o.cinemaDebuff"/>二影手雷命中后 8 秒内，电抗与积蓄抗性各降低 8.5%</label>
        <label class="wb-field">额外电伤 · 消耗电能后 25 秒内
          <select aria-label="额外电伤" v-model.number="o.electricBoost">
            <option v-for="n in [0,10,15,20,25,30]" :value="n" :key="n">{{n?'+'+n+'%':'未确认，暂不计'}}</option>
          </select>
        </label>
      </div>
    </details>
  </div>
</template>
