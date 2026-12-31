import { beforeAll, expect, it } from 'vitest'
import { DriveDisk } from '../src/model/drive-disk'
import { dataLoaderService } from '../src/services/data-loader.service'
import { applyMarks, protectedDiscs } from '../src/services/disc-marks'
import { mergeZodData } from '../src/services/merge.service'
import { DEFAULT_IMPORT_OPTIONS } from '../src/model/import-result'
import { reviewDiscs } from '../src/workbench/disc-review'
import { character, inventory, loadLocal, piece } from './inventory-fixture'
import { assignBuild } from '../src/services/local-build'

beforeAll(loadLocal)
const raw=(id:string,keys=['hp','def','pen'],slot=2,set='Chaos Jazz')=>
  piece(slot,set,{id,level:0,substats:keys.map(key=>({key,upgrades:1}))})
const model=(...args:Parameters<typeof raw>)=>DriveDisk.fromZodData(raw(...args),dataLoaderService)

it('锁定优先，固定、穿戴双方、模糊归属、外部预留均整批拒绝，不污染前一项',()=>{
  const rows=['free','locked','pin','worn','raw','unknown','candidate','plan'].map(id=>raw(id))
  rows[1].lock=true
  rows[4].location='other'
  rows[5].ownerUncertain=true
  rows[6].ownerRecognition={state:'withheld'}
  const save=inventory([character('Grace',{pinnedSlots:{2:'pin'},equippedDiscs:{2:'worn'}})],rows)
  for(const {id} of rows.slice(1)){
    expect(()=>applyMarks(save,[{id:'free',mark:'trash'},{id,mark:'trash'}],new Set(['plan']))).toThrow()
    expect(rows[0].trash).toBe(false)
  }
  expect(()=>applyMarks(save,[{id:'free',mark:'trash'},{id:'free',mark:'lock'}])).toThrow()
  applyMarks(save,[{id:'free',mark:'trash'}])
  expect(applyMarks(save,[{id:'free',mark:'lock'}])).toEqual([{id:'free',mark:'trash'}])
  expect(rows[0]).toMatchObject({lock:true,trash:false})
})
it('扫描序号改变也保留标记，锁定和新穿戴优先，原件不变',()=>{
  const old=inventory([],['1','2','3'].map((id,i)=>({...raw(id,undefined,i+1),trash:i!==1,lock:i===1})))
  const next=inventory([character('Grace')],old.discs.map((d,i)=>({...d,id:'zzz_disc_'+(i+1),
    trash:i===1,lock:false,location:i===2?'Grace':''})))
  const {merged,result}=mergeZodData(next,old,DEFAULT_IMPORT_OPTIONS)
  expect(merged.discs.map(d=>[d.id,d.lock,d.trash])).toEqual([['1',false,true],['2',true,false],['3',false,false]])
  expect(result.notices?.join('')).toContain('取消冲突')
  expect(old.discs[2].trash).toBe(true)
  expect(next.discs[1].trash).toBe(true)
})
it('即使推荐已过期，不能穿上已经弃置的盘',()=>{
  const save=inventory([character('Grace')],Array.from({length:6},(_,i)=>piece(i+1,'Chaos Jazz')))
  save.discs[1].trash=true
  expect(()=>assignBuild(save,'agent',save.discs.map(d=>d.id))).toThrow(/弃置/)
  expect(protectedDiscs(save).size).toBe(0)
})
it('同套同位必须有至少两张独立备用，保护预留和三词条潜力，扩展仍不丢双暴或异常胚',async()=>{
  const bad=await model('bad')
  const pair=await model('pair',['anomProf','atk_','hp'])
  const crit=await model('crit',['crit_','crit_dmg_','hp'])
  const single=await model('single',['crit_','def','hp'])
  expect(reviewDiscs([bad,pair],new Map()).get('bad')?.kind).toBe('keep')
  expect(reviewDiscs([bad,pair,crit],new Map([['crit','试升']])).get('bad')?.kind).toBe('keep')
  for(const wide of [false,true]){
    const reviews=reviewDiscs([bad,pair,crit,single],new Map(),wide)
    expect([...reviews.values()].map(r=>r.kind)).toEqual(['trash','lock','lock','keep'])
  }
  bad.level=3
  expect(reviewDiscs([bad,pair,crit],new Map()).get('bad')?.kind).toBe('keep')
})
it('保留后三区主属性、生命流派、未知套装、待核对词条',async()=>{
  const rows=await Promise.all([model('four',undefined,4),model('five',undefined,5),model('six',undefined,6),
    model('life',['hp_','def','pen'],2,'Yunkui Tales'),model('unknown'),model('broken')])
  rows[4].game_id='unknown'
  rows[5].sub_stats.clear()
  const reviews=reviewDiscs(rows,new Map(),true)
  expect([...reviews.values()].every(r=>r.kind==='keep'&&!r.reason.includes('备用'))).toBe(true)
})
it('满级双暴胚强化全偏时暂留，命中足够双暴时建议锁定',async()=>{
  const d=await model('candidate',['crit_','crit_dmg_','hp','def'])
  d.level=15
  const values=[...d.sub_stats.values()]
  values[3].value=6
  expect(reviewDiscs([d],new Map()).get(d.id)?.kind).toBe('keep')
  values[3].value=1
  values[1].value=6
  expect(reviewDiscs([d],new Map()).get(d.id)?.kind).toBe('lock')
})
