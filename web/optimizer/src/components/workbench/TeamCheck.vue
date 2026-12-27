<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { focusChoice } from '../../workbench/focus-choice'
import { robin, companions, checkCompanion, teamProjection, type Check, type FocusId } from '../../workbench/team-check'
import { critStages } from '../../workbench/focus'
import { describe } from '../../workbench/priorities'
import { number, type Inventory, type candidates } from '../../workbench/inventory'
import type { Diagnosis } from '../../workbench/role-plan'

const props=defineProps<{id:FocusId;role:Diagnosis;pool:ReturnType<typeof candidates>;inventory:Inventory;busy:boolean}>()
defineEmits<{selectAgent:[id:string]}>()
const byRobin=ref(false)
const support=computed(()=>props.id==='1601'&&byRobin.value?robin:companions[props.id])
const active=ref(false)
const reading=shallowRef<Check>()
const step=computed(()=>props.role.upgrades.steps[0])
const phases=computed(()=>critStages(props.role.base,props.role.stats,describe(props.role.cards).four))
const diff=computed(()=>{
  if(!active.value||!reading.value)return
  const used=[...props.role.cards,...props.role.upgrades.target].map(d=>d.id)
  return teamProjection(reading.value,props.role.stats,step.value?.updated,used)
})
const comparison=computed(()=>active.value&&reading.value&&diff.value?.kind!=='pending'?
  focusChoice(props.id,props.role,props.pool.selected,reading.value):undefined)
watch([()=>props.id,()=>props.inventory],()=>{active.value=false;byRobin.value=false},{flush:'sync'})
watch([active,support],async([on,mate],_,invalidate)=>{
  reading.value=undefined
  if(!on)return
  let live=true
  invalidate(()=>{live=false})
  try{
    const result=await checkCompanion(props.id,props.inventory,mate.id)
    if(live)reading.value=result
  }catch{
    if(live)reading.value={kind:'pending',reason:'未能读取队友资料，请先核对本机存档。'}
  }
},{flush:'sync'})
const pct=(v:number)=>number(v*100,2)+'%'
</script>
<template>
  <section class="team-check" data-testid="team-check">
    <p class="team-phases" v-if="phases&&id!=='1091'&&!role.provisional&&!role.base.missingEngineStats" data-testid="focus-stages">
      <span>{{id==='1601'?'常态暴击率':'入场暴击率'}} <strong>{{pct(phases.entry)}}</strong></span>
      <span v-if="phases.active>phases.entry">{{phases.label}} <strong>{{pct(phases.active)}}</strong></span>
      <span v-if="phases.active>phases.limit+1e-7">触发时溢出 {{number((phases.active-phases.limit)*100,2)}} 个百分点，换盘仍看常态</span>
    </p>
    <label v-if="id==='1601'">对照队友
      <select v-model="byRobin" :disabled="busy" aria-label="挽昼的对照队友">
        <option :value="false">橘福福</option><option :value="true">知更鸟</option>
      </select>
    </label>
    <label>
      <input type="checkbox" v-model="active" :disabled="busy" :aria-label="'对照「'+support.name+'」的增益'">
      对照「{{support.name}}」的增益
      <small v-if="!active">{{id==='1431'?'按核心 F':'按队友现穿'}}</small>
    </label>
    <div v-if="active" class="team-body" data-testid="team-result" aria-live="polite">
      <p>{{support.trigger}}。仅对照这一项，六盘和强化顺序保持不变。</p>
      <p v-if="!diff">正在读取队友资料…</p>
      <p v-else-if="diff.kind==='pending'" class="team-pending">{{diff.reason}} 暂不计入。</p>
      <template v-else>
        <p v-if="role.status==='review'">主力条件待核对，暂不推算触发后的数值。</p>
        <p v-else-if="diff.kind==='sharpDamage'"><strong>锐化增伤 +{{pct(diff.bonus)}}</strong>，未折算为实际伤害提升。</p>
        <p v-else-if="'active' in diff" class="team-value">
          {{diff.kind==='attack'?'攻击力':diff.kind==='defense'?'防御力':'贯穿力'}}
          <strong>{{number(diff.initial)}} → {{number(diff.active)}}</strong>（+{{number(diff.bonus)}}）
          <span v-if="step&&diff.step!==undefined&&diff.step>diff.active+1e-7">
            {{step.disc.position}} 号升到 +{{step.next}} 后为 {{number(diff.step)}}
          </span>
        </p>
        <p>{{diff.detail}}</p>
        <div v-if="comparison" data-testid="team-choice" class="team-choice">
          <b>{{comparison.heading}}</b>
          <p>{{comparison.first}}，{{comparison.second}}</p>
          <small>{{comparison.reason}}</small>
        </div>
      </template>
      <button v-if="reading?.actorId" type="button" class="wb-link" :disabled="busy"
        @click="$emit('selectAgent',reading.actorId)">查看「{{support.name}}」的六盘</button>
    </div>
  </section>
</template>
<style scoped>
.team-check {font-size:13px;line-height:1.6;overflow-wrap:anywhere;border-top:1px solid var(--line);padding-top:10px}
.team-check label {display:flex;align-items:center;gap:7px;cursor:pointer;font-weight:650;min-height:32px}
.team-check small {font-size:12px;font-weight:450;color:var(--quiet)}
.team-check strong {display:inline-block;font-size:14px;color:var(--brand);font-variant-numeric:tabular-nums}
.team-phases {display:flex;align-items:baseline;flex-wrap:wrap;gap:4px 16px}
.team-choice {overflow-wrap:anywhere;line-height:1.6}
.team-check select {color:inherit;background:var(--paper);padding:4px 8px;border-radius:6px}
.team-check input {accent-color:var(--brand)}
.team-body {display:grid;gap:5px;background:var(--paper);padding:10px 12px;border-radius:9px}
.team-value {font-size:14px}
.team-value span {display:block;font-size:13px}
.team-body button {justify-self:start}
.team-pending {color:var(--warn)}
</style>
