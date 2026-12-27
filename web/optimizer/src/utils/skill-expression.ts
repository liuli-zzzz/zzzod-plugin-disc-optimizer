import { SkillPropType } from '../model/skill'

type Parameters = Record<string, {
  DamagePercentage:number
  DamagePercentageGrowth:number
  StunRatio:number
  StunRatioGrowth:number
}>

/** The data contains sums of weighted references. Only accept this grammar. */
export function skillRatio(text:string, params:Parameters, prop:SkillPropType, level:number) {
  if (!Number.isInteger(level) || level<1 || level>16 || !text || text.length>2048)
    throw Error('技能等级或表达式无效')
  const input=text.replace(/\s+/g,'')
  let cursor=0
  function term(depth:number):number {
    if(depth>10)throw Error('技能表达式嵌套过深')
    let n:number
    const token=/^\{Skill:(\d+),Prop:(100[12])\}/.exec(input.slice(cursor))
    if(token) {
      const row=params[token[1]]
      if(!row || Number(token[2])!==prop)throw Error('缺少技能参数或属性不匹配 '+token[1])
      const base=prop===SkillPropType.DAMAGE?row.DamagePercentage:row.StunRatio
      const growth=prop===SkillPropType.DAMAGE?row.DamagePercentageGrowth:row.StunRatioGrowth
      if(!Number.isFinite(base)||!Number.isFinite(growth))throw Error('缺少技能倍率或成长值 '+token[1])
      n=(base+(level-1)*growth)/10000
      cursor+=token[0].length
    }else{
      if(input[cursor++]!=='{')throw Error('不支持的技能表达式 '+text)
      n=sum(depth+1)
      if(input[cursor++]!=='}')throw Error('技能表达式括号不配对')
    }
    while(input[cursor]==='*'||input[cursor]==='/') {
      const op=input[cursor++]
      const value=/^\d+(?:\.\d+)?/.exec(input.slice(cursor))
      if(!value || Number(value[0])<=0)throw Error('未知技能系数或除数为零')
      cursor+=value[0].length
      n=op==='*'?n*Number(value[0]):n/Number(value[0])
    }
    return n
  }
  function sum(depth:number) {
    let result=term(depth)
    while(input[cursor]==='+'){cursor++;result+=term(depth)}
    return result
  }
  const ratio=sum(0)
  if(cursor!==input.length || !Number.isFinite(ratio) || ratio<0)throw Error('无效的技能倍率 '+text)
  return ratio
}
