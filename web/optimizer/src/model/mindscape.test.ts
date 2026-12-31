import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { readMindscapes } from './mindscape'

function load(path: string) {
  return JSON.parse(readFileSync('../../disc_optimizer/site/game-data/' + path + '.json','utf8'))
}

describe('影画只读资料', () => {
  it('校验实际加载的全部 65 人、390 条影画和游戏标记', () => {
    const live = load('versions/3.4/character')
    const roster = {...load('character'), ...live}
    expect(Object.keys(roster)).toHaveLength(65)
    for (const id of Object.keys(roster)) {
      const detail = load((id in live ? 'versions/3.4/' : '') + 'character/' + id)
      const rows = readMindscapes(detail,id)
      expect(rows).toHaveLength(6)
      for (const [index,row] of rows.entries()) {
        expect(row.name).toBe(detail.Talent[index+1].Name.trim())
        expect(row.effect+row.story).not.toMatch(/<[^>]+>|\{[FM]#/)
      }
    }
  })
  it('保留按键语义，缺失或串角时拒绝展示', () => {
    const data = load('character/1411')
    expect(readMindscapes(data,'1411').some(r=>r.effect.includes('普通攻击键'))).toBe(true)
    expect(()=>readMindscapes(data,'1412')).toThrow()
    delete data.Talent['2']
    expect(()=>readMindscapes(data,'1411')).toThrow()
  })
})
