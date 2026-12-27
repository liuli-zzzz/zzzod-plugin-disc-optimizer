export interface Mindscape {
  name: string
  effect: string
  story: string
}

// Keep the words inside resource tags. Vue renders these strings as text only.
function plain(value: unknown): string {
  if (typeof value !== 'string') return ''
  return value
    .replace(/<IconMap:Icon_Normal>/g, '普通攻击键')
    .replace(/<IconMap:Icon_SpecialReady>/g, '强化特殊技键')
    .replace(/<\/?(?:color|Term)(?:[=:][^>]*)?>/gi, '')
    .replace(/\{[MF]#([^}]+)\}\{[MF]#([^}]+)\}/g, '$1／$2')
    .trim()
}

export function readMindscapes(detail: { Id: number | string, Talent?: Record<string,
  { Level: number, Name: string, Desc: string, Desc2: string }> }, id: string): Mindscape[] {
  if (String(detail.Id) !== id) throw Error('角色资料不匹配')
  return Array.from({length: 6}, (_, index) => {
    const level = index + 1
    const row = detail.Talent?.[level]
    if (!row || row.Level !== level) throw Error('影画等级缺失')
    const entry = {name: plain(row.Name), effect: plain(row.Desc), story: plain(row.Desc2)}
    if (!entry.name || !entry.effect || !entry.story) throw Error('影画资料不完整')
    return entry
  })
}
