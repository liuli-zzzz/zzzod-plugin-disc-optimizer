import type { SaveDataZod, ZodDiscData, ZodWengineData } from '../model/save-data-zod'
import { saveDataService } from '../services/save-data.service'

export type Claims={discs:Map<string,string>;weapons:Map<string,string>}

export type EngineEdit = string | {kind:'empty'|'unknown'}

/** Never transfer a teammate's item, including one known only from a prior
 * import. A missing location is selectable only with no other ownership evidence. */
export function engineOptions(save:SaveDataZod,id:string,prior?:Claims) {
  const actor=save.characters.find(c=>c.id===id)
  const linked:ZodWengineData[]=[], free:ZodWengineData[]=[]
  if(!actor)return {linked,free}
  const taken=new Set(save.characters.filter(c=>c!==actor).map(c=>c.equippedWengine))
  for(const w of save.wengines){
    if(taken.has(w.id))continue
    const evidence=w.ownerRecognition
    const candidate=evidence?.candidate
    const previous=prior?.weapons.get(w.id)
    const claims=[w.location,candidate,previous].filter(Boolean)
    if(claims.some(owner=>owner!==id&&owner!==actor.key))continue
    if(w.ownerUncertain&&(!candidate||!['conflict','withheld'].includes(evidence?.state??'')))continue
    if(claims.length||actor.equippedWengine===w.id)linked.push(w)
    else if(!w.ownerUncertain&&(!evidence||evidence.state==='empty'))free.push(w)
  }
  return {linked,free}
}

export function disputedEngines(save:SaveDataZod,id:string,prior?:Claims) {
  const {linked}=engineOptions(save,id,prior)
  return linked.length>1?linked:[]
}

/** Recheck the raw draft at commit time. Only a manual correction of a
 * previously unclaimed row can return it to that pool. Keep conflicting
 * records isolated and available for another explicit choice. */
export function confirmEngine(save:SaveDataZod,id:string,edit:EngineEdit,prior?:Claims) {
  const {linked,free}=engineOptions(save,id,prior)
  const actor=save.characters.find(c=>c.id===id)
  const chosen=typeof edit==='string'?[...linked,...free].find(w=>w.id===edit):undefined
  if(!actor||typeof edit==='string'&&!chosen||
    actor.equippedWengine&&!linked.some(w=>w.id===actor.equippedWengine))
    throw Error('音擎归属已变化，请重新核对')
  actor.equippedWengine=chosen?.id??''
  if(typeof edit!=='string'&&edit.kind==='empty')actor.engineEmptyConfirmed=true
  else delete actor.engineEmptyConfirmed
  for(const row of linked){
    if(row===chosen)continue
    row.location=''
    if(row.ownerRecognition?.state==='confirmed'&&row.ownerRecognition.manualFromFree){
      delete row.ownerRecognition
      delete row.ownerUncertain
    }else{
      row.ownerUncertain=true
      row.ownerRecognition={...row.ownerRecognition,state:'withheld',candidate:actor.key}
    }
  }
  if(chosen){
    chosen.location=id
    chosen.ownerUncertain=false
    chosen.ownerRecognition={...chosen.ownerRecognition,state:'confirmed',candidate:actor.key,
      ...(free.includes(chosen)?{manualFromFree:true}:{})}
  }
}

/**
 * Versions through 0.3 kept the first link and cleared the rest. Restore only
 * *evidence of a conflict* in memory. Import IDs are not stable. Verify the
 * entire imported prefix by content before using its original row order.
 * A changed slot, incomplete match, or a different current owner stays untouched.
 */
export function priorClaims(save:SaveDataZod,input?:SaveDataZod):Claims|undefined {
  if(!input)return
  if(!(input.discs??[]).some((d,i)=>d.location&&!save.discs[i]?.location)&&
     !(input.wengines??[]).some((w,i)=>w.location&&!save.wengines[i]?.location))return
  const raw=saveDataService.normalizeZodData(input)
  save=saveDataService.normalizeZodData(save)
  const owners=new Map(save.characters.flatMap(a=>[[a.key,a.id],[a.id,a.id]] as const))
  const name=(x:string)=>owners.get(x)??x
  const result:Claims={discs:new Map(),weapons:new Map()}
  function inspect<T extends ZodDiscData|ZodWengineData>(source:T[],rows:T[],dest:Map<string,string>,key:(d:T)=>string) {
    if(!source.length||source.length>rows.length||source.some((d,i)=>key(d)!==key(rows[i])))return
    const groups=new Map<string,T[]>()
    for(const [i,d] of source.entries()) {
      if(!d.location)continue
      const pos='slotKey' in d?d.slotKey:'w'
      const owner=name(d.location)
      const groupKey=JSON.stringify([owner,pos])
      const group=groups.get(groupKey)??[]
      group.push(rows[i])
      groups.set(groupKey,group)
    }
    for(const [k,g] of groups){
      if(g.length<2)continue
      const owner=JSON.parse(k)[0] as string
      if(!g.some(d=>name(d.location)===owner)||g.some(d=>d.location&&name(d.location)!==owner))continue
      for(const d of g)if(!d.location&&!d.ownerUncertain)dest.set(d.id,owner)
    }
  }
  inspect(raw.discs,save.discs,result.discs,d=>JSON.stringify([d.setKey,d.slotKey,d.rarity,d.level,
    d.mainStatKey,d.substats?.map(s=>[s.key,s.upgrades]).sort()]))
  inspect(raw.wengines,save.wengines,result.weapons,w=>JSON.stringify([w.key,w.level,w.promotion,w.modification]))
  return result.discs.size||result.weapons.size?result:undefined
}
