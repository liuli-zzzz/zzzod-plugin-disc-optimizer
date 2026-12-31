import type { ZodDiscData, ZodWengineData, ZodCharacterData, SaveDataZod } from '../model/save-data-zod'
import type { ImportResult, ImportResultCounter, ImportOptions, ParseErrorEntry } from '../model/import-result'
import { newImportResult } from '../model/import-result'
import { validEngineLevel } from '../model/engine-level'
import { protectedDiscs } from './disc-marks'
import { assessCoverage } from './scan-coverage'
import { mergedProgress, progressFields, progressOf } from '../model/agent-progress'

type Item = ZodDiscData | ZodWengineData
type WithId = { id: string }

function uniqueId(taken: Set<string>, requested: string) {
  let id = requested
  for (let i = 2; taken.has(id); ++i) id = requested + '~' + i
  taken.add(id)
  return id
}

function fingerprint(d: ZodDiscData) {
  return JSON.stringify([d.setKey, d.slotKey, d.rarity, d.mainStatKey, d.level,
    (d.substats ?? []).map(s => [s.key, s.upgrades]).sort(([a],[b]) => String(a).localeCompare(String(b)))])
}

// A scanner serial is never evidence of an upgrade. Without a stable ID even a
// unique near-match may be another physical copy. Keep both until a full scan.
function discUpgrade(before: ZodDiscData, next: ZodDiscData) {
  return before.id === next.id && before.level < next.level && before.setKey === next.setKey &&
    before.slotKey === next.slotKey && before.rarity === next.rarity && before.mainStatKey === next.mainStatKey &&
    before.substats.every(s => next.substats.some(n => n.key === s.key && n.upgrades >= s.upgrades))
}

function engineUpgrade(before: ZodWengineData, next: ZodWengineData) {
  return before.id === next.id && before.key === next.key && before.level <= next.level &&
    before.modification <= next.modification && before.promotion <= next.promotion
}

function combineItems<T extends Item>(
  incoming: T[], existing: T[], counter: ImportResultCounter<T>, scanner: boolean,
  dedupe: boolean, signature: (item: T) => string, upgrade: (before: T, next: T) => boolean,
  removeMissing?: (item: T) => boolean, engineNotices?: string[], protect=false
) {
  counter.beforeMerge = existing.length
  counter.import = incoming.length
  const remaining = new Map(existing.map(d => [d.id, d]))
  const taken = new Set(remaining.keys())
  const byContent = new Map<string,T[]>()
  for (const d of existing) {
    const key = signature(d)
    const group = byContent.get(key) ?? []
    group.push(d)
    byContent.set(key, group)
  }
  // Reserve exact owner + content matches before blank rows can consume
  // the wrong copy. Scanner serials change when the inventory is sorted.
  const scanEngines = scanner && dedupe && !!engineNotices
  const reserved = new Set<string>()
  const exact = new Map<string,T>()
  if (scanEngines) for (const d of incoming) {
    if (!d.location || d.ownerUncertain) continue
    const same = byContent.get(signature(d))?.find(old => old.location === d.location && !reserved.has(old.id))
    if (same) {
      reserved.add(same.id)
      exact.set(d.id,same)
    }
  }
  const remap = new Map<string,string>()
  const recovered = new Set<string>()
  const items = incoming.map(d => {
    const bucket = dedupe ? byContent.get(signature(d)) : undefined
    const candidates = bucket?.filter(old => remaining.has(old.id) && !reserved.has(old.id)) ?? []
    const sameId = !scanner && dedupe ? remaining.get(d.id) : undefined
    const stable = sameId && candidates.includes(sameId) ? sameId : undefined
    const upgraded = !stable && sameId && upgrade(sameId,d) ? sameId : undefined
    const match = exact.get(d.id) ?? stable ?? upgraded ??
      candidates.find(old => !!d.location && old.location === d.location) ??
      (scanEngines ? candidates.find(old => !old.location && !old.ownerUncertain) ??
        candidates.find(old => old.ownerRecognition?.state !== 'confirmed') : undefined) ?? candidates[0]
    const id = match?.id ?? uniqueId(taken,d.id)
    remap.set(d.id,id)
    if (protect && match) {
      remaining.delete(id)
      recovered.add(id)
      // 只扫音擎也能补齐旧档的零级读数。保留原有归属、锁定和手选。
      if ('modification' in match && 'modification' in d && match.level === 0 && d.level === 0 &&
          d.levelKnown === true && match.levelKnown !== true) {
        const updated = {...match,levelKnown:true}
        counter.update.push(updated)
        return updated
      }
      counter.unchanged.push(match)
      return match
    }
    const item = { ...match, ...d, id } as T
    if (match) {
      remaining.delete(id)
      if ('modification' in match && 'modification' in item && 'modification' in d) {
        if (item.level !== match.level) item.levelKnown = d.levelKnown
        else if (item.level === 0 && match.levelKnown === true) item.levelKnown = true
      }
      if (!d.ownerUncertain && (d.location || d.ownerRecognition?.state === 'matched')) {
        delete item.ownerUncertain
        if (!d.ownerRecognition) delete item.ownerRecognition
      }
      if (scanner && !d.location && match.location && !item.ownerUncertain) {
        item.location = match.location
        recovered.add(id)
      }
      if (scanEngines && match.location && match.ownerRecognition?.state === 'confirmed') {
        if (d.ownerUncertain || d.location && d.location !== match.location) {
          engineNotices?.push('扫描归属与手动确认不同，沿用本地确认，请核对实际穿戴。')
          recovered.add(id)
        }
        item.location = match.location
        item.ownerUncertain = false
        item.ownerRecognition = d.location === match.location
          ? {...match.ownerRecognition,manualFromFree:false} : match.ownerRecognition
      }
      if (scanner && !d.lock && match.lock != null) item.lock = match.lock
      if (scanner && 'trash' in item && 'trash' in match && !item.trash && match.trash != null) item.trash = match.trash
      if (upgraded) counter.upgraded.push(item)
      else if (('modification' in item && 'modification' in match && item.levelKnown !== match.levelKnown && item.level === 0) ||
        item.lock !== match.lock || item.location !== match.location || item.ownerUncertain !== match.ownerUncertain ||
        ('trash' in item && 'trash' in match && item.trash !== match.trash)) counter.update.push(item)
      else counter.unchanged.push(item)
    } else counter.new.push(item)
    return item
  })
  const imported = new Set(items.filter(item => !recovered.has(item.id)).map(item => item.id))
  for (const d of remaining.values()) {
    if (removeMissing?.(d)) counter.remove.push(d)
    else {
      items.push(d)
      counter.notInImport++
    }
  }
  return { items, remap, imported }
}

