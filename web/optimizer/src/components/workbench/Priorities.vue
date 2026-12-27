<script setup lang="ts">
import { displayOnly } from '../../workbench/role-goals'
import { gains } from '../../workbench/goal-display'
import { computed } from 'vue'
import { Rarity } from '../../model/base'
import { discId,formatStat,label,number,setName } from '../../workbench/inventory'
import type { Suggestion } from '../../workbench/suggest'
import type { DriveDisk } from '../../model/drive-disk'

const props=defineProps<{advice:Suggestion}>()
const first=computed(()=>props.advice.swaps[0])
const steps=computed(()=>props.advice.upgrades?.steps??[])
const next=computed(()=>steps.value[0])
const trial=computed(()=>props.advice.trials[0])
const role=computed(()=>props.advice.diagnosis)
const slotNos=(discs:DriveDisk[])=>discs.map(d=>d.position).join('、')+' 号位'
</script>
<template>
  <div class="wb-decisions" data-testid="priorities">
    <div data-testid="swap-first">
      <small>{{role||advice.mainTradeoffs.length?'现在要换吗':'现在穿 · 换盘顺序'}}</small>
      <template v-if="role?.status==='fill'">
        <b>{{role.unknownSlots.length===6?'未识别穿戴 · 起步方案':'可补 '+role.unknownSlots.join('、')+' 号位'}}</b>
        <span>仅当这些位置确实空着时使用。{{role.unknownSlots.length<6?'已识别的盘全部保留。':''}}</span>
      </template>
      <template v-else-if="role?.status==='review'">
        <b>{{displayOnly(role.id)?'仅展示面板':role.unknownSlots.length?'先核对穿戴':role.provisional?'核对实际音擎':role.id==='1581'?'确认队伍条件':'先核对面板'}}</b>
        <span v-if="role.unknownSlots.length">{{role.unknownSlots.join('、')}} 号位未确认。下方列出可用方案，不代表这些位置必须换。</span>
        <span v-else>{{role.why}}</span>
      </template>
      <template v-else-if="role?.status==='preview'">
        <b>仅供对比，先不换盘</b>
        <span>{{role.why}}</span>
      </template>
      <template v-else-if="advice.mainTradeoffs.length">
        <b>主词条有取舍，先不换</b>
        <span v-for="{worn,disc} in advice.mainTradeoffs" :key="disc.id">{{disc.position}} 号位 · {{label(worn.main_stat)}} {{formatStat(worn.main_stat,worn.mainAt(worn.level))}} → {{label(disc.main_stat)}} {{formatStat(disc.main_stat,disc.mainAt(disc.level))}}</span>
        <span>当前只比较词条偏好，未核算换主词条的伤害收益。</span>
      </template>
      <template v-else-if="first">
        <b>先换 {{slotNos(first.discs)}}{{first.discs.length>1?' · 一起换':''}}</b>
        <span class="wb-swap-ids">{{first.discs.map(d=>d.id).join('、')}}</span>
        <span v-if="role?.carry">{{role.carry.window}}时，整套比较指数 +{{number(role.carry.percent,2)}}%。常态不降。</span>
        <span v-else-if="role?.goal&&role.before">{{gains(role.goal,role.before,role.stats)}}</span>
        <span v-else>{{role?role.why:first.reason+(first.discs.length>1?'，这几张一起换。':'。')}}</span>
        <span v-if="role?.id==='1121'&&role.before&&role.stats.defense<role.before.defense">按手选优先回能，防御 {{number(role.before.defense)}} → {{number(role.stats.defense)}}，护盾随之降低。</span>
        <span v-for="group in advice.swaps.slice(1)" :key="group.discs[0].id">
          再换 {{slotNos(group.discs)}} · {{group.reason}}</span>
      </template>
      <template v-else><b>{{role?'不用换盘':'保留现穿'}}</b><span>{{role?.why??'按当前偏好，暂时不用换盘。'}}</span></template>
    </div>
    <div data-testid="upgrade-first">
      <small>{{role?'值得强化吗':'下一步 · 强化优先级'}}</small>
      <template v-if="advice.mainTradeoffs.length">
        <b>先不强化</b>
        <span>仅作词条对比，暂时保留材料。</span>
      </template>
      <template v-else-if="next">
        <b>{{role?.status==='change'?'换完再升':'先升'}} {{next.disc.position}} 号 · +{{next.disc.level}} → +{{next.next}}</b>
        <span>{{setName(next.disc.game_id)}} · {{next.disc.id}} · {{next.current?'方案内':'备选，强化后复查'}}</span>
        <span v-if="role?.id==='1031'" data-testid="support-step">
          自动回能约 {{number(role.stats.energy,3)}} → {{number(role.upgrades.steps[0].updated.energy,3)}} 点/秒。只升一档，循环够用就停。
        </span>
        <span v-else-if="role?.goal" data-testid="next-gain">{{gains(role.goal,role.stats,role.upgrades.steps[0].updated)}}。升一档后复查。</span>
        <span v-else>{{label(next.disc.main_stat)}}{{next.disc.rarity===Rarity.S?
          '约 '+formatStat(next.disc.main_stat,next.from)+' → '+formatStat(next.disc.main_stat,next.to):
          '会提高，低品级盘仅作过渡'}} · 已有 {{next.useful}} 种有效副词条</span>
      </template>
      <template v-else-if="trial">
        <b class="wb-trial">{{trial.margin?'可试升':'高风险备选'}} {{trial.disc.position}} 号 · {{discId(trial.disc.id)}} · +{{trial.disc.level}} → +{{trial.next}}</b>
        <span>{{setName(trial.disc.game_id)}} · 主属性{{label(trial.disc.main_stat)}} · {{trial.watch}}</span>
        <span>{{trial.target}}。先留原盘。</span>
      </template>
      <template v-else>
        <b>{{role?.status==='fill'||role?.status==='review'||role?.status==='preview'||role?.status==='change'?'先不强化':role?.upgrades.findFirst?(role.upgrades.needProficiency?'先找精通盘':role.goal?.needImpact?'先找冲击盘':'先检查回能'):role?'不用强化':'暂不用强化'}}</b>
        <span>{{role?.upgrades.reason??(advice.missingMains.length?'优先换合适的主属性，暂留材料。':
          '当前方案里值得提升的主属性已满，未找到只靠主属性成长就更好的搭配。')}}</span>
      </template>
      <span v-if="role?.upgrades.checked&&!trial" data-testid="spare-check">另检查了 {{role.upgrades.checked}} 张同套 S 级备选，只计升到下一档的主属性。</span>
    </div>
    <details class="wb-fold" v-if="advice.trials.length" data-testid="trial-list">
      <summary>仓库试升 · {{advice.trials.length}} 张<span>{{advice.trials.filter(t=>!t.margin).length}} 张高风险 · 每次只升一档</span></summary>
      <div class="wb-fold-body">
        <p>只列同套、同位置、同主词条的空闲 S 级盘。× 数量含初始词条。高风险盘需要剩余可用强化全部命中，材料紧张时跳过。试升潜力不计入当前换盘收益。</p>
        <div v-for="(row,i) in advice.trials" :key="row.disc.id" class="wb-step" :data-trial-id="row.disc.id">
          <span class="wb-slot">{{i+1}}</span>
          <div>
            <b>{{row.disc.position}} 号 · {{setName(row.disc.game_id)}} {{discId(row.disc.id)}} · {{label(row.disc.main_stat)}} · +{{row.disc.level}} → +{{row.next}}</b>
            <span>{{row.reason}} · {{row.watch}} · {{row.margin?'':'高风险 · '}}{{row.target}}</span>
          </div>
        </div>
      </div>
    </details>
    <details class="wb-fold" v-if="next" data-testid="upgrade-list">
      <summary>强化顺序与理由<span>每到一个节点重新看词条</span></summary>
      <div class="wb-fold-body">
        <div v-for="(row,i) in steps" :key="row.disc.id" class="wb-step" :data-upgrade-id="row.disc.id">
          <span class="wb-slot">{{i+1}}</span>
          <div><b>{{row.disc.position}} 号 · {{setName(row.disc.game_id)}} · {{label(row.disc.main_stat)}} · +{{row.disc.level}} → +{{row.next}}</b>
            <span>{{row.disc.id}} · {{row.current?'当前方案':'待培养'}} · {{Rarity[row.disc.rarity]}} 级<template v-if="role?.id!=='1031'"> · 已有 {{row.useful}} 种有效副词条</template></span></div>
        </div>
        <p v-if="role">{{role.id==='1391'?'下一档能补足暴击条件或提高初始攻击档位。':'下一档可提高关键主属性。'}}强化后按实际词条再判断，不预支满级收益。</p>
        <p v-else>在培养方案中按下一档的主属性增量排序。同分优先方案内的盘，再看主属性偏好和剩余成长。只建议先升到下一次副词条变化，实际结果变化后请更新仓库重看。</p>
        <p v-if="role&&!next.current">先保留原盘。备选盘到达建议等级后，再复查这一位。</p>
        <p v-else-if="advice.upgrades?.changing.length">待培养方案涉及 {{slotNos(advice.upgrades.changing)}}。到达建议等级后请重算，单张可能还不能替换。整组备选为{{advice.upgrades.changing.map(d=>d.id).join('、')}}。</p>
        <p>不预判下一条副属性，也不比较材料消耗。这里只给选盘和升级建议。</p>
      </div>
    </details>
  </div>
</template>
