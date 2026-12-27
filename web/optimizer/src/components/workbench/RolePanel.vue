<script setup lang="ts">
import { displayOnly } from '../../workbench/role-goals'
import { metricLabel,metricValue } from '../../workbench/goal-display'
import { engineLevelLabel } from '../../model/engine-level'
import { computed } from 'vue'
import { PropertyType as T } from '../../model/base'
import { enginePending,attackTier,reaches,type Panel } from '../../workbench/role-panel'
import { fufu,fufuBonuses,maxTier,miyabi,nicole } from '../../workbench/role-rules'
import { routes,type Diagnosis } from '../../workbench/role-plan'
import { describe } from '../../workbench/priorities'
import { formatStat,number,setName,type candidates,type Selection } from '../../workbench/inventory'
import type { DriveDisk } from '../../model/drive-disk'

const s=defineModel<Selection>({required:true})
const props=defineProps<{role:Diagnosis;pool:ReturnType<typeof candidates>;busy:boolean}>()
const stats=computed(()=>props.role.stats)
const prev=computed(()=>props.role.before)
const changed=computed(()=>props.role.cards.some((d,i)=>props.pool.equipped[i]?.id!==d.id))
const known=computed(()=>props.pool.equipped.flatMap((d,i)=>d&&props.role.cards[i].id===d.id?[i+1]:[]))
const four=computed(()=>describe(props.role.cards).four)
const when=computed(()=>({
  '33400':'支援角色发动强化特殊技或终结技后生效。',
  '32800':'需要靠快速支援入场叠层。',
  '31600':'连携技或终结技后生效，注意与主力的输出时机对齐。',
} as Record<string,string>)[four.value??''])
const pct=(v:number)=>number(v*100,1)+'%'
const main=(d:DriveDisk)=>formatStat(d.main_stat,d.mainAt(d.level))
const six=computed(()=>props.role.cards[5])
const panels=computed(()=>{
  if(props.role.goal)return props.role.goal.targets.map(({key})=>({
    name:metricLabel(key),k:key,current:metricValue(key,stats.value[key]),
    before:prev.value&&changed.value?metricValue(key,prev.value[key]):'',
  }))
  const rows:[string,keyof Panel,(n:number)=>string][]=
    props.role.id==='1091'?[['攻击力','attack',n=>number(n,0)],['暴击率','crit',pct],['暴伤','critDamage',pct],
      ['穿透率','pen',pct],['冰伤','ice',pct]]:
    [['初始攻击力','attack',n=>number(Math.floor(n*10+1e-7)/10,1)],
      ['暴击率','crit',pct],['冲击力','impact',n=>number(n,1)],['两件套失衡加成','dazeBonus',pct]]
  return rows.map(([name,k,format])=>({name,k,current:format(stats.value[k] as number),
    before:prev.value&&changed.value?format(prev.value[k] as number):''}))
})
const bonuses=computed(()=>fufuBonuses(stats.value.attack,props.role.base.core))
const tier=computed(()=>bonuses.value.tier)
const deficit=computed(()=>Math.max(0,Math.ceil((bonuses.value.nextAttack??0)-stats.value.attack-1e-8)))
const windowCrit=computed(()=>stats.value.windowCrit)
const tentative=computed(()=>enginePending(props.role.base)||!props.role.base.core)
const disabledRoute=(key:string)=>!props.role.alternatives.some(v=>v.route.key===key)
</script>

