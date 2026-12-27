import { DriveDisk } from '../model/drive-disk'
import { dataLoaderService } from '../services/data-loader.service'
import { FastEvaluator } from '../optimizer/core/evaluator'
import type { FastOptimizationRequest,OptimizationBuildResult } from '../optimizer/types/precomputed'
import { prepare,type PrepareInput } from '../optimizer/services/prepare'
import { variants,type Variant } from './guides'

export interface GuideRow {
  id:Variant
  reference:number
  best?:OptimizationBuildResult
  reason?:string
}

// Two identical six-disc budgets. Only the identity of the four-piece set changes.
async function referenceDisc(id:Variant,slot:number) {
  const mainStatKey=['hp','atk','def','anomProf','pen_','anomMas_'][slot-1]
  const keys=['anomProf','atk_','pen','atk','crit_'].filter(k=>k!==mainStatKey)
  return DriveDisk.fromZodData({
    id:'compare-'+id+'-'+slot,slotKey:String(slot),level:15,rarity:'S',mainStatKey,
    setKey:slot>4?'Puffer Electro':id==='32400'?'Thunder Metal':'Chaos Jazz',
    substats:[3,2,2,1].map((upgrades,i)=>({key:keys[i],upgrades})),
    location:'',trash:false,lock:false
  },dataLoaderService)
}
export async function referenceBudget(input:PrepareInput,id:Variant) {
  if(!input.grace)throw Error('未指定格莉丝样本')
  const discs=await Promise.all([1,2,3,4,5,6].map(slot=>referenceDisc(id,slot)))
  const {precomputed:p}=await prepare({...input,discs,constraints:{
    mainStatFilters:{},pinnedSlots:{},targetSetId:id,requiredSets:[],targetTwoPieceSetIds:['31100']
  }})
  return new FastEvaluator(p).createFullResult(p.discsBySlot.map(row=>row[0]))
}

export function restrictTo(request:FastOptimizationRequest,id:Variant):string|FastOptimizationRequest {
  const p=request.precomputed
  if(p.pattern==='noFour'||p.pattern==='threePairs')return '当前限制不允许四件套'
  if(p.targetSetId&&p.targetSetId!==id||p.allowedFour?.length&&!p.allowedFour.includes(id))
    return '已限定其他套装'
  const slots=p.discsBySlot.filter(row=>row.some(d=>d.setId===id)).length
  if(slots<4)return '筛选后仅有 '+slots+' 个可用盘位'
  if(p.targetSetId===id)return {...request,topN:1}
  const two=p.otherSetTwoPiece[id],four=p.autoFourPiece?.[id]
  if(!two || !four)throw Error('缺少四件或两件套规则')
  return {...request,topN:1,precomputed:{...p,targetSetId:id,
    targetSetTwoPiece:two,targetSetFourPieceBuff:four}}
}

export async function guideComparison(input:PrepareInput,request:FastOptimizationRequest,
  ranked:OptimizationBuildResult[],find:(q:FastOptimizationRequest)=>Promise<OptimizationBuildResult|undefined>) {
  const rows:GuideRow[]=[]
  for(const id of variants) {
    const reference=(await referenceBudget(input,id)).damage
    const present=ranked.find(r=>r.setInfo.fourPieceSet===id)
    if(present) {rows.push({id,reference,best:present});continue}
    const focused=restrictTo(request,id)
    if(typeof focused==='string') { rows.push({id,reference,reason:focused});continue }
    const best=await find(focused)
    rows.push({id,reference,best,reason:best?undefined:'与当前固定盘位或套装结构冲突'})
  }
  return rows
}
