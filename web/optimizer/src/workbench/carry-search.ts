import {remielleAttackPreference} from './disc-guides'
import { PropertyType as T } from '../model/base'
import type { DriveDisk } from '../model/drive-disk'
import { defenseZone,expectedCritical } from '../optimizer/core/combat-math'
import { describe, type Quality } from './priorities'
import { enginePending,panel,type Panel,type RoleBase } from './role-panel'
import type { Selection } from './inventory'
import { minSwapGain } from './role-rules'

// Each template keeps the actual four-piece effect fixed. The order is
// determined by one explicit window. Reject regressions outside the window
// and in a second sensitivity check. These are indices, not simulated DPS.
const templates={
  '1091':['32700','ice','霜月六层、折枝触发'],
  '1431':['33500','physical','合道与沧浪两项同时生效'],
  '1371':['33100','ether','云岿三层与凝神'],
  '1041':['32200','fire','对灼烧目标、额外能力生效'],
  '1401':['32600','physical','獠牙触发、掌控转精通'],
  '1581':['34100','attack','三异常队、谶羽生效'],
} as const
type Id=keyof typeof templates
type Vector=number[]
const eps=1e-7
type Pick={disc:DriveDisk;v:Vector;move:number}
type Search={id:string;base:RoleBase;s:Selection;two:string[];quality:(d:DriveDisk)=>Quality;
  pool:{selected:DriveDisk[][];uncertainSlots:number[]}}

function scorer(id:Id,b:RoleBase,defense:number,prior:Panel){
  const m=b.mindscape
  const lv=794 // this comparison is limited to level 60
  const reference=panel(b,[])
  const bigRoll=(b.stats.get(T.ATK_BASE)??0)*.03
  return (x:Vector)=>{
    const [atk,crit,cd,element,pen,flat,ap,am,primary]=x
    const zone=(ignore=0)=>defenseZone(lv,defense,0,ignore,pen,flat)
    const primaryZone=()=>defenseZone(lv,defense,0,0,pen,0)
    const hit=(rate:number,extra=0)=>expectedCritical(crit+rate,cd+extra)
    switch(id){
      case '1091':{
        if(crit+b.entryBonus<.8-eps||am<115-eps)return
        const charged=zone(m!>=1?.36:0)*hit(b.entryBonus+.12,.3)
        return [atk*(1.6+element)*charged,atk*(1+element)*zone()*hit(b.entryBonus,.3),
          (atk+1200)*(1.75+element)*charged]
      }
      case '1431':{
        const buff=reference.attack*.1
        const ignore=m!==undefined&&m>=2?.4:m!==undefined&&m>=1?.2:0
        const dm=1.25+element+(m!==undefined&&m>=1?.1:0)
        return [(atk+buff)*zone(ignore)*dm*hit(.50),atk*zone()*dm*hit(.30),
          (atk+buff+1000)*zone(.4)*(1.75+element)*hit(.50),
          (atk+buff)*zone(.2)*(1.35+element)*hit(.50)]
      }
      case '1371':{
        const v=atk*(1.10+element)
        return [v*hit(b.entryBonus+.12,.40),atk*(1+element)*hit(b.entryBonus),
          v*hit(.22,.40),atk*(1+element)*hit(.1)]
      }
      case '1041':return [atk*zone()*(1.10+element)*hit(.28,.48),atk*zone()*(1+element)*hit(0),
        atk*zone()*(1.325+element)*hit(.28,.48)]
      case '1401':{
        if(am+eps<prior.mastery)return
        const effective=ap+1.6*Math.max(0,am-140)
        return [primary*primaryZone()*(1.35+element)*effective,primary*primaryZone()*(1+element)*ap,
          atk*zone()*(1.35+element)*effective,atk*zone()*(1+element)*ap]
      }
      case '1581':{
        if(am+eps<prior.mastery)return
        // 3500 is a gearing preference. The actual team buff still caps at 4000.
        const high=prior.attack>=remielleAttackPreference
        if(high&&ap<prior.proficiency-eps&&primary-prior.primaryAttack<=
          (prior.proficiency-ap)/9*bigRoll+eps)return
        const buff=(a:number)=>a+Math.min(1600,a*.40)
        return [buff(primary)*primaryZone()*(ap+50),primary*primaryZone()*ap,
          buff(atk)*zone()*(ap+50),atk*zone()*ap,Math.min(atk,remielleAttackPreference)]
      }
    }
  }
}

