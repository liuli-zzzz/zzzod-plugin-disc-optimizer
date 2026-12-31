import 'fake-indexeddb/auto'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { dbService as db, META_KEYS } from '../src/services/db.service'
import { useSaveStore } from '../src/stores/save.store'
import { inventory, character, loadLocal, piece } from './inventory-fixture'

beforeAll(async()=>{await loadLocal();await db.initialize()})
afterEach(async()=>{vi.unstubAllGlobals();vi.restoreAllMocks();db.close()
  await new Promise<void>((resolve,reject)=>{
    const req=indexedDB.deleteDatabase('zzz_optimizer_db')
    req.onsuccess=()=>resolve()
    req.onerror=()=>reject(req.error)
  })
  await db.initialize()
})

function fallback() {
  const values=new Map<string,string>()
  vi.stubGlobal('localStorage',{getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>values.set(k,v),
    removeItem:(k:string)=>values.delete(k)})
  return values
}
const base=()=>inventory([character('Grace')],[])
const changed=()=>inventory([character('Grace')],[piece(1,'Thunder Metal')])
async function tab(){
  setActivePinia(createPinia())
  const store=useSaveStore()
  await store.loadFromStorage()
  return store
}
for(const local of [false,true]) {
  it((local?'localStorage':'IndexedDB')+' 旧窗口切换不可写回旧版，删除当前存档后立即实例化剩余角色',async()=>{
    if(local){db.close();fallback()}
    const a=await tab()
    await a.importZodData(base(),'默认存档')
    await a.createSave('第二份')
    const b=await tab()
    await a.importZodData(changed(),'默认存档')
    await b.switchSave('默认存档')
    expect(b.driveDisks).toHaveLength(1)
    expect((await tab()).driveDisks).toHaveLength(1)
    await b.switchSave('第二份')
    const c=await tab()
    expect(c.saves.has('默认存档')).toBe(false)
    expect(await c.deleteSave('第二份')).toBe(true)
    expect(c.currentSaveName).toBe('默认存档')
    expect(c.agents).toHaveLength(1)
    expect(c.driveDisks).toHaveLength(1)
    expect(await b.switchSave('第二份')).toBe(false)
    expect((await tab()).saveNames).toEqual(['默认存档'])
  })

  it((local?'localStorage':'IndexedDB')+' 陈旧页面不可覆盖、删除另一页的新导入或替换同名存档',async()=>{
    if(local){db.close();fallback()}
    const a=await tab()
    await a.createSave('第二份')
    const b=await tab()
    await a.importZodData(changed(),'第二份')
    await expect(b.importZodData(base(),'第二份')).rejects.toThrow(/变化/)
    await expect(b.deleteSave('第二份')).rejects.toThrow(/变化/)
    await a.createSave('第三份')
    await a.importZodData(changed(),'第三份')
    await expect(b.createSave('第三份')).rejects.toThrow(/变化|存在/)
    expect(b.saveNames).not.toContain('第三份')
    const c=await tab()
    expect(c.driveDisks).toHaveLength(1)
    expect(c.rawSaves.get('第二份')?.discs).toHaveLength(1)
  })
}
it('迁移同时保留原件和备份，重复启动不会覆盖同名新存档',async()=>{
  const values=fallback()
  values.set('zzz_optimizer_saves',JSON.stringify({first:base()}))
  values.set('zzz_optimizer_current_save','first')
  values.set('zzz_optimizer_saves/backup/first',JSON.stringify(changed()))
  values.set('zzz_optimizer_saves/input/first',JSON.stringify({...base(),kept:true}))
  const a=await tab()
  expect(a.currentSaveName).toBe('first')
  expect(await a.getImportRecord('first','backup')).toEqual(changed())
  expect(await a.getImportRecord('first','input')).toMatchObject({kept:true})
  expect(await db.getMeta(META_KEYS.MIGRATION_COMPLETED)).toBe(true)
  await a.restoreImport('first')
  expect((await tab()).driveDisks).toHaveLength(1)
})
it('迁移遇到同名冲突保留两端数据，不覆盖已有的库',async()=>{
  const values=fallback()
  await db.putSave('first',changed())
  values.set('zzz_optimizer_saves',JSON.stringify({first:base()}))
  await tab()
  expect(await db.getSave('first')).toEqual(changed())
  expect(values.has('zzz_optimizer_saves')).toBe(true)
})

it('旧版编辑入口也不能写回过期副本',async()=>{
  const a=await tab()
  await a.importZodData(changed(),'默认存档')
  const b=await tab()
  await a.importZodData(inventory([], [piece(2,'Thunder Metal')]),'默认存档')
  await expect(b.updateDriveDiskLocked(b.driveDisks[0].id,true)).rejects.toThrow(/变化/)
  expect(b.driveDisks[0].locked).toBe(false)
  expect(b.currentRawSave?.discs[0].lock).toBe(false)
  expect((await tab()).driveDisks).toHaveLength(2)
})
it('localStorage 写入空间不足时回滚原件、备份和当前存档',async()=>{
  db.close()
  const values=fallback()
  const a=await tab()
  await a.importZodData(base(),'默认存档')
  const before=new Map(values)
  let fail=true
  vi.spyOn(localStorage,'setItem').mockImplementation((k,v)=>{
    if(k==='zzz_optimizer_saves' && fail){fail=false;throw Error('quota')}
    values.set(k,v)
  })
  await expect(a.importZodData(changed(),'默认存档')).rejects.toThrow('quota')
  expect(values).toEqual(before)
  expect(a.driveDisks).toHaveLength(0)
})
it('旧存储后一项冲突时前一项和迁移标记也不能写入',async()=>{
  const values=fallback()
  await db.putSave('conflict',changed())
  values.set('zzz_optimizer_saves',JSON.stringify({first:base(),conflict:base()}))
  const a=await tab()
  expect(a.error).toMatch(/同名/)
  expect(await db.getSave('first')).toBe(null)
  expect(await db.isMigrationCompleted()).toBe(false)
})
it('批量本地标记只改两列，可撤销，锁定防删除，陈旧撤销不覆盖新选择',async()=>{
  const a=await tab()
  await a.importZodData(inventory([], [piece(1,'Thunder Metal'),piece(2,'Chaos Jazz')]),'默认存档')
  const before=JSON.stringify(a.currentRawSave)
  const reverse=await a.markDiscs([{id:'disc1',mark:'trash'},{id:'disc2',mark:'lock'}])
  expect(a.currentSave?.toZodData().discs[0].trash).toBe(true)
  expect(JSON.parse(a.exportSingleSave('默认存档')).discs[1].lock).toBe(true)
  expect(await a.deleteDriveDisk('disc2')).toBe(false)
  await reverse()
  expect(JSON.stringify(a.currentRawSave)).toBe(before)
  const old=await a.markDiscs([{id:'disc1',mark:'trash'}])
  const relock=await a.markDiscs([{id:'disc1',mark:'lock'}])
  await expect(old()).rejects.toThrow(/变化/)
  expect(a.currentRawSave?.discs[0]).toMatchObject({lock:true,trash:false})
  await relock()
  expect((await tab()).currentRawSave?.discs[0]).toMatchObject({lock:false,trash:true})
})