const preferences = ['effectiveStats','mainStatFilters','pinnedSlots','objective',
  'targetTwoPieceSetIds','targetFourPieceSetId','selectedSkillKeys'] as const

function combineAgents(incoming: ZodCharacterData[], existing: ZodCharacterData[],
                       result: ImportResult, scanner: boolean, protect: boolean) {
  const counter = result.characters
  counter.beforeMerge = existing.length
  counter.import = incoming.length
  const taken = new Set(existing.map(a => a.id))
  const rest = new Map(existing.map(a => [a.id,a]))
  const remap = new Map<string,string>()
  const characters = incoming.map<ZodCharacterData>(next => {
    const old = [...rest.values()].find(a => a.key === next.key && (!scanner && a.id === next.id))
      ?? [...rest.values()].find(a => a.key === next.key)
    const agent = { ...old, ...next, ...mergedProgress(next,old,scanner), id: old?.id ?? uniqueId(taken,next.id),
      equippedDiscs: {} as Record<string,string>, equippedWengine: '' }
    remap.set(next.id,agent.id)
    if (!old) counter.new.push(agent)
    else {
      rest.delete(old.id)
      for (const k of preferences) if (old[k] !== undefined) Object.assign(agent,{ [k]:old[k] })
      if (protect) {
        // Incomplete scans often contain placeholders for skills and progression.
        // Allow new levels and previously unknown values, never downgrade an old build.
        const prior=progressOf(old), fresh=progressOf(next,true)
        const higher = scanner && next.mindscapeKnown === true &&
          fresh.mindscape !== undefined && fresh.mindscape > (prior.mindscape ?? -1)
        Object.assign(agent,old,progressFields({
          core: prior.core ?? fresh.core,
          mindscape: higher ? fresh.mindscape : prior.mindscape ?? fresh.mindscape
        }))
        agent.level=Math.max(old.level,next.level)
        agent.promotion=Math.max(old.promotion,next.promotion)
      }
      if (scanner && next.potential === 0 && old.potential !== undefined) agent.potential = old.potential
      if (agent.level > old.level || agent.mindscape > old.mindscape || agent.core > old.core) counter.upgraded.push(agent)
      else counter.unchanged.push(agent)
    }
    return agent
  })
  counter.notInImport = rest.size
  return { characters: characters.concat([...rest.values()]), remap }
}

