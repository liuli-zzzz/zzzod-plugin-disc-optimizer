import {PropertyType as T} from '../model/base'
import type {DriveDisk} from '../model/drive-disk'
import {panel} from './role-panel'
import type {Diagnosis} from './role-plan'
import {critStages} from './focus'
import {describe} from './priorities'
import {number,label} from './inventory'
import type {Check,FocusId} from './team-check'

const routes={
  '1091':[5,T.ATK_,T.PEN_],
  '1431':[4,T.CRIT_,T.CRIT_DMG_],
  '1601':[5,T.DEF_,T.FIRE_DMG_],
  '1371':[5,T.HP_,T.ETHER_DMG_],
} as const
const pct=(v:number)=>number(v*100,1)+'%'

// A controlled illustration only. Never change the optimizer result, mix
// different sets or count a disc belonging to the active support twice.
export function focusChoice(id:FocusId,role:Diagnosis,slots:DriveDisk[][],effect:Check){
  if(effect.kind==='pending'||role.status==='review'||role.status==='preview')return
  const [pos,left,right]=routes[id]
  const current=role.cards[pos-1]
  if(!current||current.main_stat!==left&&current.main_stat!==right)return
  const other=current.main_stat===left?right:left
  const candidate=slots[pos-1].filter(d=>d.game_id===current.game_id&&d.main_stat===other&&
      !effect.discs?.includes(d.id)&&!d.equipped_agent)
    .sort((a,b)=>b.mainAt(b.level)-a.mainAt(a.level)||a.id.localeCompare(b.id))[0]
  if(!candidate)return
  const test=role.cards.slice()
  test[pos-1]=candidate
  const one=role.stats,two=panel(role.base,test)
  const heading=pos+' 号同套对照 · '+label(current.main_stat)+' → '+label(other)+' +'+candidate.level+'（'+candidate.id+'）'
  const full=describe(test).four
  const line=(name:string,a:number,b:number,bonus=0)=>name+' '+number(a+bonus)+' → '+number(b+bonus)
  const percentage=(name:string,a:number,b:number)=>name+' '+pct(a)+' → '+pct(b)
  let first:string,second:string,reason:string
  if(id==='1431'){
    const a=critStages(role.base,one,full)!,b=critStages(role.base,two,full)!
    first=percentage('入场暴击',a.entry,b.entry)+'，'+percentage('暴伤',one.critDamage,two.critDamage)
    second=full==='33500'?percentage('沧浪两项同时触发时暴击',a.active,b.active):'未穿沧浪四件。'
    reason='照的帷幕只满足其中一项。还要看自身开幕或续幕和窗口外暴击。'
  }else if(id==='1091'){
    first=line('加成后攻击',one.attack,two.attack,effect.kind==='attack'?effect.bonus:0)
    second=percentage('穿透率',one.pen,two.pen)+'，'+percentage('入场暴击',one.entryCrit,two.entryCrit)
    reason='柚叶不补暴击。穿透收益还取决于敌方防御和队内减防。'
  }else if(id==='1601'){
    first=line('局内防御',one.defense,two.defense,effect.kind==='defense'?effect.bonus:0)
    second=percentage('火伤',one.fire,two.fire)
    reason=full==='34200'?line('荆棘只看初始防御',one.defense,two.defense)+'。':'是否换火伤还取决于其他增伤和招式。'
  }else{
    first=line('加成后贯穿力',one.sheerForce,two.sheerForce,effect.kind==='sheerForce'?effect.bonus:0)
    second=percentage('以太伤',one.ether,two.ether)
    reason='只计破暗的贯穿力。换掉生命盘还会影响生存。'
  }
  return {heading,first,second,reason}
}
