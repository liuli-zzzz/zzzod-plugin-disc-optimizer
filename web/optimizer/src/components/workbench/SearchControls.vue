<script setup lang="ts">
import { computed,ref } from 'vue'
import { flexible,slots,mainOptions,subOptions,label,discName,setName,number } from '../../workbench/inventory'
import type { Selection,candidates } from '../../workbench/inventory'
import { triggers,type SetWindow } from '../../optimizer/core/set-rules'
import type { PropertyType } from '../../model/base'

const s=defineModel<Selection>({required:true})
const props=defineProps<{pool:ReturnType<typeof candidates>;sets:string[];demo:boolean;busy:boolean;review:boolean}>()
defineEmits<{save:[];restore:[]}>()
const pinMenu=ref(false)
function showPins(event:Event) { pinMenu.value=(event.currentTarget as HTMLDetailsElement).open }
const fourAllowed=computed(()=>s.value.pattern==='any'||s.value.pattern==='fourTwo')
const windows=computed(()=>props.sets.filter(id=>{
  if(s.value.grace && (id==='32400'||id==='31800'))return false
  const trigger=triggers[id]
  return trigger && (trigger.first||trigger.second) &&
    (s.value.four===id || props.pool.selected.filter(row=>row.some(d=>d.game_id===id)).length>=4)
}))
const subs=computed(()=>[...new Set([...subOptions,...s.value.effective])])
const excluded=computed(()=>Object.entries(props.pool.reasons).map(([reason,n])=>reason+' '+n).join(' · '))
function toggle<T>(array:T[],value:T) {
  const i=array.indexOf(value)
  if(i===-1)array.push(value)
  else array.splice(i,1)
}
function change(id:string,key:keyof SetWindow,e:Event) {
  const input=e.target as HTMLInputElement
  s.value.windows[id]={...s.value.windows[id],[key]:key==='stacks'?Number(input.value):input.checked}
}
function flag(e:Event) {return (e.target as HTMLSelectElement).value}
function clearMains(slot:number){s.value.mains[slot]=[] as PropertyType[]}
</script>
<template>
  <aside class="wb-box wb-controls" aria-label="筛选条件">
    <div class="wb-row">
      <h2>筛选条件</h2>
      <button class="wb-link" @click="$emit('restore')" :disabled="busy">还原手选</button>
    </div>
    <slot name="recommendation"/>
    <fieldset :disabled="busy" class="wb-stack">
      <div v-if="review&&!s.grace" class="wb-field">
        <span>比较目标</span>
        <select aria-label="比较目标" v-model="s.objective">
          <option value="damage">{{s.sharp?'锐化伤害期望':'直伤期望'}}</option>
          <option value="atk">攻击力面板</option>
          <option value="def">防御力面板</option>
          <option value="hp">生命值面板</option>
        </select>
      </div>
      <slot v-if="review" name="mechanic"/>
      <div class="wb-two">
        <label class="wb-field">套装结构
          <select v-model="s.pattern" aria-label="套装结构">
            <option value="any">不限，含散件</option>
            <option value="fourTwo">4 + 2</option>
            <option value="threePairs">2 + 2 + 2</option>
            <option value="noFour">不含四件套</option>
          </select>
        </label>
        <label class="wb-field" v-if="fourAllowed">四件套
          <select v-model="s.four" aria-label="四件套">
            <option value="">不限</option>
            <option v-for="id in sets" :key="id" :value="id">{{ setName(id) }}</option>
          </select>
        </label>
      </div>
      <details class="wb-fold" v-if="sets.length">
        <summary>备选两件套 <span>{{s.pairs.length?s.pairs.map(setName).join('、'):'不限'}}</span></summary>
        <div class="wb-fold-body"><p>至少满足其中一对，和四件套分开计数。</p>
          <div class="wb-chips">
            <button v-for="id in sets" :key="id" :aria-pressed="s.pairs.includes(id)" @click="toggle(s.pairs,id)">{{ setName(id) }}</button>
          </div>
        </div>
      </details>
      <div class="wb-field" v-for="slot in flexible" :key="slot">
        <div class="wb-row"><span>{{slot}} 号主属性</span>
          <button class="wb-link" :disabled="!s.mains[slot].length" @click="clearMains(slot)">{{s.mains[slot].length?'清除':'不限'}}</button>
        </div>
        <div class="wb-chips">
          <button v-for="p in mainOptions[slot]" :key="p" :aria-label="slot+'号主属性 '+label(p)"
           :aria-pressed="s.mains[slot].includes(p)" @click="toggle(s.mains[slot],p)">{{ label(p) }}</button>
        </div>
      </div>
      <details class="wb-fold" v-if="review && windows.length && fourAllowed">
        <summary>四件套触发条件 <span>{{Object.values(s.windows).filter(w=>w.active||w.secondary||w.stacks).length}} 套已设</span></summary>
        <div class="wb-fold-body" v-for="id in windows" :key="id">
          <b>{{setName(id)}}</b>
          <label v-if="triggers[id].stacks" class="wb-row">{{triggers[id].first}}
            <select :aria-label="setName(id)+'层数'" :value="s.windows[id]?.stacks??0" @change="change(id,'stacks',$event)">
              <option v-for="i in (triggers[id].stacks??0)+1" :value="i-1" :key="i">{{i-1}} 层</option>
            </select>
          </label>
          <label v-else-if="triggers[id].first" class="wb-check">
            <input type="checkbox" :aria-label="setName(id)+'触发'" :checked="s.windows[id]?.active" @change="change(id,'active',$event)"/>
            {{triggers[id].first}}
          </label>
          <label class="wb-check" v-if="triggers[id].second">
            <input type="checkbox" :checked="s.windows[id]?.secondary" @change="change(id,'secondary',$event)"/>
            {{triggers[id].second}}
          </label>
        </div>
      </details>
      <details class="wb-fold" @toggle="showPins">
        <summary>固定盘位 <span>{{Object.values(s.pinned).filter(Boolean).length}} / 6</span></summary>
        <div class="wb-fold-body" v-if="pinMenu">
          <label class="wb-pin" v-for="slot in slots" :key="slot">
            {{slot}}
            <select :aria-label="slot+' 号固定盘'" :value="s.pinned[slot]||''" @change="s.pinned[slot]=flag($event)">
              <option value="">自由替换</option>
              <option v-if="s.pinned[slot] && !pool.available[slot-1].some(d=>d.id===s.pinned[slot])" :value="s.pinned[slot]">不可用 · {{s.pinned[slot]}}</option>
              <option v-for="d in pool.available[slot-1]" :key="d.id" :value="d.id">{{discName(d)}} · {{d.id}}</option>
            </select>
          </label>
        </div>
      </details>
      <details class="wb-fold">
        <summary>手选词条 <span>{{s.effective.map(label).join('、')||'空'}}</span></summary>
        <div class="wb-fold-body"><p>自动搭配优先使用手选的副词条。关注的主属性可在上方限定。未点亮的盘仍会参与比较。</p>
          <div class="wb-chips">
            <button v-for="p in subs" :key="p" :aria-pressed="s.effective.includes(p)" @click="toggle(s.effective,p)">{{label(p)}}</button>
          </div>
        </div>
      </details>
      <details class="wb-fold" v-if="review && s.objective==='damage'">
        <summary>伤害条件 <span>{{number(s.enemyDef)}} 防 · {{s.resistance}}% 抗</span></summary>
        <div class="wb-fold-body">
          <slot name="attack">
            <div class="wb-two">
              <label class="wb-field">招式标签<select v-model="s.tag" aria-label="招式标签">
                <option value="">无标签</option><option value="normal">普通攻击</option><option value="dash">冲刺攻击</option>
                <option value="special">特殊技</option><option value="enhanced">强化特殊技</option>
                <option value="assist">支援技</option><option value="chain">连携技</option>
                <option value="ultimate">终结技</option><option value="dodge">闪避反击</option><option value="additional">追加攻击</option>
              </select></label>
              <label class="wb-field">倍率 %<input type="number" v-model.number="s.ratio" min="0.01" step="0.1"/></label>
            </div>
          </slot>
          <div class="wb-two">
            <label class="wb-field">敌人防御力<input type="number" v-model.number="s.enemyDef" min="0" step="0.1"/></label>
            <label class="wb-field">对应抗性 %<input type="number" v-model.number="s.resistance" min="-100" max="100"/></label>
          </div>
          <label class="wb-check"><input type="checkbox" v-model="s.stunned"/> 敌人已失衡</label>
          <label class="wb-field" v-if="s.stunned">失衡倍率 %<input type="number" min="100" max="500" v-model.number="s.vulnerability"/></label>
        </div>
      </details>
      <div class="wb-row">
        <label for="min-lv">最低强化等级</label>
        <select id="min-lv" v-model.number="s.minLevel">
          <option v-for="n in [0,3,6,9,12,15]" :key="n" :value="n">{{n?'+'+n:'全部'}}</option>
        </select>
      </div>
      <label class="wb-check"><input type="checkbox" v-model="s.otherOwners"/>纳入其他角色正在穿的盘</label>
      <p v-if="excluded" class="wb-muted">已排除 {{excluded}}</p>
      <button v-if="!demo&&!s.grace" class="wb-btn secondary" @click="$emit('save')"><i aria-hidden="true" class="ri-save-3-line"></i> 保存手选</button>
      <p class="wb-muted" v-if="!demo&&!s.grace">只保存套装、词条、主属性和固定盘位，保留原装备。</p>
    </fieldset>
  </aside>
</template>