function unionById<T extends WithId>(before:T[], next:T[]) {
  const kept = new Map(before.map(row => [row.id, row]))
  for (const row of next) if (!kept.has(row.id)) kept.set(row.id,row)
  return [...kept.values()]
}

// Treat a preview as a pure operation. Vue store values may be proxies, so clone
// at the JSON boundary before changing any relationships.
export function mergeZodData(data: SaveDataZod, existing: SaveDataZod | undefined,
                             options: ImportOptions, errors: ParseErrorEntry[] = [],
                             source: SaveDataZod = data): {merged: SaveDataZod; result: ImportResult} {
  const input:SaveDataZod = JSON.parse(JSON.stringify(data))
  const old:SaveDataZod = existing ? JSON.parse(JSON.stringify(existing)) :
    {format:'ZOD',dbVersion:2,version:1,source:'',characters:[],discs:[],wengines:[],teams:[],battles:[]}
  const {scanner,notices,canDeleteMissing,coverage} = assessCoverage(source,options,errors.length)
  // Legacy scans without a disk audit may have skipped a whole category.
  const skipped = (['discs','characters','wengines'] as const).some(k => old[k]?.length && !input[k]?.length)
  const protect = !!existing && !source.optimizerExport &&
    (coverage==='partial' || (coverage==='unknown' && (options.autoSync===true || (scanner && skipped))))
  if (protect) notices.push('保留原有穿戴、固定盘和手选。影画只补缺或更新到明确识别的更高等级。')
  const remove = options.deleteNotInImport && canDeleteMissing
  const result = newImportResult(input.source ?? 'ZOD',!remove,!options.detectDups)
  Object.assign(result,{parseErrors:errors,notices,canDeleteMissing,coverage})
  const { characters,remap } = combineAgents(input.characters ?? [],old.characters ?? [],result,scanner,protect)
  if(scanner){
    const valid=input.characters?.length??0
    const mindscapes=(input.characters??[]).filter(row=>progressOf(row,true).mindscape!==undefined).length
    const known=characters.filter(row=>progressOf(row).mindscape!==undefined).length
    result.scanProfile={valid,mindscapes,retained:Math.max(0,known-mindscapes),conflictedEngines:0}
  }
  const invalidLevels=(input.wengines??[]).filter(w=>!validEngineLevel(w.level,w.levelKnown))
  if(invalidLevels.length){
    const worn=invalidLevels.filter(w=>w.location||input.characters.some(a=>a.equippedWengine===w.id)).length
    notices.push('本次有 '+invalidLevels.length+' 把音擎等级未识别，其中 '+worn+' 把标有穿戴。保留原值，选盘按 60 级满突破规划。')
  }
  if(scanner&&!input.discs.length&&old.discs.length)
    notices.push('本次没有驱动盘，沿用旧仓 '+old.discs.length+' 张盘和原有穿戴。')
  const agents = new Map(characters.map(a => [a.id,a]))
  const byKey = new Map(characters.map(a => [a.key,a.id]))
  const location = (key: string) => remap.get(key) ?? byKey.get(key) ?? key
  const pins = new Set((old.characters ?? []).flatMap(a => Object.values(a.pinnedSlots ?? {})))
  const equipped = new Set((old.characters ?? []).flatMap(a => Object.values(a.equippedDiscs ?? {})))
  const explicitDisc = new Map<string,string>()
  const explicitWeapon = new Map<string,Set<string>>()
  for (const a of input.characters ?? []) {
    for (const id of Object.values(a.equippedDiscs ?? {})) if (id) explicitDisc.set(id,location(a.id))
    if (a.equippedWengine) {
      const owners = explicitWeapon.get(a.equippedWengine) ?? new Set<string>()
      owners.add(location(a.id))
      explicitWeapon.set(a.equippedWengine,owners)
    }
  }
  for (const d of input.discs ?? []) {
    if (d.location) d.location = location(d.location)
    else if (explicitDisc.has(d.id)) d.location = explicitDisc.get(d.id)!
  }
  for (const w of input.wengines ?? []) {
    const owners = explicitWeapon.get(w.id) ?? new Set<string>()
    if (w.location) owners.add(location(w.location))
    if (owners.size > 1) {
      w.location = ''
      w.ownerUncertain = true
      w.ownerRecognition = {state:'conflict'}
      notices.push('同一把音擎指向不同角色，已隔离，未自动分配。')
    } else w.location = [...owners][0] ?? ''
  }
  const discs = combineItems(input.discs ?? [], old.discs ?? [],result.discs,scanner,options.detectDups,
    fingerprint,discUpgrade,d => remove && !d.ownerUncertain && !pins.has(d.id) && !d.lock && !d.location && !equipped.has(d.id),undefined,protect)
  const engines = combineItems(input.wengines ?? [],old.wengines ?? [],result.wengines,scanner,options.detectDups,
    w => JSON.stringify([w.key,w.level,w.modification,w.promotion]),engineUpgrade,undefined,notices,protect)

  // Some older saves store the association on the character only. Old IDs are
  // already local, so never resolve those using a different scan's ID map.
  const existingDisc = new Map<string,string>(), existingWeapon = new Map<string,string>()
  for (const a of old.characters ?? []) {
    for (const id of Object.values(a.equippedDiscs ?? {})) if (id) existingDisc.set(id,a.id)
    if (a.equippedWengine) existingWeapon.set(a.equippedWengine,a.id)
  }
  if (protect) {
    // Reserve every occupied slot before rebuilding links. An additional row
    // with a competing owner is evidence for review, never an available spare.
    function reserve<T extends Item>(before:T[], rows:T[], prev:Map<string,string>) {
      const ids=new Set(before.map(x=>x.id))
      const slot=(x:T,owner:string)=>JSON.stringify([byKey.get(owner)??owner,'slotKey' in x?x.slotKey:'w'])
      const occupied=new Set(before.map(d=>slot(d,d.location||prev.get(d.id)||'')))
      for(const d of rows){
        if(ids.has(d.id)||!d.location)continue
        const agent=agents.get(d.location)
        if(!occupied.has(slot(d,d.location))&&('slotKey' in d||!agent?.engineEmptyConfirmed))continue
        d.ownerUncertain=true
        d.ownerRecognition={state:'withheld',candidate:agent?.key??d.location}
        d.location=''
        notices.push('新记录与原穿戴冲突，已保留原穿戴，新增记录待核对。')
      }
    }
    reserve(old.discs,discs.items,existingDisc)
    reserve(old.wengines,engines.items,existingWeapon)
  }
  for (const a of characters) {
    a.equippedDiscs = {}
    a.equippedWengine = ''
    if (a.pinnedSlots && !old.characters?.find(before => before.id===a.id)?.pinnedSlots) {
      for (const [slot,id] of Object.entries(a.pinnedSlots)) a.pinnedSlots[+slot] = discs.remap.get(id) ?? id
    }
  }
  // An unresolved scanner conflict cannot be silently filled by a third,
  // historical row for the same person. Keep it for explicit review.
  const disputed = new Set<string>()
  if (scanner && !protect) for (const w of input.wengines) {
    const candidate = w.ownerRecognition?.candidate
    if (w.ownerUncertain && w.ownerRecognition?.state === 'conflict' && candidate)
      disputed.add(location(candidate))
  }
  for (const w of engines.items) {
    if (!w.location || !disputed.has(w.location) || w.ownerRecognition?.state === 'confirmed') continue
    const actor = agents.get(w.location)
    if (!actor) continue
    w.ownerUncertain = true
    w.ownerRecognition = {...w.ownerRecognition,state:'withheld',candidate:actor.key}
    w.location = ''
  }
  const unknownOwners=new Set<string>()
  let unlinkedDiscs=0,unlinkedEngines=0
  function attach<T extends Item>(rows:T[], imported:Set<string>, previous:Map<string,string>) {
    // Keep every claim on the item. Only unambiguous slots may be restored
    // on an agent. A discarded claim used to turn a worn disc into a spare.
    const claims = new Map<string,T[]>()
    for (const item of rows) {
      if (item.ownerUncertain) {
        item.location = ''
        notices.push('有物品的穿戴归属待核对，已保留原识别信息并排除选用。')
        continue
      }
      const current = item.location
      const owner = current || ((!imported.has(item.id) || current == null) && previous.get(item.id))
      if (!owner) continue
      const agent = agents.get(owner) ?? agents.get(byKey.get(owner) ?? '')
      if (!agent) {
        unknownOwners.add(owner)
        if('slotKey' in item)unlinkedDiscs++
        else unlinkedEngines++
        continue
      }
      const pos = 'slotKey' in item ? item.slotKey : 'w'
      const slot = JSON.stringify([agent.id,pos])
      item.location = agent.id
      const group=claims.get(slot)??[]
      group.push(item)
      claims.set(slot,group)
    }
    for(let group of claims.values()) {
      if (group.length > 1 && !('slotKey' in group[0]) && scanner && !protect && options.detectDups) {
        // A missing row is not a deletion. Keep it as reviewable evidence.
        // Only a unique current portrait match can displace historical links.
        const manual = group.filter(w => w.ownerRecognition?.state === 'confirmed')
        const fresh = group.filter(w => imported.has(w.id))
        const chosen = manual.length === 1 ? manual[0] :
          !manual.length && fresh.length === 1 && fresh[0].ownerRecognition?.state === 'matched' ? fresh[0] : undefined
        if (chosen) {
          const candidate = agents.get(chosen.location)!.key
          for (const other of group) if (other !== chosen) {
            other.location = ''
            other.ownerUncertain = true
            other.ownerRecognition = {...other.ownerRecognition,state:'withheld',candidate}
          }
          notices.push(manual.length ? '沿用手动确认的音擎，其他穿戴记录已保留待核对。' :
            '已采用本次唯一明确识别的音擎，旧归属保留待核对，不作为空闲音擎。')
          group = [chosen]
        }
      }
      if(group.length>1) {
        if(!('slotKey' in group[0])&&result.scanProfile)result.scanProfile.conflictedEngines++
        notices.push('slotKey' in group[0]
          ?'同一角色同一位置有多张盘，已保留原归属并排除冲突盘。'
          :'同一角色有多把音擎，已保留归属，未自动指定穿戴。')
        continue
      }
      const item=group[0]
      const agent=agents.get(item.location)!
      if ('slotKey' in item) agent.equippedDiscs[item.slotKey] = item.id
      else agent.equippedWengine = item.id
    }
  }
  attach(discs.items,discs.imported,existingDisc)
  attach(engines.items,engines.imported,existingWeapon)
  // An explicit new owner or a fresh scanner dispute invalidates an old
  // empty-slot confirmation. An import with no engine data does not.
  for (const w of engines.items) {
    const key = w.location || (w.ownerRecognition?.state === 'conflict' ? w.ownerRecognition.candidate : '')
    if (!key) continue
    const actor = agents.get(key) ?? agents.get(byKey.get(key) ?? '')
    if (actor && !protect) delete actor.engineEmptyConfirmed
  }
  if(unknownOwners.size)notices.push('缺少 '+unknownOwners.size+' 名穿戴角色的资料，涉及 '+unlinkedDiscs+
    ' 张盘、'+unlinkedEngines+' 把音擎。保留原归属，暂不借用。')
  if(scanner&&result.wengines.notInImport&&input.wengines.length)
    notices.push('本次未见的 '+result.wengines.notInImport+' 条旧音擎记录仍保留。合并数量不代表实物总数。')
  const protectedIds=protectedDiscs({characters,discs:discs.items})
  let restored=0
  for(const [i,d] of discs.items.entries()){
    if(!d.trash || !protectedIds.has(d.id))continue
    // Partial scans may share the old row. Never mutate the original on preview.
    discs.items[i]={...d,trash:false}
    restored++
  }
  if(restored)notices.push(restored+' 张盘已锁定、已固定或有穿戴记录，已取消冲突的弃置标记。')
  result.notices = [...new Set(notices)]
  const unresolved = new Map([...(old.unresolved ?? []),...(input.unresolved ?? []),...errors]
    .map(row => [JSON.stringify([row.type,row.rawData]),row]))
  const teams = (input.teams ?? []).map(t => ({...t, frontCharacterId:location(t.frontCharacterId),
    backCharacter1Id:location(t.backCharacter1Id), backCharacter2Id:location(t.backCharacter2Id)}))
  const merged: SaveDataZod = {
    ...old,...input,format:'ZOD',optimizerExport:true,
    name:old.name ?? input.name,
    created_at:old.created_at ?? input.created_at ?? new Date().toISOString(),
    updated_at:new Date().toISOString(),
    characters,discs:discs.items,wengines:engines.items,
    teams:protect ? old.teams : unionById(old.teams ?? [],teams),
    battles:protect ? old.battles : unionById(old.battles ?? [],input.battles ?? []),
    unresolved:[...unresolved.values()]
  }
  return {merged,result}
}

export function formatImportResultSummary(result: ImportResult) {
  return [result.source,...([result.discs,result.wengines,result.characters] as const).map((c,i) =>
    ['驱动盘','音擎','角色'][i]+' 读入 '+c.import+'，新增 '+c.new.length+'，更新 '+(c.update.length+c.upgraded.length)+
    '，重复 '+c.unchanged.length+'，保留 '+c.notInImport+'，跳过 '+c.invalid.length+'，删除 '+c.remove.length)].join('\n')
}
