import type { SaveDataZod } from '../model/save-data-zod'
import type { ImportOptions } from '../model/import-result'

type Metadata = Record<string, unknown>

export function assessCoverage(data: SaveDataZod, options: ImportOptions, errorCount = 0) {
  const audit = data.audit ?? {}
  const root = data as unknown as Metadata
  const flags = [root, audit, root.metadata, root.meta, root.scan, root.config]
    .filter((r): r is Metadata => !!r && typeof r === 'object')
  const file = options.fileName ?? ''
  const scanner = !data.optimizerExport && (
    /^inventory(?:_partial)?(?:_|\.)/i.test(file) ||
    [data.discs, data.wengines, data.characters].some(items =>
      items?.some(row => /^zzz_(?:disc|agent|wengine)_\d+$/.test(row?.id))))
  const notices: string[] = []
  const count = data.discs?.length ?? 0
  const incomplete = flags.some(o =>
    ['partial','incremental','is_incremental','isIncremental','only_max_level_drive_disk',
      'onlyMaxLevel','only_max_level','filtered','is_partial','isPartial','incremental_scan'].some(key =>
      key in o && !([false,0,null,'false',''] as unknown[]).includes(o[key])) ||
    ['scanMode','scan_mode','mode','type','export_type'].some(key =>
      /increment|partial|delta|filtered|增量|仅满级/i.test(String(o[key]))) ||
    o.complete === false || o.full_scan === false)
  const interrupted = /inventory_partial|incremental/i.test(file) || incomplete
  const mismatch = !!audit.stop_reason || (audit.scanned_slots != null && audit.scanned_slots !== count) ||
    (audit.delta != null && audit.delta !== 0) ||
    (audit.exported != null && audit.exported !== count) ||
    (audit.game_total != null && audit.game_total !== count)
  const verified = !data.optimizerExport && count > 0 && audit.exported === count &&
    audit.game_total === count && audit.delta === 0
  const coverage = interrupted || mismatch ? 'partial' : verified ? 'complete' : 'unknown'
  if (interrupted) notices.push('中断、筛选或增量扫描。缺项不代表已经删除。')
  if (mismatch) notices.push('数量审计不一致，按部分扫描合并。')
  if (coverage === 'unknown') notices.push('缺少可核实的全量盘数，保留未扫描到的项目。')
  if (scanner) notices.push('扫描序号不是固定 ID。扫描器写入的未锁定、未弃置、潜能 0 和空穿戴位置不能清除已有信息。')
  if (errorCount) notices.push('解析失败的条目保留在导出的 unresolved 中，不参与计算。')
  const canDeleteMissing = !options.autoSync && coverage === 'complete' && !errorCount && options.detectDups
  if (options.deleteNotInImport && !canDeleteMissing) notices.push('未执行缺项删除。仅数量一致、可去重且无错误的全量驱动盘可清理。')
  return { scanner, coverage, notices, canDeleteMissing } as const
}