// Add a slot's initial-stat delta only once. A four and its pair each supply
// one two-piece bonus. All objectives above are monotone on these coordinates,
// so the component-wise best remaining slots are a valid (loose) upper bound.
export function searchCarry(input:Search,worn:DriveDisk[]){
  const {base,s,pool,quality}=input
  if(!Object.hasOwn(templates,input.id)||base.core!==7||base.level!==60||
    enginePending(base)||base.missingEngineStats||pool.uncertainSlots.length||s.previewCore!==undefined||
    s.previewEngine!==undefined||s.miyabiRoute||s.onlySlot5||s.otherOwners||
    s.preferredFour||s.pairs.length||s.four||s.pattern!=='any'||Object.values(s.mains).some(x=>x.length))return
  const id=input.id as Id
  const [four,element,window]=templates[id]
  if(describe(worn).four!==four||id==='1091'&&base.mindscape===undefined||
    id==='1581'&&s.tripleAnomaly===false)return
  const prior=panel(base,worn)
  const score=scorer(id,base,s.enemyDef,prior)
  const vec=(p:Panel)=>[id==='1371'?p.sheerForce:p.attack,p.crit,p.critDamage,
    id==='1581'?0:p[element],p.pen,p.flatPen,p.proficiency,p.mastery,p.primaryAttack]
  const origin=vec(panel(base,[]))
  const current=score(vec(prior))
  if(!current)return
  const protectPen=id==='1581'&&base.mindscape===undefined
  const sets=new Set([...input.two,four])
  const groups=pool.selected.map((row,i)=>{
    const slots=new Map<string,Pick[]>()
    for(const disc of row){
      if(!sets.has(disc.game_id)||!quality(disc).fit&&disc.id!==worn[i].id)continue
      const choices=slots.get(disc.game_id)??[]
      const v=vec(panel(base,[disc])).map((n,j)=>n-origin[j])
      choices.push({disc,v,move:Number(disc.id!==worn[i].id)})
      slots.set(disc.game_id,choices)
    }
    return slots
  })
  const useful=id==='1371'?[0,1,2,3]:id==='1581'?[0,4,5,6,7,8]:id==='1401'?[0,3,4,5,6,7,8]:
    id==='1091'?[0,1,2,3,4,5,7]:[0,1,2,3,4,5]
  const cache=new Map<Pick[],Pick[]>()
  function prune(items:Pick[]){
    if(!cache.has(items)){
      const sorted=items.slice().sort((a,b)=>a.move-b.move||a.disc.id.localeCompare(b.disc.id))
      const kept=sorted.filter((item,i)=>!sorted.some((x,j)=>j!==i&&
        (!protectPen||Math.abs(x.v[4]-item.v[4])<eps)&&useful.every(k=>x.v[k]>=item.v[k]-1e-10)&&(j<i||x.move<=item.move&&useful.some(k=>x.v[k]>item.v[k]+eps))))
      kept.sort((a,b)=>quality(b.disc).value-quality(a.disc).value)
      cache.set(items,kept)
    }
    return cache.get(items)!
  }
  let best=worn,high=current[0],fewest=0
  let count=0,visits=0
  const trial=worn.slice()
  for(const pair of new Set(input.two)){
    if(pair===four)continue
    for(let a=0;a<5;a++)for(let b=a+1;b<6;b++){
      const rows=groups.map((g,i)=>g.get(i===a||i===b?pair:four)??[])
      if(rows.some(r=>!r.length))continue
      count+=rows.reduce((n,r)=>n*r.length,1)
      // The first concrete legal layout anchors permanent set effects.
      const originSet=vec(panel(base,rows.map(r=>r[0].disc)))
      for(const row of rows)for(let k=0;k<originSet.length;k++)originSet[k]-=row[0].v[k]
      const options=rows.map(prune).sort((x,y)=>x.length-y.length)
      const upper=[originSet.slice()]
      for(const row of options){
        const max=upper.at(-1)!.map((_,k)=>Math.max(...row.map(x=>x.v[k])))
        upper.push(max)
        for(let k=0;k<originSet.length;k++)upper[0][k]+=max[k]
      }
      const value=upper[0]
      function visit(i:number,n:number){
        if(++visits>400000)return
        const candidate=score(value)
        if(!candidate||candidate[0]<high-eps||candidate.some((v,j)=>v<current![j]-eps))return
        if(i===6){
          // A partial upper bound can have more penetration than a legal leaf.
          if(protectPen&&Math.abs(value[4]-prior.pen)>eps)return
          if(candidate[0]<=high+eps&&n>=fewest)return
          best=trial.slice()
          high=candidate[0]
          fewest=n
          return
        }
        const undo=value.slice()
        for(const p of options[i]){
          for(let k=0;k<originSet.length;k++)value[k]=undo[k]-upper[i+1][k]+p.v[k]
          trial[p.disc.position-1]=p.disc
          visit(i+1,n+p.move)
          if(visits>400000)return
        }
        for(let k=0;k<originSet.length;k++)value[k]=undo[k]
      }
      visit(0,0)
      if(visits>400000)return // leave the existing bounded search in place
    }
  }
  if(!count)return
  const final=score(vec(panel(base,best)))
  if(!final||Math.abs(final[0]-high)>1e-4||final.some((n,i)=>n<current[i]-eps))return
  const gain=final[0]/current[0]-1
  const skipped=gain>1e-9&&gain+1e-9<minSwapGain
  return {cards:skipped?worn:best,window,count,visits,wornAttack:prior.attack,wornProficiency:prior.proficiency,
    primaryOnly:id==='1581'||id==='1401',percent:skipped?0:100*gain,skippedPercent:skipped?100*gain:undefined}
}
