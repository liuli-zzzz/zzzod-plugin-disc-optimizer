// 老扫描器用 0 同时表示未识别和 00/10，只有带读数依据的 0 才参与实际面板。
export const validEngineLevel = (level:number, known?:boolean) =>
  Number.isInteger(level) && known !== false && level <= 60 && (level >= 1 || (level === 0 && known === true))

export const engineLevelLabel = (engine:{level:number,levelKnown?:boolean}) =>
  validEngineLevel(engine.level,engine.levelKnown) ? 'Lv.'+engine.level : '等级未识别'
