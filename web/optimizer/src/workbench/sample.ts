import type { SaveDataZod,ZodCharacterData,ZodDiscData } from '../model/save-data-zod'

// Synthetic, deliberately small, no player data. The demo never enters the save store.
export function sampleInventory(showGrowth=false):SaveDataZod {
  const chars:ZodCharacterData[]=['Grace','Sunbringer','Claret','Velina'].map((key,i)=>({
    id:'sample-'+i,key,level:60,promotion:5,core:5,mindscape:0,potential:0,basic:8,special:8,
    assist:6,dodge:6,chain:8,equippedDiscs:{},equippedWengine:i===1?'sample-w':''
  }))
  const sets=['Thunder Metal','Chaos Jazz','Freedom Blues','Monument of the Star',
    'Thorned Rose','Woodpecker Electro','Wuthering Salon','Puffer Electro']
  const mains=[
    ['anomProf','electric_dmg_','anomMas_'],['anomProf','pen_','atk_'],['atk_','electric_dmg_','atk_'],
    ['crit_dmg_','fire_dmg_','def_'],['crit_','def_','def_'],['crit_dmg_','pen_','atk_'],
    ['crit_','wind_dmg_','atk_'],['atk_','pen_','def_'],
  ]
  const discs:ZodDiscData[]=[]
  sets.forEach((setKey,j)=>{
    for(let slot=1;slot<=6;slot++) {
      const mainStatKey=slot<=3?['hp','atk','def'][slot-1]:mains[j][slot-4]
      const id=String.fromCharCode(65+j)+'-'+slot
      const keys=(j<=2?['anomProf','atk_','pen','atk','crit_','crit_dmg_']:
        ['crit_','crit_dmg_','def_','atk_','pen','def']).filter(k=>k!==mainStatKey)
      const values=(slot+j)%3===0?[3,2,2,1]:[2,3,1,2]
      const growing=showGrowth&&['A-6','B-4','C-5','G-5'].includes(id)
      if(growing)values.splice(0,4,2,1,1,1)
      const substats=values.map((upgrades,i)=>({key:keys[i],upgrades}))
      const owner=j===0?chars[0]:j===4?chars[1]:j===6?chars[3]:null
      if(owner)owner.equippedDiscs[slot]=id
      discs.push({id,setKey,level:growing?6:15,rarity:'S',slotKey:String(slot),mainStatKey,substats,
        location:owner?.id??'',lock:false,trash:false})
    }
  })
  if(showGrowth)chars[0].equippedWengine='sample-grace'
  return {format:'ZOD',dbVersion:2,version:1,source:'本地合成教学样例',characters:chars,discs,teams:[],battles:[],
    wengines:[{id:'sample-w',key:'Dragonfire Mirage',level:60,modification:1,promotion:5,location:chars[1].id},
      ...(showGrowth?[{id:'sample-grace',key:'Fusion Compiler',level:60,modification:1,promotion:5,location:chars[0].id}]:[])]}
}