<template>
  <section class="rp" data-testid="role-panel" :data-role="role.id" :data-status="role.status">
    <div v-if="role.id==='1031'" class="rp-support" data-testid="support-result">
      <div>
        <small>支援四件套</small>
        <b>{{when&&four?setName(four)+' ×4':'仍需补齐'}}</b>
        <p>{{when??'检查手选、可用盘位和队友已带的套装。'}}</p>
      </div>
      <div>
        <small>6 号位 · 按当前等级</small>
        <b>{{six.main_stat===T.ENER_REGEN_?'能量回复 '+main(six):'缺回能主属性'}}</b>
        <p>{{setName(six.game_id)}} +{{six.level}} · {{six.id}}</p>
      </div>
    </div>
    <template v-else>
      <div class="rp-label">
        <b>{{changed&&prev?'原配 → 方案':changed?'参考方案':'现穿'}} · 初始面板</b>
        <small>{{role.base.missingEngineStats?'成长资料缺失，未计音擎':role.base.engineName?role.base.engineName+' · 满级规划':role.base.emptyConfirmed?'已确认未装备':'未计音擎'}}{{role.base.guessed&&role.base.engine?'（暂按同特性试算）':s.previewEngine?'（手选试算）':''}}</small>
      </div>
      <div class="rp-stats">
        <div v-for="r in panels" :key="r.k" :data-stat="r.k">
          <small>{{r.name}}</small><b><span v-if="r.before&&r.before!==r.current">{{r.before}} → </span>{{r.current}}</b>
        </div>
      </div>
    </template>
    <div v-if="role.goal" class="rp-goal" data-testid="goal-detail">
      <b>{{displayOnly(role.id)?'仅展示':role.status==='review'?'核对条件':role.status==='preview'?'手选对照':'选盘依据'}}</b>
      <span v-if="role.base.missingEngineStats||role.provisional">未确认音擎，先核对型号和穿戴。以上数值仅作参考。</span>
      <span v-else-if="role.goal.review">{{role.goal.review}}</span>
      <span v-else>{{role.goal.note}}</span>
      <label class="rp-choice" v-if="role.id==='1581'">
        <input type="checkbox" v-model="s.tripleAnomaly" :disabled="busy">按三异常队计算（默认）
      </label>
      <label class="rp-choice" v-if="['1021','1081'].includes(role.id)">
        <input type="checkbox" v-model="s.defReduction" :disabled="busy">减防队优先物伤，允许降低穿透
      </label>
      <template v-if="role.id==='1241'">
        <label class="rp-choice"><input type="checkbox" v-model="s.extraCrit" :disabled="busy||s.nicoleM6">按额外能力触发期判断</label>
        <label class="rp-choice"><input type="checkbox" v-model="s.nicoleM6" :disabled="busy">额外能力与六影妮可叠满同时生效</label>
      </template>
      <label class="rp-choice" v-if="role.id==='1121'">
        <input type="checkbox" v-model="s.rotationShort" :disabled="busy">回能不足，允许 6 号牺牲防御换回能
      </label>
      <label class="rp-choice" v-if="role.id==='1151'">特殊技基础等级（影画另计）
        <select v-model="s.lucySkill" :disabled="busy" aria-label="露西特殊技基础等级">
          <option :value="undefined">存档{{role.base.specialLevel||'未知，按 12'}}</option>
          <option v-for="n in 12" :key="n" :value="n">{{n}}</option>
        </select>
      </label>
      <label class="rp-choice" v-if="['1111','1131','1151','1171','1271','1281','1421','1481','1211','1311','1451','1491'].includes(role.id)">
        <input type="checkbox" v-model="s.rotationShort" :disabled="busy">实战回能跟不上
      </label>
    </div>
    <p v-if="role.status==='review'&&!role.goal" class="rp-summary">{{role.reason}}</p>
    <p v-if="known.length&&known.length<6&&role.status==='review'">这套方案可沿用已识别的 {{known.join('、')}} 号位。</p>
    <template v-if="role.id==='1091'">
      <p v-if="role.base.entryBonus" data-testid="miyabi-entry">二影「吐纳法」入场加 15 个百分点，暴击率 {{pct(stats.crit)}} → <b>{{pct(stats.entryCrit)}}</b>。{{reaches(stats.entryCrit,miyabi.frostCap)?'入场即达到烈霜积蓄的 80% 转化上限。':''}}</p>
      <p v-else-if="role.base.mindscape===undefined">影画未知，暂未计入二影的 15% 暴击率。可在上方补录。</p>
      <p v-if="stats.branch" data-testid="crit-window">
        折枝剑歌四件 · 冻结或碎冰后 {{miyabi.windowSeconds}} 秒内，暴击率 {{pct(stats.entryCrit)}} → {{pct(windowCrit)}}。
        <template v-if="windowCrit>1+1e-7">有效暴击率 100%，这段时间溢出 {{number((windowCrit-1)*100)}} 个百分点。</template>
        {{reaches(stats.crit,.8)?'初始已达烈霜积蓄效率的 80% 转化上限。':reaches(stats.entryCrit,.8)?'':reaches(windowCrit,.8)?'触发期间达到烈霜积蓄效率的 80% 转化上限，不按全程计算。':'触发后仍低于 80%，可再检查暴击率来源。'}}
      </p>
      <p v-if="stats.branch&&reaches(stats.mastery,miyabi.branchMastery)" data-testid="branch-mastery">异常掌控 {{number(stats.mastery)}}，已达到折枝的 {{miyabi.branchMastery}} 点要求。四件套另加 30% 暴伤，未计入初始面板。</p>
      <p v-if="role.cards[4].main_stat===T.PEN_&&reaches(stats.pen,.32)">现有穿透率 {{pct(stats.pen)}}。队伍减防、招式无视防御和敌方防御都会影响取舍，不必为了冰伤或攻击主属性拆套。</p>
      <label v-if="role.canCompareFifth||s.onlySlot5" class="rp-choice">
        <input v-model="s.onlySlot5" type="checkbox" :disabled="busy" @change="delete s.miyabiRoute">只对比同套 5 号位，固定其余五张现穿盘
      </label>
      <p v-if="s.onlySlot5&&!role.canCompareFifth" class="wb-warning">当前限制下无法保持现穿组合，已暂停同套对比。</p>
      <div class="wb-chips rp-routes" role="group" aria-label="雅的 5 号位路线">
        <button :disabled="busy" :aria-pressed="!s.miyabiRoute" @click="delete s.miyabiRoute">自动判断</button>
        <button v-for="r in routes" :key="r.key" :aria-pressed="s.miyabiRoute===r.key"
          :disabled="busy||disabledRoute(r.key)" @click="s.miyabiRoute=r.key">{{r.name}}</button>
      </div>
      <p v-if="s.miyabiRoute&&disabledRoute(s.miyabiRoute)" class="wb-warning">该路线与固定盘或筛选不符，已按可用范围试配。</p>
      <details class="wb-fold" data-testid="miyabi-routes">
        <summary>对照 5 号位路线<span>保留手选限制</span></summary>
        <div v-for="r in role.alternatives" :key="r.route.key" class="rp-route" :data-route="r.route.key">
          <b>{{r.route.name}} · {{setName(r.cards[4].game_id)}} +{{r.cards[4].level}} · {{r.cards[4].id}}</b>
          <div>攻击 {{number(r.stats.attack,0)}}　暴击率 {{pct(r.stats.crit)}}　暴伤 {{pct(r.stats.critDamage)}}　穿透率 {{pct(r.stats.pen)}}　冰伤 {{pct(r.stats.ice)}}</div>
          <small>{{r.cards.map(d=>d.id).join('、')}}</small>
        </div>
        <p v-if="s.onlySlot5&&role.canCompareFifth">现穿路线取原盘，其余路线只列同套中符合限制的代表盘。此选项仅影响路线对比。</p>
        <p v-else>每条路线列一套六盘，其他盘位和套装可能一起变化。穿透值与穿透率分开计算，未预设敌人防御或队友减防。</p>
      </details>
    </template>
    <template v-else-if="role.id==='1391'">
      <div class="rp-thresholds" data-testid="thresholds">
        <div v-if="stats.needsCrit" :class="{miss:!reaches(stats.crit,fufu.crit)}">
          <b>{{stats.blood?'赤翼夜曲':'山大王'}} · 50% 暴击率</b>
          <div>{{tentative?'资料待核对':role.uncertainCrit?'需要核实入场效果':reaches(stats.crit,fufu.crit)?(stats.blood?'已满足锐化增益条件':'已满足额外暴伤条件'):'初始还差 '+number((fufu.crit-stats.crit)*100,2)+' 个百分点'}}</div>
        </div>
        <div :class="{miss:tier<maxTier}">
          <b>虎啸 · 初始攻击 3,400</b>
          <div>{{tentative?'资料待核对':tier===maxTier?'已到增益上限':tier+' / 6 档，到下一档 '+number(bonuses.nextAttack!)+' 还差约 '+deficit+' 点'}}</div>
        </div>
      </div>
      <p v-if="role.base.entryBonus" data-testid="fufu-entry">一影入场暴击率 {{pct(stats.crit)}} → <b>{{pct(stats.entryCrit)}}</b>。{{role.uncertainCrit?'仅靠一影到 50%，尚不能确认套装必定触发。':'入场加成不计入初始面板。'}}</p>
      <p v-if="!tentative" data-testid="fufu-bonuses">
        <template v-if="changed&&prev">攻击档位 {{attackTier(prev.attack)}} → {{tier}}。</template>
        虎啸生效时全队暴伤 +{{pct(bonuses.roarTotal!)}}，含攻击档位的 {{pct(bonuses.roarExtra)}}。
        3.4 潜能额外冲击力 +{{number(bonuses.potentialImpact)}}，与初始冲击力分开显示。
      </p>
      <p v-if="stats.blood">按锐化队考虑。暴击率达标后，强化特殊技或连携技可让全队锐化伤害提高 8%，持续 {{fufu.bloodSeconds}} 秒。无锐化输出时，可手选山大王四件对比。</p>
      <p v-else-if="stats.king">强化特殊技或连携技让全队暴伤提高 15%，暴击达标再加 15%，持续 {{fufu.kingSeconds}} 秒。</p>
      <label v-if="s.fufuAttackPreview||!tentative&&stats.needsCrit&&prev" class="rp-choice">
        <input v-model="s.fufuAttackPreview" type="checkbox" :disabled="busy">试配攻击优先，允许降低冲击力或失衡加成
      </label>
    </template>
    <template v-if="role.id==='1031'">
      <p data-testid="support-regen">
        {{tentative?'已知属性折算回能':'初始自动回能'}}
        <span v-if="changed&&prev">{{number(prev.energy,3)}} → </span><b>{{number(stats.energy,3)}} 点/秒</b>。
        {{!role.base.engine?'未计音擎。':role.base.guessed||role.base.wrongType?'音擎待核对。':''}}
        <template v-if="role.base.mindscape===6">六影能量场每层给攻击目标的队友加 {{pct(nicole.m6CritPerStack)}} 暴击，最多 {{nicole.m6Stacks}} 层，每层 {{nicole.m6Seconds}} 秒，未按常驻计算。</template>
      </p>
      <label class="rp-choice"><input v-model="s.rotationShort" type="checkbox" :disabled="busy">实战回能跟不上</label>
      <p v-if="role.status==='keep'&&!s.rotationShort&&when&&six.main_stat===T.ENER_REGEN_">支援套能触发、回能够用就停，<b>不用换盘，也不用强化。</b></p>
    </template>
    <template v-if="role.id!=='1031'">
      <p v-if="pool.linkedEngines.length>1" class="wb-warning">原记录有 {{pool.linkedEngines.length}} 把音擎指向该角色。{{role.base.guessed?'尚未指定，仅作试算。':'当前选择仅影响此次试算。'}}</p>
      <p v-if="role.base.wrongType" class="wb-warning">音擎特性不符。{{role.base.engine?'仅计基础与高级属性，请核对实际穿戴。':'未自动计入'+pool.linkedEngines.map(w=>w.name).join('、')+'，请核对实际穿戴。'}}</p>
      <p v-if="pool.spareEngines.length" class="wb-warning">{{role.base.emptyConfirmed?'已按空位计算。':'核对实际穿戴请用上方「核对音擎」。'}}下方仅供试算，不会更改归属。</p>
    </template>
    <div v-if="role.id!=='1031'&&(pool.linkedEngines.length>1||pool.spareEngines.length||role.base.wrongType)" class="rp-options">
      <label v-if="pool.linkedEngines.length>1||pool.spareEngines.length||role.base.wrongType">试算音擎
        <select aria-label="试算音擎" v-model="s.previewEngine" :disabled="busy">
          <option :value="undefined">{{role.base.emptyConfirmed?'已确认未装备':'按存档'}}</option>
          <option v-for="w in pool.linkedEngines" :key="w.id" :value="w.id">{{w.name}} · {{engineLevelLabel(w)}}</option>
          <optgroup v-if="pool.spareEngines.length" label="未标注穿戴 · 仅试算">
            <option v-for="w in pool.spareEngines" :key="w.id" :value="w.id">{{w.name}} · {{engineLevelLabel(w)}} · {{w.id}}</option>
          </optgroup>
        </select>
      </label>
      <small>{{tentative?'数值供核对。':''}}试算不写入存档。</small>
    </div>
  </section>
