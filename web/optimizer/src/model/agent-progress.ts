import type { ZodCharacterData as Row } from './save-data-zod'

export const coreLabels=['未知','未解锁','A','B','C','D','E','F'] as const
/** The workbench plans for full core even if a scan has no skill data.
 * This assumption must never flow back through progressFields or a merge. */
export function calculationCore(preview?:number){
  if(preview===undefined)return 7
  if(!Number.isInteger(preview)||preview<1||preview>7)throw Error('请核对试算核心技等级')
  return preview
}
export type AgentProgress={core?:number;mindscape?:number}
const valid=(n:number,lo:number,hi:number)=>Number.isInteger(n)&&n>=lo&&n<=hi

/** Old fast scans wrote a pair of zeroes without ever opening either page.
 * A confirmed M0 is meaningful. Core 0 is never a valid core level in ZOD. */
export function progressOf(row:Row,scanner=/^zzz_agent_/.test(row.id)):AgentProgress {
  const placeholder=scanner&&row.core===0&&row.mindscape===0&&row.mindscapeKnown!==true
  return {
    core:row.coreKnown!==false&&valid(row.core,1,7)?row.core:undefined,
    mindscape:!placeholder&&row.mindscapeKnown!==false&&valid(row.mindscape,0,6)?row.mindscape:undefined,
  }
}

export function progressFields({core,mindscape}:AgentProgress){
  if(core!==undefined&&!valid(core,1,7))throw Error('无效的核心技等级')
  if(mindscape!==undefined&&!valid(mindscape,0,6))throw Error('无效的影画等级')
  return {core:core??0,mindscape:mindscape??0,coreKnown:core!==undefined,mindscapeKnown:mindscape!==undefined}
}

export function mergedProgress(next:Row,old:Row|undefined,scanner:boolean) {
  const fresh=progressOf(next,scanner||/^zzz_agent_/.test(next.id))
  const prior=old?progressOf(old):{}
  // Keep legacy rows byte-for-byte compatible when neither input needs a
  // marker and both values are unambiguous.
  if(fresh.core!==undefined&&fresh.mindscape!==undefined&&
    next.coreKnown===undefined&&next.mindscapeKnown===undefined&&
    old?.coreKnown===undefined&&old?.mindscapeKnown===undefined)return {}
  return progressFields({core:fresh.core??prior.core,mindscape:fresh.mindscape??prior.mindscape})
}
