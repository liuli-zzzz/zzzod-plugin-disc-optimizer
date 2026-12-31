import type { SaveDataZod, ZodDiscData } from '../model/save-data-zod'

export type Mark = 'lock' | 'trash' | 'clear'
export type MarkChange = { id:string; mark:Mark }

export function markOf(d:ZodDiscData):Mark {
  return d.lock ? 'lock' : d.trash ? 'trash' : 'clear'
}

// Either side of an equipment link is sufficient, including unresolved scans.
export function protectedDiscs(save:Pick<SaveDataZod,'characters'|'discs'>) {
  const reasons=new Map<string,string>()
  for(const c of save.characters){
    for(const id of Object.values(c.pinnedSlots??{}))if(id)reasons.set(id,'角色已固定')
    for(const id of Object.values(c.equippedDiscs??{}))if(id)reasons.set(id,'正在穿戴')
  }
  for(const d of save.discs){
    if(d.location)reasons.set(d.id,'正在穿戴')
    else if(d.ownerUncertain || d.ownerRecognition && d.ownerRecognition.state!=='empty')
      reasons.set(d.id,'归属待核对')
    if(d.lock && !reasons.has(d.id))reasons.set(d.id,'已锁定')
  }
  return reasons
}

// Called on a private draft. Verify the entire batch before changing any flags.
export function applyMarks(save:SaveDataZod, changes:readonly MarkChange[], reserved:ReadonlySet<string>=new Set()){
  const discs=new Map(save.discs.map(d=>[d.id,d]))
  const guards=protectedDiscs(save)
  if(!changes.length || discs.size!==save.discs.length || new Set(changes.map(c=>c.id)).size!==changes.length)
    throw Error('盘号重复或未选中驱动盘，请重新核对')
  const undo=changes.map(({id,mark})=>{
    const d=discs.get(id)
    if(!d || !['lock','trash','clear'].includes(mark))throw Error('驱动盘已变化，请重新核对')
    if(mark==='trash' && (guards.has(id)||reserved.has(id)))
      throw Error((guards.get(id)??'已预留')+'，不能弃置')
    return {id,mark:markOf(d)}
  })
  for(const {id,mark} of changes){
    const d=discs.get(id)!
    d.lock=mark==='lock'
    d.trash=mark==='trash'
  }
  return undo
}
