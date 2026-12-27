import type { DiscData, OptimizationBuildResult } from '../types/precomputed'

// One fixed rounding rule for worker cutoffs and the final merge. Avoid non-transitive
// epsilon comparisons. Keep the original floating-point score for display.
function orderScore(score: number): number {
  return Math.round(score * 1e7)
}

export function compareBuilds(a: Pick<OptimizationBuildResult, 'damage'|'discIds'>,
                              b: Pick<OptimizationBuildResult, 'damage'|'discIds'>): number {
  const diff = orderScore(b.damage) - orderScore(a.damage)
  if (diff) return diff
  for (let slot = 0; slot < 6; ++slot) {
    if (a.discIds[slot] !== b.discIds[slot]) return a.discIds[slot] < b.discIds[slot] ? -1 : 1
  }
  return 0
}

type Row = { score: number; discs: DiscData[] }

function better(score: number, discs: DiscData[], other: Row): boolean {
  if (score !== other.score) return score > other.score
  for (let i = 0; i < 6; ++i) {
    if (discs[i].id !== other.discs[i].id) return discs[i].id < other.discs[i].id
  }
  return false
}

// Root is the worst retained row. Candidate arrays are borrowed from the search
// and copied only when retained. No multiplier snapshots are needed for rejected rows.
export class TopBuilds {
  private readonly rows: Row[] = []
  private readonly capacity: number

  constructor(k: number) {
    if (!Number.isSafeInteger(k) || k < 1) throw Error('返回数量必须为正整数')
    this.capacity = k
  }

  get cutoff() {
    return this.rows.length<this.capacity ? -Infinity : this.rows[0].score/1e7
  }

  offer(damage: number, discs: DiscData[]) {
    if (!Number.isFinite(damage)) throw Error('出现无法计算的分数，请检查输入数值')
    const score = orderScore(damage)
    const heap = this.rows
    if (heap.length < this.capacity) {
      let child = heap.length
      while (child > 0) {
        const parent = (child-1) >> 1
        const p = heap[parent]
        if (!better(p.score, p.discs, { score, discs })) break
        heap[child] = p
        child = parent
      }
      heap[child] = { score, discs: discs.slice() }
    } else if (better(score, discs, heap[0])) {
      let i = 0
      const replace = heap[0]
      while (i * 2 + 1 < heap.length) {
        let child = i * 2 + 1
        const l = heap[child]
        if (child + 1 < heap.length && better(l.score,l.discs,heap[child+1])) ++child
        if (!better(score,discs,heap[child])) break
        heap[i] = heap[child]
        i = child
      }
      replace.score = score
      for (let s = 0; s < 6; ++s) replace.discs[s] = discs[s]
      heap[i] = replace
    }
  }

  results(detail: (discs: DiscData[]) => OptimizationBuildResult): OptimizationBuildResult[] {
    return this.rows.map(row => detail(row.discs)).sort(compareBuilds)
  }
}
