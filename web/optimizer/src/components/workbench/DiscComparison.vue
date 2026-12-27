<script setup lang="ts">
import { computed } from 'vue'
import { getPropertyCnName, type PropertyType } from '../../model/base'
import type { DriveDisk } from '../../model/drive-disk'
import { iconService } from '../../services/icon.service'
import { discId,discSource,formatStat,label,setName,type candidates,type Inventory } from '../../workbench/inventory'
import type { Suggestion } from '../../workbench/suggest'

const props=defineProps<{
  slot:number
  advice:Suggestion
  inventory:Inventory
  pool:ReturnType<typeof candidates>
}>()
const before=computed(()=>props.pool.equipped[props.slot-1])
const after=computed(()=>props.advice.cards![props.slot-1])
const same=computed(()=>before.value?.id===after.value.id)
const status=computed(()=>props.advice.diagnosis?.status)
const preview=computed(()=>status.value==='review'||status.value==='preview')
const tradeoff=computed(()=>props.advice.mainTradeoffs.length>0)
const action=computed(()=>same.value?'沿用现穿':preview.value||tradeoff.value?'候选盘':!before.value?'补位候选':'推荐换入')
const columns=computed(()=>[
  {title:'当前穿戴',disc:before.value,source:props.advice.guide?.name||'当前角色'},
  {title:action.value,disc:after.value,source:same.value?'无需更换':discSource(after.value,props.inventory)},
])
const mainName=(d:DriveDisk)=>getPropertyCnName(d.main_stat).replace(/%$/,'')
const mainValue=(d:DriveDisk)=>formatStat(d.main_stat,d.mainAt(d.level))
const delta=(key:PropertyType,value:number)=>Math.abs(value)<1e-7?'持平':
  (value>0?'+':'−')+formatStat(key,Math.abs(value))
const mainChange=computed(()=>{
  const a=before.value,b=after.value
  if(!a)return '—'
  if(a.main_stat!==b.main_stat)return '属性不同'
  return delta(b.main_stat,b.mainAt(b.level)-a.mainAt(a.level))
})
// Only match substats with other substats, including in the multi-slot totals.
const subs=(d?:DriveDisk)=>new Map(d?.getSubStatsWithRolls().map(s=>[s.prop,s]))
const rows=computed(()=>{
  const old=subs(before.value),next=subs(after.value)
  const keys=new Set([...old.keys(),...next.keys()])
  return [...keys].map(key=>{
    const a=old.get(key),b=next.get(key)
    const diff=(b?.value??0)-(a?.value??0)
    return {key,cells:[a,b],
      change:before.value?delta(key,diff):'—',diff,
      active:props.advice.active.includes(key)}
  }).sort((a,b)=>Number(b.active)-Number(a.active))
})
const group=computed(()=>{
  if(preview.value||same.value||!before.value)return
  const discs=props.advice.swaps.find(g=>g.discs.some(d=>d.id===after.value.id))?.discs
  if(!discs||discs.length<2)return
  const sum=new Map<PropertyType,number>()
  const mains:string[]=[]
  for(const d of discs){
    const worn=props.pool.equipped[d.position-1]
    if(!worn)return
    if(worn.main_stat!==d.main_stat||worn.mainAt(worn.level)!==d.mainAt(d.level)){
      mains.push(d.position+' 号 · '+label(worn.main_stat)+' '+mainValue(worn)+' → '+label(d.main_stat)+' '+mainValue(d))
    }
    for(const {prop,value} of worn.getSubStatsWithRolls())sum.set(prop,(sum.get(prop)??0)-value)
    for(const {prop,value} of d.getSubStatsWithRolls())sum.set(prop,(sum.get(prop)??0)+value)
  }
  const changes=[...sum].filter(([,v])=>Math.abs(v)>1e-7)
    .map(([k,v])=>({text:label(k)+' '+delta(k,v),active:props.advice.active.includes(k),up:v>0}))
    .sort((a,b)=>Number(b.active)-Number(a.active)||Number(b.up)-Number(a.up))
  return {slots:discs.map(d=>d.position).join('、'),mains,changes}
})
</script>

