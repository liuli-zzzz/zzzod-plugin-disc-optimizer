import { describe } from './priorities'
import { candidates, choices, type Inventory } from './inventory'
import { enginePending, panel, roleBase, type Panel, BLOOD, reaches } from './role-panel'
import { fufu, entryDependent } from './role-rules'
import type { DriveDisk } from '../model/drive-disk'

// Scope is deliberately narrow. This never searches or reallocates the other
// character's discs. Each result is one conditional effect on a single stat.
export const companions={
  '1091':{id:'1411',name:'柚叶',trigger:'核心 F，狸之愿生效的 40 秒内'},
  '1431':{id:'1341',name:'照',trigger:'核心 F，照开启涌泉后的 50 秒内'},
  '1371':{id:'1451',name:'卢西娅',trigger:'按强化特殊技 12 级，破暗生效的 20 秒内'},
  '1601':{id:'1391',name:'橘福福',trigger:'赤翼夜曲四件，强化特殊技或连携技触发后的 25 秒内'},
} as const
export const robin={id:'1661',name:'知更鸟',trigger:'守护咏叹生效时，按未消耗重音节拍计算'} as const
export type FocusId=keyof typeof companions
export function isFocus(id:string):id is FocusId {
  return Object.prototype.hasOwnProperty.call(companions,id)
}
type Reading={kind:'pending';reason:string} |
  {kind:'attack'|'sheerForce'|'defense';bonus:number;detail:string} |
  {kind:'sharpDamage';bonus:number;detail:string}
export type Check=Reading & {actorId?:string;discs?:string[]}
const pending=(reason:string)=>({kind:'pending' as const,reason})
const gap=(n:number)=>+Math.max(0,Math.ceil(n*100-1e-7)/100).toFixed(2)

const zhao={kind:'attack',bonus:1000,
  detail:'涌泉的固定攻击加成不随照的盘变化。不要为了这项加成给照堆攻击。'} as const
export function effect(id:FocusId,p:Panel,four?:string,mindscape?:number):Reading{
  if(id==='1431')return zhao
  if(id==='1091'){
    const short=gap(3000-p.attack)
    return {kind:'attack',bonus:Math.min(1200,.4*p.attack),
      detail:short?'柚叶初始攻击距 3000 还差 '+short+'。只按现有初始攻击的 40% 计算。':
        '柚叶的攻击增益已到 1200 上限。只为这项增益可以停手。'}
  }
  if(id==='1371'){
    const short=gap(24000-p.hp)
    // At a partial 200 HP interval use a conservative lower bound. Do not
    // count the in-combat HP buff towards Lucia's initial HP.
    return {kind:'sheerForce',bonus:Math.min(900,12+7.4*Math.floor((p.hp+1e-7)/200)),
      detail:short?'卢西娅初始生命距 24000 还差 '+short+'。每满 200 点按 7.4 点估算下限，未计帷幕生命。':
        '破暗按 12 级已到 900 上限，不必继续为破暗堆生命。未计帷幕生命。'}
  }
  if(four!==BLOOD)return pending('橘福福未穿赤翼夜曲四件，不能计入锐化增伤。')
  if(entryDependent(p.crit,mindscape))return pending('橘福福仅算入可能的一影增益才达标，套装判定未核实。')
  if(!reaches(p.crit,fufu.crit))return pending('橘福福初始暴击距 50% 还差 '+gap((.5-p.crit)*100)+' 个百分点。')
  return {kind:'sharpDamage',bonus:.08,
    detail:'橘福福初始暴击已到 50%。赤翼同名增益只计一次，不增加暴击率。'}
}

export function guardian(p:Panel):Reading{
  const short=gap(26000-p.hp)
  const steps=Math.max(0,Math.floor((p.hp-16000+1e-7)/1000))
  return {kind:'defense',bonus:Math.min(800,80*steps),
    detail:(short?'知更鸟初始生命距 26000 还差 '+short+'。按每满 1000 点保守计算。':
      '知更鸟已达常规 800 防御上限，不必为此继续升生命。')+'局内加防不计入荆棘的初始门槛。'}
}
export async function checkCompanion(id:FocusId,inv:Inventory,other:string=companions[id].id):Promise<Check>{
  const support=id==='1601'&&other===robin.id?robin:companions[id]
  if(other!==support.id)return pending('该队友未核准。')
  const found=inv.agents.filter(a=>a.game_id===support.id)
  if(found.length!==1)return pending(found.length?'同名队友有多个实例，暂不选定。':'当前存档没有这名队友的资料。')
  const a=found[0]
  const record={actorId:a.id}
  // Zhao's attack bonus only needs her F core and the specified trigger.
  if(id==='1431')return {...record,...zhao}
  const s=choices(a)
  const pool=candidates(inv,a,s)
  const gear=pool.equipped.filter((d):d is DriveDisk=>!!d)
  if(gear.length!==6||pool.uncertainSlots.length||gear.some((d,i)=>d.position!==i+1||
    ![a.id,inv.raw.find(r=>r.id===a.id)?.key].includes(d.equipped_agent??'')))
    return {...record,...pending('队友的现穿六盘不完整或归属冲突。')}
  const base=await roleBase(a,pool.linkedEngines,s)
  if(enginePending(base)||base.missingEngineStats)return {...record,...pending('先核对队友的实际音擎或确认未装备。')}
  const stats=panel(base,gear)
  const result=other===robin.id?guardian(stats):effect(id,stats,describe(gear).four,base.mindscape)
  return {...record,discs:gear.map(d=>d.id),...result}
}

export function teamProjection(check:Check,now:Panel,after:Panel|undefined,used:readonly string[]){
  if(check.discs?.some(id=>used.includes(id)))return pending('本方案会占用队友的盘，先取消借盘或重新核实队友面板。')
  if(check.kind==='pending'||check.kind==='sharpDamage')return check
  const key=check.kind
  // Always start from the initial panel, including after a toggle or a pin.
  return {...check,initial:now[key],active:now[key]+check.bonus,
    step:after===undefined?undefined:after[key]+check.bonus}
}
