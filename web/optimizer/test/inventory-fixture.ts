import { readFileSync } from 'node:fs'
import { vi } from 'vitest'
import { dataLoaderService as loader } from '../src/services/data-loader.service'
import type { ZodDiscData, ZodCharacterData, SaveDataZod } from '../src/model/save-data-zod'

export async function loadLocal() {
  vi.stubGlobal('fetch', async (path:string) => {
    if (!path.startsWith('/game-data/')) throw Error('Unexpected path '+path)
    return new Response(readFileSync('../../disc_optimizer/site'+path,'utf8'))
  })
  await loader.initialize()
}
export function character(key:string, options:Partial<ZodCharacterData>={}):ZodCharacterData {
  return {key,id:'agent',level:60,promotion:5,core:1,potential:0,mindscape:0,basic:1,dodge:1,
    special:1,chain:1,assist:1,equippedDiscs:{},equippedWengine:'',...options}
}
export function piece(slot:number,setKey:string,options:Partial<ZodDiscData>={}):ZodDiscData {
  return {id:'disc'+slot,level:15,rarity:'S',setKey,slotKey:String(slot),
    mainStatKey:['hp','atk','def','hp_','wind_dmg_','def_'][slot-1],
    substats:[],lock:false,location:'',trash:false,...options}
}
export function inventory(chars:ZodCharacterData[],discs:ZodDiscData[]):SaveDataZod {
  return {format:'ZOD',dbVersion:2,version:1,source:'Zenless Optimizer',characters:chars,discs,
    wengines:[],teams:[],battles:[]}
}
