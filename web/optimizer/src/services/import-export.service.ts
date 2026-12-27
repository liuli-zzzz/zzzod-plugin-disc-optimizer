/**
 * 导入导出服务
 *
 * 负责存档数据的导入导出和合并逻辑
 */

import type { SaveDataZod } from '../model/save-data-zod';
import type { ImportOptions, ImportResult, ParseErrorEntry } from '../model/import-result';
import { DEFAULT_IMPORT_OPTIONS } from '../model/import-result';
import { mergeZodData } from './merge.service';
import { zodParserService } from './zod-parser.service';
import { saveDataService } from './save-data.service';

/**
 * 导入导出服务
 */
class ImportExportService {
  private static instance: ImportExportService;

  private constructor() {}

  static getInstance(): ImportExportService {
    if (!ImportExportService.instance) {
      ImportExportService.instance = new ImportExportService();
    }
    return ImportExportService.instance;
  }

  /**
   * 导出单个存档为 JSON 字符串
   */
  exportAsZod(rawSave: SaveDataZod): string {
    return JSON.stringify(rawSave, null, 2);
  }

  /**
   * 导出所有存档为 JSON 字符串
   */
  exportAll(rawSaves: Map<string, SaveDataZod>): string {
    const dataToSave = Object.fromEntries(rawSaves.entries());
    return JSON.stringify(dataToSave, null, 2);
  }

  /**
   * 解析并验证导入数据
   * @throws 如果数据格式无效
   */
  parseImportData(data: any): SaveDataZod {
    if (!saveDataService.isZodSaveData(data)) {
      throw new Error('Invalid ZOD data');
    }
    return saveDataService.normalizeZodData(data as SaveDataZod);
  }

  /**
   * 计算导入合并结果
   * 用于预览和实际导入
   */
  async computeMerge(
    importData: SaveDataZod,
    existingData: SaveDataZod | undefined,
    options: ImportOptions = DEFAULT_IMPORT_OPTIONS
  ): Promise<{ merged: SaveDataZod; result: ImportResult }> {
    // 先解析导入数据，收集解析错误
    const normalized = this.parseImportData(importData)
    const parseErrors: ParseErrorEntry[] = []
    const rows = new Map<object,ParseErrorEntry['rawData']>()
    function validateIds<T extends ParseErrorEntry['rawData']>(items:T[], originals:T[], type:ParseErrorEntry['type']) {
      const seen = new Set<string>()
      return items.filter((item,i) => {
        const rawData = originals[i]
        rows.set(item,rawData)
        if (typeof item.id === 'string' && item.id.trim() && !seen.has(item.id)) {
          seen.add(item.id)
          return true
        }
        parseErrors.push({type,id:String(item.id ?? ''),rawData,displayName:type+' #'+(i+1),
          errorMessage:'缺少 ID 或文件内 ID 重复，保留原始记录'})
        return false
      })
    }
    normalized.discs = validateIds(normalized.discs,importData.discs,'disc')
    normalized.characters = validateIds(normalized.characters,importData.characters,'character')
    normalized.wengines = validateIds(normalized.wengines,importData.wengines,'wengine')
    const parsed = await zodParserService.parseZodDataWithErrors(normalized)
    for (const e of parsed.errors) parseErrors.push({...e,rawData: rows.get(e.rawData) ?? e.rawData})
    const valid: SaveDataZod = {
      ...normalized,
      discs: normalized.discs.filter(d => parsed.driveDisks.has(d.id)),
      characters: normalized.characters.filter(c => parsed.agents.has(c.id)),
      wengines: normalized.wengines.filter(w => parsed.wengines.has(w.id)),
    }
    // A failed input ID says nothing about an existing item with the same serial.
    const { merged, result } = mergeZodData(valid,existingData && saveDataService.normalizeZodData(existingData),options,parseErrors,importData)

    result.discs.import = importData.discs?.length ?? 0;
    result.characters.import = importData.characters?.length ?? 0;
    result.wengines.import = importData.wengines?.length ?? 0;

    // 收集无效条目用于 UI 展示
    const invalidDiscs: any[] = [];
    const invalidCharacters: any[] = [];
    const invalidWengines: any[] = [];

    for (const e of parseErrors) {
      if (e.type === 'disc') invalidDiscs.push(e.rawData);
      if (e.type === 'character') invalidCharacters.push(e.rawData);
      if (e.type === 'wengine') invalidWengines.push(e.rawData);
    }

    result.discs.invalid = invalidDiscs as any;
    result.characters.invalid = invalidCharacters as any;
    result.wengines.invalid = invalidWengines as any;

    return { merged, result };
  }
}

export const importExportService = ImportExportService.getInstance();
