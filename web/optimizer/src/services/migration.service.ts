import { dbService,type SaveRecord,type MetaRecord } from './db.service'
import { STORAGE_KEY,CURRENT_SAVE_KEY,legacySaves } from './inventory-storage'
import { saveDataService } from './save-data.service'

export interface MigrationResult {
  success:boolean
  migratedSaves:number
  errors:string[]
}

class MigrationService {
  private snapshot=new Map<string,string|null>()

  async needsMigration(){
    return dbService.isAvailable && typeof localStorage!=='undefined' &&
      localStorage.getItem(STORAGE_KEY)!==null && !await dbService.isMigrationCompleted()
  }

  async migrate():Promise<MigrationResult>{
    const captured=new Map<string,string|null>()
    const read=(key:string)=>{
      const value=localStorage.getItem(key)
      captured.set(key,value)
      return value
    }
    try{
      read(STORAGE_KEY)
      const active=read(CURRENT_SAVE_KEY)
      const records:SaveRecord[]=[],meta:MetaRecord[]=[]
      for(const [name,data] of legacySaves()){
        if(!saveDataService.isZodSaveData(data))throw Error('旧版存档格式不完整，保留原件')
        records.push({name,data,updatedAt:Date.now()})
        for(const kind of ['backup','input']){
          const key=kind+'/'+name
          const value=read(STORAGE_KEY+'/'+key)
          if(value!==null)meta.push({key,value:JSON.parse(value)})
        }
      }
      await dbService.migrateSaves(records,meta,active)
      this.snapshot=captured
      return {success:true,migratedSaves:records.length,errors:[]}
    }catch(e) {
      return {success:false,migratedSaves:0,errors:[e instanceof Error?e.message:'迁移失败，保留原件']}
    }
  }

  cleanupLocalStorage() {
    // Never clean up another tab's newer snapshot.
    if([...this.snapshot].every(([key,value])=>localStorage.getItem(key)===value)){
      for(const key of this.snapshot.keys())localStorage.removeItem(key)
    }
    this.snapshot.clear()
  }
}

export const migrationService=new MigrationService()
