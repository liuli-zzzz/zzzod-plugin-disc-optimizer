import { computed,ref,shallowRef,watch,onBeforeUnmount,toRaw } from 'vue'
import { useSaveStore } from '../stores/save.store'
import { candidates,type Inventory,type Selection } from './inventory'
import { priorClaims,type Claims } from './ownership'
import { hasRole,roleBase,type RoleBase } from './role-panel'
import { displayOnly } from './role-goals'
import { suggest } from './suggest'

// Keep the last character and filters only for this in-memory save. Imports,
// account changes and a reload cannot pick up a different inventory's draft.
const focus=new WeakMap<object,{id:string;selection?:Selection;manualDraft?:Selection}>()

/** Both tabs use the same evidence, gear restrictions, role model and upgrade order. */
export function useDiscPlan() {
  const store=useSaveStore()
  const demo=shallowRef<Inventory>()
  const evidence=shallowRef<Claims>()
  const checking=ref(false)
  const claimWarning=ref('')
  watch(()=>store.currentRawSave,async (raw,_,invalidate)=>{
    evidence.value=undefined
    claimWarning.value=''
    checking.value=false
    const name=store.currentSaveName
    if(!raw||!name)return
    let live=true
    invalidate(()=>{live=false})
    checking.value=true
    try{
      const input=await store.getImportRecord(name,'input')
      if(live)evidence.value=priorClaims(toRaw(raw),input)
    }catch{
      if(live)claimWarning.value='无法对照上次导入原件。旧档的穿戴冲突可能未识别，请重新预览扫描文件。'
    }finally{
      if(live)checking.value=false
    }
  },{immediate:true})
  const inventory=computed<Inventory>(()=>demo.value??({
    agents:store.agents,discs:store.driveDisks,weapons:store.wengines,raw:store.currentRawSave?.characters??[],
    priorClaims:evidence.value,
  } as unknown as Inventory))
  const saveName=store.currentSaveName
  const source=store.currentRawSave
  const last=source?focus.get(source):undefined
  const manualDraft=shallowRef<Selection>()
  const actorId=ref(last?.id??'')
  const actor=computed(()=>inventory.value.agents.find(a=>a.id===actorId.value)??inventory.value.agents[0])
  const engine=computed(()=>inventory.value.weapons.find(w=>w.id===actor.value?.equipped_wengine))
  const s=ref<Selection>()
  const pool=computed(()=>actor.value&&s.value?candidates(inventory.value,actor.value,s.value):undefined)
  const mode=ref<'plan'|'quick'|'exact'>('plan')
  const subject=shallowRef<RoleBase>()
  const subjectFor=shallowRef<typeof actor.value>()
  const subjectError=ref('')
  const retry=ref(0)
  const special=computed(()=>actor.value&&(displayOnly(actor.value.game_id)||
    mode.value==='plan'&&hasRole(actor.value.game_id)))
  const advice=computed(()=>{
    if(!actor.value||!s.value||!pool.value||(!demo.value&&checking.value)||special.value&&(!subject.value||subjectFor.value!==actor.value))return
    return suggest(actor.value,s.value,pool.value,
      Array.isArray(inventory.value.raw.find(r=>r.id===actor.value.id)?.effectiveStats),
      special.value?subject.value:undefined)
  })
  // A slow detail load must never place the previous actor's weapon or stats
  // on the newly selected character. Filter changes don't reload the panel.
  watch([actor,special,checking,retry,()=>s.value?.previewCore,()=>s.value?.previewEngine,
    ()=>pool.value?.linkedEngines.map(w=>w.id).join('|'),
    ()=>pool.value?.spareEngines.map(w=>w.id).join('|')],async(_,__,invalidate)=>{
    subject.value=undefined
    subjectFor.value=undefined
    subjectError.value=''
    if(!special.value||!s.value||!pool.value||checking.value&&!demo.value)return
    let live=true
    invalidate(()=>{live=false})
    try {
      const base=await roleBase(toRaw(actor.value),pool.value.linkedEngines.map(w=>toRaw(w)),s.value,
        pool.value.spareEngines.map(w=>toRaw(w)))
      if(live){
        subjectFor.value=actor.value
        subject.value=base
      }
    }catch(e){
      if(live)subjectError.value='无法读取角色或音擎面板，暂不建议换盘。'+String(e)
    }
  },{immediate:true,flush:'post'})
  function resume() {
    if(last?.id===actor.value?.id && last?.selection){
      s.value=last.selection
      manualDraft.value=last.manualDraft
    }
  }

  onBeforeUnmount(()=>{
    if(!demo.value&&store.currentRawSave&&actor.value&&store.currentSaveName===saveName){
      focus.set(store.currentRawSave,{id:actor.value.id,manualDraft:s.value?.grace?manualDraft.value:undefined,
        selection:mode.value==='plan'&&s.value ? JSON.parse(JSON.stringify(s.value)) : undefined})
    }
  })
  return {demo,evidence,checking,claimWarning,inventory,actorId,actor,engine,s,pool,mode,subjectError,retry,advice,resume,manualDraft}
}
