import type {DriveDisk} from '../model/drive-disk'
import type {Quality} from './priorities'

// Exact enumeration is bounded by combinations, not the raw inventory count.
// On large inventories always include singles, the preference winner, and
// coordinated same-set, set-position exchange and two-piece replacements.
export const exactLimit=2048
export function visitLayouts(rows:DriveDisk[][],worn:DriveDisk[],fallback:DriveDisk[],
  quality:(d:DriveDisk)=>Quality,visit:(cards:DriveDisk[])=>void){
  if(rows.reduce((n,row)=>n*row.length,1)<=exactLimit){
    const trial=worn.slice()
    function enumerate(i:number){
      if(i===6){visit(trial);return}
      for(const d of rows[i]){
        trial[i]=d
        enumerate(i+1)
      }
    }
    enumerate(0)
    return 'exact' as const
  }
  visit(fallback)
  const trial=worn.slice()
  const options=rows.map((row,i)=>{
    const sorted=row.filter(d=>d.id!==worn[i].id&&quality(d).fit)
      .sort((a,b)=>quality(b).value-quality(a).value||(a.id<b.id?-1:a.id>b.id?1:0))
    // Don't let one well-rolled main stat crowd out every other main of
    // this set before the two-slot comparison can account for both pieces.
    const sets=new Map<string,DriveDisk[]>()
    const same:DriveDisk[]=[]
    for(const d of sorted){
      trial[i]=d
      visit(trial)
      const choices=sets.get(d.game_id)??[]
      const first=!choices.some(x=>x.main_stat===d.main_stat)
      if(first){
        choices.push(d)
        sets.set(d.game_id,choices)
      }
      if(d.game_id===worn[i].game_id&&(same.length<4||first))same.push(d)
    }
    trial[i]=worn[i]
    return {sets,same}
  })
  for(let i=0;i<5;i++)for(let j=i+1;j<6;j++){
    const a=options[i],b=options[j]
    const pairs=(left:DriveDisk[]=[],right:DriveDisk[]=[])=>{
      for(const x of left)for(const y of right){
        trial[i]=x
        trial[j]=y
        visit(trial)
      }
    }
    pairs(a.same,b.same)
    if(worn[i].game_id!==worn[j].game_id)
      pairs(a.sets.get(worn[j].game_id),b.sets.get(worn[i].game_id))
    for(const [set,x] of a.sets)if(set!==worn[i].game_id||set!==worn[j].game_id)pairs(x,b.sets.get(set))
    trial[i]=worn[i]
    trial[j]=worn[j]
  }
  return 'bounded' as const
}