</template>

<style scoped>
.rp {min-width:0;margin-top:12px;overflow-wrap:anywhere}
.rp-label,.rp-options {display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px}
.rp-label b {font-size:13px}
.rp-stats {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(115px,100%),1fr));gap:6px;margin:6px 0 8px}
.rp-stats>div,.rp-support>div,.rp-thresholds>div {min-width:0;border-radius:9px;background:var(--paper);padding:9px 11px}
.rp-stats b,.rp-support b {display:block;color:var(--brand);font-size:16px;line-height:1.5}
.rp-stats span {font-size:12px;color:var(--quiet);font-weight:500}
.rp-support,.rp-thresholds {display:grid;grid-template-columns:1fr 1fr;gap:10px}
.rp-thresholds>div {font-size:13px;color:var(--brand)}
.rp-thresholds .miss {background:var(--warn-bg);color:var(--warn)}
.rp .rp-summary {color:var(--ink)}
.rp-goal {padding:4px 0 4px 11px;border-left:3px solid var(--brand);font-size:13px;line-height:1.65}
.rp-goal b {margin-right:9px;color:var(--brand)}
.rp-goal .rp-choice {margin:3px 0 0}
.rp-choice {display:flex;align-items:center;gap:7px;min-height:36px;font-size:13px;cursor:pointer}
.rp-choice input {width:16px;height:16px;accent-color:var(--brand);flex:none}
.rp-routes {margin:10px 0 0}
.rp-options {justify-content:flex-start;font-size:12px;color:var(--quiet);margin-top:11px;gap:9px;align-items:center}
.rp-options select {font-size:13px;padding:5px 6px;margin-left:4px}
.rp-options label {max-width:100%}
.rp-route {padding:9px 0;font-size:13px;border-bottom:1px solid var(--line)}
.rp-route:last-of-type {border:0}
@media(max-width:570px){.rp-support,.rp-thresholds{grid-template-columns:1fr;gap:6px}.rp-options label{display:grid;width:100%;grid-template-columns:86px minmax(0,1fr);align-items:center}.rp-stats{grid-template-columns:1fr 1fr}}
</style>
