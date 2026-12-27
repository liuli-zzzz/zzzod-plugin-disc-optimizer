import type { SaveDataZod } from '../model/save-data-zod'
import { dbService } from './db.service'

export const STORAGE_KEY='zzz_optimizer_saves'
export const CURRENT_SAVE_KEY='zzz_optimizer_current_save'
type Removal={name:string,expected:string}

export function legacySaves() {
  const raw=JSON.parse(localStorage.getItem(STORAGE_KEY)??'{}')
  if(!raw || typeof raw!=='object'||Array.isArray(raw))throw Error('本地存档格式异常，未写入')
  return new Map<string,SaveDataZod>(Object.entries(raw))
}

export async function readSave(name:string) {
  return dbService.isAvailable?dbService.getSave(name):legacySaves().get(name)
}

// All fallback read/check/write operations happen together. Cooperating tabs use the same Web Lock.
function localWrite(fn:()=>void) {
  if(typeof navigator!=='undefined'&&navigator.locks)return navigator.locks.request(STORAGE_KEY,async()=>fn())
  fn()
}
function writeValues(changes:Map<string,string|null>) {
  const before=new Map<string,string|null>()
  const put=(key:string,value:string|null)=>value==null?localStorage.removeItem(key):localStorage.setItem(key,value)
  try {
    for(const [key,value] of changes) {
      before.set(key,localStorage.getItem(key))
      put(key,value)
    }
  } catch(error) {
    for(const [key,value] of [...before].reverse())put(key,value)
    throw error
  }
}
function checked(saves:Map<string,SaveDataZod>,name:string,expected:string|null) {
  const old=saves.get(name)
  if((old?JSON.stringify(old):null)!==expected)throw Error('本地存档已在其他窗口变化，请刷新页面')
  return old
}

export async function selectSave(name:string,expected:string,remove?:Removal) {
  if(dbService.isAvailable)return dbService.selectSave(name,expected,remove)
  await localWrite(()=>{
    const saves=legacySaves()
    checked(saves,name,expected)
    const changes=new Map<string,string|null>([[CURRENT_SAVE_KEY,name]])
    if(remove){
      if(remove.name===name)throw Error('无法删除唯一的存档')
      checked(saves,remove.name,remove.expected)
      saves.delete(remove.name)
      changes.set(STORAGE_KEY,JSON.stringify(Object.fromEntries(saves)))
      changes.set(STORAGE_KEY+'/backup/'+remove.name,null)
      changes.set(STORAGE_KEY+'/input/'+remove.name,null)
    }
    writeValues(changes)
  })
}

export async function commitSave(name:string,next:SaveDataZod,expected:string|null,
  kind:'edit'|'import',original?:SaveDataZod) {
  if(kind==='edit' && expected===null)throw Error('找不到存档，请刷新页面')
  if(dbService.isAvailable){
    if(kind==='edit')return dbService.commitEdit(name,next,expected!)
    return dbService.commitImport(name,next,original,expected)
  }
  await localWrite(()=>{
    const saves=legacySaves()
    const old=checked(saves,name,expected)
    if(!old && saves.size>=5)throw Error('存档已满，请刷新后选择目标存档')
    saves.set(name,next)
    const changes=new Map<string,string|null>()
    if(kind==='import'){
      if(old)changes.set(STORAGE_KEY+'/backup/'+name,JSON.stringify(old))
      if(original)changes.set(STORAGE_KEY+'/input/'+name,JSON.stringify(original))
      changes.set(CURRENT_SAVE_KEY,name)
    }
    changes.set(STORAGE_KEY,JSON.stringify(Object.fromEntries(saves)))
    writeValues(changes)
  })
}