<template>
  <section class="compare" data-testid="disc-compare" :aria-label="slot+' 号位同位对比'">
    <header>
      <b>{{slot}} 号位 · {{same?'保留这张盘':preview||tradeoff?'仅供对比':before?'现穿与推荐':'先核对空位'}}</b>
      <small v-if="!before">未确认原盘，暂不计算差值</small>
      <small><span class="effective">有效副词条</span> · 强化次数不含初始词条</small>
    </header>
    <table>
      <thead>
        <tr>
          <th scope="col">驱动盘</th>
          <th v-for="({title,disc,source},i) in columns" :key="i" scope="col" :class="{target:i&&!same}">
            <span>{{title}}</span>
            <template v-if="disc">
              <div class="identity">
                <img v-if="iconService.getEquipmentIconById(disc.game_id)" :src="iconService.getEquipmentIconById(disc.game_id)" alt="" width="30" height="30">
                <b>{{setName(disc.game_id)}}</b>
              </div>
              <div class="code">{{discId(disc.id)}} · Lv.{{disc.level}}</div>
              <small v-if="source||disc.locked">{{[source,disc.locked?'已锁定':''].filter(Boolean).join(' · ')}}</small>
            </template>
            <div v-else>{{pool.uncertainSlots.includes(slot)?'穿戴冲突':'未识别'}}</div>
          </th>
          <th scope="col">变化</th>
        </tr>
      </thead>
      <tbody class="mains" data-testid="compare-main">
        <tr>
          <th scope="row">主词条</th>
          <td v-for="({disc},i) in columns" :key="i" :class="{target:i&&!same}">
            <template v-if="disc">
              <span>{{mainName(disc)}}</span> <strong>{{mainValue(disc)}}</strong>
            </template>
            <template v-else>—</template>
          </td>
          <td :class="mainChange.startsWith('+')?'up':mainChange.startsWith('−')?'down':'flat'">{{mainChange}}</td>
        </tr>
      </tbody>
      <tbody v-if="rows.length" data-testid="compare-subs">
        <tr class="sub-heading">
          <th scope="col">副词条</th>
          <th v-for="({title},i) in columns" :key="i" scope="col">{{title}}</th>
          <th scope="col">副词条变化</th>
        </tr>
        <tr v-for="row in rows" :key="row.key">
          <th scope="row"><span :class="{effective:row.active}">{{label(row.key)}}</span></th>
          <td v-for="(cell,i) in row.cells" :key="i" :class="{target:i&&!same}">
            <template v-if="cell">
              {{formatStat(row.key,cell.value)}}
              <small class="rolls" :class="{initial:!cell.rolls}"
                :aria-label="'强化'+cell.rolls+'次'">{{cell.rolls}}次</small>
            </template>
            <template v-else>—</template>
          </td>
          <td :class="!before||row.change==='持平'?'flat':row.diff>0?'up':'down'">{{row.change}}</td>
        </tr>
      </tbody>
    </table>
    <footer v-if="group" data-testid="swap-total">
      <div><b>{{group.slots}} 号位{{tradeoff?'组合对比':'一起换'}}</b><small>不含套装效果</small></div>
      <div><strong>主词条</strong><span v-for="line in group.mains" :key="line">{{line}}</span>
        <span v-if="!group.mains.length">不变</span></div>
      <div><strong>副词条合计</strong>
        <span v-for="item in group.changes" :key="item.text" :class="item.active?(item.up?'up':'down'):'flat'">{{item.text}}</span>
        <span v-if="!group.changes.length">不变</span></div>
    </footer>
  </section>
</template>

<style scoped>
.compare {background:var(--paper);border:1px solid var(--line);border-radius:10px;margin-top:10px;padding:12px 16px;color:var(--ink)}
header,footer div,.identity {display:flex;align-items:center;flex-wrap:wrap;gap:5px 10px}
header {justify-content:space-between;margin-bottom:8px;font-size:15px}
small,.flat,thead th {color:var(--quiet);font-size:12px;font-weight:500}
table {table-layout:fixed;width:100%;font-variant-numeric:tabular-nums;border-collapse:collapse;font-size:14px}
th,td {padding:5px 6px;text-align:center;overflow-wrap:anywhere}
thead th:first-child,thead th:last-child {width:19%}
th:first-child {text-align:left}
th:last-child,td:last-child {text-align:right}
thead th {vertical-align:bottom;padding-bottom:9px}
.identity {justify-content:center;color:var(--ink);font-size:15px;gap:4px;margin:3px 0}
.code {color:var(--ink);font-size:13px;font-weight:600}
tbody th,td {border-top:1px solid var(--line);font-weight:500}
.mains tr {background:var(--sub)}
.mains th,.mains td {padding-block:13px;border-bottom:1px solid var(--line)}
.mains th,.sub-heading th:first-child {font-weight:750}
.mains strong {display:inline-block;font-size:17px;white-space:nowrap}
.sub-heading th {border:0;padding-block:20px 8px}
.sub-heading th:not(:first-child) {color:var(--quiet);font-size:12px}
td small {font-size:11px;margin-right:4px}
.rolls {display:inline-block;white-space:nowrap;margin:0 0 0 5px;padding:1px 5px;border-radius:4px;
  background:var(--sub);color:var(--ink);font-weight:650;vertical-align:1px}
.rolls.initial {color:var(--quiet);background:transparent;font-weight:450}
.target {background:color-mix(in srgb,var(--wash) 55%,transparent);font-weight:700}
thead .target,.up,footer b {color:var(--brand);font-weight:700}
.down {color:var(--warn);font-weight:700}
.effective {background:#ffedaa;color:#674600;border-radius:4px;padding:1px 4px;font-weight:650}
footer {border-top:1px solid var(--line);margin-top:4px;padding-top:10px;font-size:13px}
footer div+div {margin-top:6px}
footer strong {min-width:5em}
footer small {margin-left:auto}
@media(max-width:650px){
  .compare {padding:10px 7px}
  table,.code,.identity {font-size:12px}
  .identity img {width:21px;height:21px}
  .mains strong {display:block;font-size:15px}
  .mains th,.mains td {padding-block:10px}
  .sub-heading th:not(:first-child) {font-size:11px}
  th,td {padding:5px 1px}
  thead th:first-child,thead th:last-child {width:21%}
  td small {margin-right:1px}
  .rolls {padding:0 2px;margin-left:2px;vertical-align:0}
  .effective {padding:1px 2px}
  small,thead th,.flat {font-size:11px}
}
</style>
