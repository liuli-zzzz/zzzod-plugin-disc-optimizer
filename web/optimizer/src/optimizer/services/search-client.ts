import { compareBuilds } from '../core/ranking'
import type { FastOptimizationRequest, OptimizationBuildResult } from '../types/precomputed'
import type { search,SearchProgress } from '../core/search'

export interface SearchReport {
  builds:OptimizationBuildResult[]
  total:number
  elapsed:number
  processed:number
  pruned:number
  bounded:number
  threads:number
}
type Reply=ReturnType<typeof search>|SearchProgress|{type:'error';message:string}

/** A search owns its workers. Termination cancels even a synchronous inner loop. */
export function searchLocal(input:FastOptimizationRequest,signal:AbortSignal,
  progress:(fraction:number)=>void=()=>{},parallelism=4):Promise<SearchReport> {
  return new Promise((resolve,reject)=>{
    const workers:Worker[]=[]
    const results:OptimizationBuildResult[]=[]
    const start=performance.now()
    const sizes=input.precomputed.discsBySlot.map(s=>s.length)
    const total=sizes.reduce((n,k)=>n*k,1)
    const threads=input.quick?1:Math.max(1,Math.min(parallelism,navigator.hardwareConcurrency||1,Math.max(...sizes),
      Math.ceil(total/40000)))
    const done=new Array<number>(threads).fill(0)
    let processed=0,pruned=0,bounded=0,finished=0,closed=false
    const close=()=>{
      closed=true
      signal.removeEventListener('abort',abort)
      for(const worker of workers)worker.terminate()
    }
    function fail(e:unknown) {if(!closed){close();reject(e)}}
    function abort(){fail(new DOMException('已停止计算','AbortError'))}
    if(signal.aborted)return abort()
    signal.addEventListener('abort',abort,{once:true})
    try{
      for(let i=0;i<threads;i++) {
        const worker=new Worker(new URL('../workers/fast-optimization.worker.ts',import.meta.url),{type:'module'})
        workers.push(worker)
        worker.onerror=e=>fail(Error(e.message||'本地计算线程无法启动'))
        worker.onmessageerror=()=>fail(Error('无法读取本地计算结果'))
        worker.onmessage=(event:MessageEvent<Reply>)=>{
          if(closed)return
          const msg=event.data
          if(msg.type==='error')return fail(Error(msg.message))
          if(msg.type==='progress'){
            done[i]=msg.processedCount
            progress(done.reduce((a,b)=>a+b,0)/Math.max(1,total))
            return
          }
          results.push(...msg.builds)
          processed+=msg.stats.totalProcessed
          pruned+=msg.stats.prunedCount
          bounded+=msg.stats.bounded
          if(++finished!==threads)return
          if(!input.quick&&processed+pruned!==total)return fail(Error('搜索分片计数不一致，结果未采用'))
          close()
          resolve({builds:results.sort(compareBuilds).slice(0,input.topN),
            total,processed,pruned,bounded,threads,elapsed:performance.now()-start})
        }
        worker.postMessage({...input,totalWorkers:threads,workerId:i})
      }
    }catch(e){ fail(e) }
  })
}
