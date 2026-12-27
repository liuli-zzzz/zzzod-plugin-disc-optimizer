import { FastEvaluator } from '../core/evaluator'
import { quickSearch } from '../core/quick'
import { search } from '../core/search'
import type { FastOptimizationRequest, PrecomputedData, DiscData } from '../types/precomputed'

type EvalRequest={type:'eval';requestId:string;precomputed:PrecomputedData;discs:DiscData[]}
type Request=EvalRequest | FastOptimizationRequest | {type:'cancel'}
const ctx=self as unknown as Worker
ctx.onmessage=(event:MessageEvent<Request>)=>{
  const message=event.data
  try {
    if ('type' in message) {
      // An active synchronous search is cancelled by terminating its worker in the pool.
      if(message.type==='cancel') return
      const result=new FastEvaluator(message.precomputed).createFullResult(message.discs)
      ctx.postMessage({type:'eval_result',requestId:message.requestId,result})
      return
    }
    ctx.postMessage(message.quick ? quickSearch(message) : search(message,progress=>ctx.postMessage(progress)))
  } catch(error) {
    ctx.postMessage({type:'error',message:error instanceof Error?error.message:String(error)})
  }
}
