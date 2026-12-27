import { PropertyType as T } from '../model/base'

// Our 3.4 starting points, not a damage ranking. Stable game IDs only.
// Short set codes below are expanded to the 5-digit equipment keys on load.
export interface DiscGuide {
  name:string
  aim:string
  four:string[]
  two:string[]
  main:Record<number,T[]>
  subs:T[]
  note:string
  sources:string[]
}
// User preference for comparing equal rolls. This is not a skill threshold.
export const remielleAttackPreference=3500
export const guideVersion='3.4'
export const checkedOn='2026-12-26'
// Version of the Potential system entry. Ellen and Soldier 0 also had earlier revisions.
export const potentialSince:Readonly<Record<string,string>>={
  1041:'2.5',1171:'2.5',1181:'2.5',1191:'2.5',1381:'2.5',
  1141:'2.6',1201:'2.6',1021:'3.1',1211:'3.1',1261:'3.1',
  1101:'3.2',1331:'3.4',1391:'3.4',
}
export const potentialReference='https://senseos.gg/guides/zenless-zone-zero/zenless-zone-zero-agent-potential/'
const {CRIT_:crit,CRIT_DMG_:cd,ATK_:atk,DEF_:def,HP_:hp,PEN_:pen,ANOM_PROF:ap,
  ANOM_MAS_:mastery,IMPACT_:impact,ENER_REGEN_:energy,PHYSICAL_DMG_:physical,
  ELECTRIC_DMG_:electric,FIRE_DMG_:fire,ETHER_DMG_:ether,ICE_DMG_:ice,WIND_DMG_:wind}=T
const offense=[crit,cd,atk,T.PEN,T.ATK]
const anomaly=[ap,atk,T.PEN,T.ATK]
const power=[atk,T.ATK,ap,T.PEN]
const health=[hp,T.HP,crit,cd]
const vanguard=[crit,def,cd,T.PEN,T.DEF]
const sets=(codes:number[])=>codes.map(c=>c+'00')

function entry(name:string,slug:string,aim:string,four:number[],two:number[],
  d4:T[],d5:T[],d6:T[],subs:T[],note:string,sources:string[]=[]):DiscGuide {
  return {name,aim,four:sets(four),two:sets(two),main:{4:d4,5:d5,6:d6},subs,note,
    sources:[...(slug?['https://www.prydwen.gg/zenless/characters/'+slug]:[]),...sources]}
}
const stun=(name:string,slug:string,element:T,note:string)=>
  entry(name,slug,'击破与增益',[332,328,319],[312,316],[crit,cd],[element,atk],[impact],offense,note)
const rupture=(name:string,slug:string,element:T,note:string)=>
  entry(name,slug,'贯穿伤害',[331],element===fire?[327,310,322,337]:element===ice?[327,310,337]:[310,327],[crit,cd],[element,hp],[hp],[crit,cd,hp,T.HP,atk],note)
const assault=(name:string,slug:string,two:number[],note:string)=>
  entry(name,slug,'强击积蓄',[326],[...two],[ap],[pen,physical,atk],[mastery],anomaly,note)

export const discGuides:Readonly<Record<string,DiscGuide>>={
  1011:entry('安比','anby-demara','击破与增益',[312,332],[316,324,312,310],[crit,cd,atk],[electric,atk],[impact],[crit,cd,atk],
    '6 号优先冲击力。震星四件适合专注击破，山大王需要暴击和触发条件。'),
  1021:entry('猫又','nekomata','物理直伤',[310,326],[327,311,326],[cd,crit],[physical,pen,atk],[atk],offense,
    '啄木鸟需要不同招式暴击。强击稳定时可比较獠牙，减防队可手选物伤优先。'),
  1031:entry('妮可','nicole-demara','常规辅助 · 套装与回能',[334,328,316],[316,334,330,318],[ap,atk],[ether,atk],[energy],anomaly,
    '按常用触发条件选支援四件套，优先保留已穿盘。月光骑士颂看强化特殊技或终结技，静听嘉音看快速支援，摇摆爵士看连携或终结技。队友已带同名增益时换一套。',
    ['https://wiki.biligame.com/zzz/妮可德玛拉','https://wiki.biligame.com/zzz/月光骑士颂','https://www.icy-veins.com/zenless-zone-zero/nicole-demara-guide-best-builds']),
  1041:entry('「11号」','soldier-11','火力输出',[310,333,322],[327,322,311,310],[crit,cd],[fire,pen,atk],[atk],offense,
    '持续普攻试拂晓生花，稳定灼烧时可比较炎狱。暴击率须结合局内增益看是否溢出。'),
  1051:rupture('伊德海莉','yidhari',ice,'生命与双暴兼顾，云岿如我的叠层要结合实际招式，避免给贯穿伤害堆穿透率。'),
  1061:entry('可琳','corin','失衡爆发',[326,314,310],[310,327,314,326],[crit,cd],[physical,pen,atk],[atk],[crit,cd,atk,T.PEN],
    '核心成长提供暴伤，4 号优先补暴击。强击覆盖不足可比较激素或啄木鸟四件。'),
  1071:entry('凯撒','caesar','护盾与击破',[319,316],[312,316],[crit,atk,hp],[physical,atk,hp],[impact],[crit,atk,cd,hp],
    '6 号冲击力影响荣光之盾。原始朋克的团队效果不能重复叠加。'),
  1081:entry('比利','billy-kid','物理直伤',[310,311,314],[327,326,314,310],[crit,cd],[physical,pen,atk],[atk],[crit,cd,atk,T.PEN],
    '常规物理直伤可以保留穿透。与妮可组队时，可手选优先物伤。'),
  1091:entry('雅','miyabi','烈霜 · 比较 5 号位路线',[327,310,325],[325,310,328,311],[crit,cd,atk],[ice,pen,atk],[atk],
    [crit,cd,atk,ap,T.ATK,T.PEN],'穿透率 5 号可配河豚电音两件。冰伤和攻击也是可选路线。二影入场加 15% 暴击率。80% 是烈霜积蓄转化上限，折枝的暴击加成有时限。',
    ['https://wiki.biligame.com/zzz/雅','https://news.17173.com/content/07212025/181801368.shtml','https://www.hoyolab.com/article/35640018','https://wiki.biligame.com/zzz/折枝剑歌']),
  1101:entry('珂蕾妲','koleda','短时击破',[332,344,312],[312,316,310],[crit],[fire,atk],[impact],offense,
    '优先提高冲击力。强化特殊技不够用时比较回能两件，兼顾山大王的增益窗口。'),
  1111:entry('安东','anton','感电直伤',[324,310],[310,327,324],[crit,cd],[electric,pen,atk],[atk,energy],[crit,cd,atk,T.PEN],
    '感电覆盖稳定时考虑雷暴四件，否则可比较啄木鸟。循环紧张时再考虑 6 号回能。'),
  1121:entry('本','ben','护盾与回能',[319,316,315],[315,316],[def],[def,fire],[def,energy],[def,T.DEF,atk,crit],
    '护盾存在时的团队暴击增益不依赖本的双暴。6 号防御提高盾量，回能盘改善循环。'),
  1131:entry('苍角','soukaku','攻击增益与冰积蓄',[328,334,316,313],[314,316,328,330],[atk],[atk],[energy,atk,mastery],[atk,T.ATK,crit,cd],
    '冰队想加快冻结可用自由蓝调。只看攻击支援时优先补够攻击与回能，再考虑双暴。'),
  1141:entry('莱卡恩','lycaon','击破与增益',[332,312,328],[312,310,316],[crit,atk],[ice,atk],[impact,energy],offense,'优先 6 号冲击。嘉音快速支援路线循环不足时再考虑回能。'),
  1151:entry('露西','lucy','攻击支援',[328,334,316],[316,314,328],[atk],[atk],[energy,atk],[atk,T.ATK,crit,cd],
    '先满足攻击增益需求和强化特殊技循环，达到技能上限且循环足够就停。'),
  1161:entry('莱特','lighter','击破与增益',[332,312],[312,310,316],[crit,cd,atk],[fire,atk],[impact],[crit,atk,cd],
    '优先保留冲击力盘。昂扬的冰火伤增益取决于战斗中的冲击力和层数。'),
  1171:entry('柏妮思','burnice','后台灼烧',[318,313],[316,334,330],[ap],[fire,pen,atk],[energy,mastery],anomaly,
    '火异常积蓄吃紧时先试自由蓝调，后台伤害占比高时可留混沌爵士，注意回能。'),
  1181:entry('格莉丝','grace-howard','感电与异放',[324,318],[311,313,330],[ap,atk],[pen,electric,atk],[mastery,atk],anomaly,
    '感电持续时先试雷暴，频繁切入用强化特殊技时试混沌爵士。选择打法可调整优先套装。',
    ['https://zenless.hoyoverse.com/zh-cn/news/161692','https://astravoy.net/zh-Hans/zzz/agents/grace']),
  1191:entry('艾莲','ellen','冰属性爆发',[310,325],[311,327,325,310],[atk,cd,crit],[pen,ice,atk],[atk],[cd,crit,atk,T.PEN,T.ATK],
    '持续站场可比啄木鸟，稳定触发冻结时比较极地，保留常态暴击。'),
  1201:entry('悠真','harumasa','冲刺爆发',[329,324],[327,311,310,329],[cd,atk],[electric,pen,atk],[atk],[crit,atk,cd,T.ATK,T.PEN],
    '队友能维持感电时试雷暴。冲刺攻击占比高且感电间断时试如影相随。'),
  1211:entry('丽娜','rina','穿透支援',[334],[311],[atk,ap,crit],[pen],[energy],[ap,crit,atk,cd,T.PEN],
    '5 号穿透率和河豚两件优先留给分享穿透的打法，6 号回能帮助衔接增益。'),
  1221:entry('柳','yanagi','电异常与紊乱',[318,341,313],[313,330,311,324],[ap],[pen,electric,atk],[mastery,atk],anomaly,
    '切入就用强化特殊技可试混沌爵士。上电已足够快时，再比较 6 号攻击。'),
  1241:entry('朱鸢','zhu-yuan','失衡爆发',[323,310],[310,327,311,323],[cd,atk,crit],[ether,atk,pen],[atk],[cd,atk,crit],
    '同时核对额外能力和队友的暴击增益。与妮可组队时留意减防对 5 号穿透收益的影响。'),
  1251:entry('青衣','qingyi','击破与增益',[312,332],[312,310,324],[crit,atk],[electric,atk],[impact],[crit,atk,cd],
    '6 号优先冲击力。采用山大王四件时，还要核对初始暴击是否达到 50%。'),
  1261:assault('简','jane-doe',[313,318,330],'先保证异常精通与掌控。獠牙要在同一目标强击后生效，频繁换怪时覆盖会变。'),
  1271:entry('赛斯','seth','护盾与电异常',[319,316,328],[316,314,328],[atk],[atk],[energy,atk],[atk,T.ATK],
    '初始攻击决定护盾量。6 号在回能和攻击间取舍，固定精通增益不随自身精通提高。'),
  1281:entry('派派','piper','强击积蓄',[326,313,318],[313,330,316],[ap],[physical,atk,pen],[mastery,energy],[ap,atk,T.ATK,T.PEN],
    '强击优先精通和掌控。若强化特殊技难以衔接，再比较回能盘。'),
  1291:entry('雨果','hugo','切入爆发',[314,310,325],[327,310,325],[crit,cd],[ice,atk],[atk],[crit,cd,atk],
    '暗渊回响期间与普通输出的暴击上限不同。激素四件的空窗期需结合切人节奏。'),
  1301:entry('奥菲丝&「鬼火」','orphie-and-magus','后台追加',[329],[316,322,327],[cd,atk,crit],[fire,atk],[energy],[cd,atk,crit],
    '6 号回能影响团队攻击增益。如影四件的暴击增益需要追加或冲刺攻击命中并叠层。'),
  1311:entry('耀嘉音','astra-yao','快速支援与攻击增益',[328,334],[316,334,314],[atk],[atk],[energy,atk],power,
    '能频繁触发快速支援时试静听嘉音。先保证增益循环，攻击到达技能需求后再调整回能。'),
  1321:entry('伊芙琳','evelyn','切入与连携',[314,311,310],[310,327,311,322],[cd,crit,atk],[pen,fire,atk],[atk],offense,
    '核对已有暴击率和切入时机。切入增益难覆盖连携时比较河豚，优先利用现有双暴盘。'),
  1331:entry('薇薇安','vivian','后台异常',[330],[318,313,323,328,311],[ap],[pen,ether,atk],[mastery],anomaly,
    '按加强后后台打法选盘。队友能频繁用强化特殊技时法厄同更合适，优先看异常精通。',
    ['https://zenless.hoyoverse.com/zh-tw/news/167537']),
  1341:entry('照','zhao','生命与团队增益',[337,319,316],[331,337,316],[hp],[hp],[hp],[hp,T.HP],
    '初始生命达到 27000 后，帷幕的团队增伤封顶。局内生命加成单独计算。'),
  1351:entry('波可娜','pulchra','击破与强击积蓄',[332,319,329],[312,310,316],[crit,atk],[physical,atk],[impact,energy],[crit,atk,cd],
    '检查同队是否已有山大王或原始朋克。辅助路线优先保证击破与循环。'),
  1361:entry('「扳机」','trigger','后台击破',[332,329,328,319],[312,310,316],[crit],[electric,atk],[impact],offense,
    '暴击率影响击破表现。4 号先留暴击率盘，6 号冲击力，避免只按个人直伤换盘。'),
  1371:rupture('仪玄','yixuan',ether,'优先生命和双暴，5 号按现有以太伤和生命盘的副词条选择。贯穿伤害不靠穿透率。'),
  1381:entry('零号·安比','anby-demara-soldier-0','追加攻击',[329],[327,310,324],[cd,crit],[electric,pen,atk],[atk],offense,
    '根据追加攻击的命中频率设置如影相随层数。注意与击破安比的盘位需求分开。'),
  1391:entry('橘福福','ju-fufu','后台击破 · 攻击与暴击门槛',[332,344,316],[312,310,328,316],[crit,atk],[atk],[impact,atk,energy],
    [crit,atk,T.ATK,cd],'山大王与赤翼夜曲四件的额外增益都看 50% 暴击率。赤翼只给锐化输出提供团队增益。虎啸看初始攻击力，超过 2800 后每满 100 提升一档，3400 封顶。',
    ['https://zenless.hoyoverse.com/zh-tw/news/167537','https://wiki.biligame.com/zzz/山大王','https://zzz.gachabase.net/drive-discs/release/3.4.0/20992092?lang=chs','https://news.17173.com/content/06302025/183626726.shtml','https://ol.3dmgame.com/gl/309586.html']),
  1401:assault('爱丽丝','alice',[330,311,313,328],'先看掌控能否跟上强击节奏。5 号穿透率、物伤与攻击可结合副词条和敌防取舍。'),
  1411:entry('柚叶','ukinami-yuzuha','异常支援',[334,328],[330,328,318],[atk,ap],[atk,pen],[mastery,atk],power,
    '先看攻击增益与异常掌控。掌控充足、攻击不足时可换 6 号攻击，注意支援套装重复。'),
  1421:entry('潘引壶','pan-yinhu','攻击支援',[328,316,319],[314,328,316],[atk],[atk],[atk,energy],[atk,T.ATK],
    '零影和六影的通窍都在 3000 初始攻击时封顶。达到后可以保留材料。'),
  1431:entry('叶瞬光','ye-shunguang','帷幕输出',[335],[327,311,328,326],[cd,atk],[pen,atk,physical],[atk],[cd,crit,atk,T.PEN,T.ATK],
    '核对帷幕覆盖与开启者。暴击加成稳定时比较攻击和暴伤，避免按常驻满增益筛掉好盘。'),
  1441:rupture('真斗','manato',fire,'优先生命和双暴，火伤主属性较弱时可试生命盘。云岿层数按实际窗口选。'),
  1451:entry('卢西娅','lucia','生命支援',[334],[331,337],[hp],[hp],[hp,energy],health,
    '优先初始生命，先看三张生命主属性能否支持增益，再比较双暴。'),
  1461:entry('「席德」','seed','普攻直伤',[333],[310,327,324],[crit,cd],[electric,atk],[atk],[crit,cd,atk],
    '双强攻队伍先确认正兵人选。5 号优先比较电伤与攻击。'),
  1471:rupture('般岳','banyue',fire,'贯穿输出先留 6 号生命，暴击率充足时可将 4 号换暴伤。'),
  1481:entry('琉音','dialyn','击破与回能',[332],[310,316,312],[crit],[physical,atk],[impact,energy],[crit,atk,cd],
    '初始暴击在 50% 到 100% 之间时可额外转化冲击力，超过 100% 不再提高转化。'),
  1491:entry('千夏','sunna','攻击支援',[334,328,316],[314,328,316],[atk],[atk],[atk,energy],power,
    '循环不稳时优先 6 号回能和回能两件，攻击增益未达需求时可换攻击两件。'),
  1501:entry('爱芮','aria','以太异常',[336],[330,313,318],[ap],[ether,atk],[mastery],[ap,atk,T.ATK],
    '6 号掌控影响异放倍率。4 号优先考虑异常精通。'),
  1511:entry('南宫羽','nangong-yu','掌控转冲击',[330,336],[316,313],[ap],[ether,atk],[mastery,impact],[ap,atk,crit,cd],
    '优先比较掌控与冲击 6 号，初始值和转化后的估算分开显示。'),
  1521:entry('希希芙','cissia','仅展示 · 回能与电输出',[333],[316,310,327],[crit,cd],[electric,atk],[energy,atk],[crit,cd,atk],
    '公开配装参考。循环吃紧可比较回能盘。若已有稳定回能来源，再看攻击盘。'),
  1531:entry('星徽·比利','billy-starlight','仅展示 · 贯穿伤害',[331],[327,310,337],[cd,crit],[physical,hp],[hp],[crit,cd,hp,T.HP,atk],
    '公开配装参考。命破路线优先比较生命和物伤。贯穿力按基础换算展示，不把穿透计入贯穿伤害。'),
  1541:entry('普罗米娅','promeia','仅展示 · 冰异常',[338,330],[313,318,330],[ap],[ice,atk],[mastery,atk],[ap,atk,T.ATK],
    '公开配装参考。优先对照精通、掌控和冰伤。音擎归属不明时先核对穿戴。'),
  1551:entry('佩洛伊斯','pyrois','仅展示 · 以太直伤',[340],[310,311,327],[crit,cd],[ether,pen,atk],[atk,energy],[crit,cd,atk,T.PEN],
    '公开配装参考。比较以太伤、暴击和攻击。若循环吃紧，再核对 6 号回能。'),
  1561:entry('维琳娜','velina','风异常与回能',[339],[313,316,318],[ap],[wind,atk,pen],[mastery,energy,atk],[ap,atk,T.ATK,T.PEN],
    '优先用回能 6 号补核心转化。先保精通、风伤与转化后的掌控。'),
  1571:entry('诺姆','norma','仅展示 · 击破与回能',[332,344],[312,316,310],[crit,cd],[fire,atk],[impact,energy],[crit,atk,cd],
    '公开配装参考。山大王四件需要 50% 初始暴击。先核对音擎提供的基础属性。'),
  1581:entry('蕾米埃尔','remielle','流明异常 · 三异常队',[341],[313,318,314],[ap,atk],[atk,pen],[atk,mastery],[ap,atk,T.ATK,T.PEN],
    '默认三异常队，初始攻击约 3500 后同档优先精通。当前没有流明伤害主属性盘。5 号可对照攻击和穿透，避免套用其他属性的伤害加成。'),
  1591:entry('希格莉德','sigrid','仅展示 · 冰属性爆发',[333],[311,327,310],[cd,crit],[ice,pen,atk],[atk],[cd,atk,T.PEN,crit],
    '公开配装参考。先核对战斗中的暴击来源，再比较 4 号暴伤和暴击。'),
  1601:entry('挽昼','sunbringer','火属性锐化',[343,342],[310,322,342,311],[crit,def],[fire],[def],vanguard,
    '星之碑的无视防御仅作用于火属性锐化。锐暴仍可从超过 100% 的暴击率获益，接近 200% 时复算。',
    ['https://static.nanoka.cc/zzz/3.4/zh/character/1601.json']),
  1611:entry('克拉蕾','claret','电属性锐化',[342],[311,310,327,324],[crit],[pen,electric,def],[def],vanguard,
    '荆棘玫瑰检查初始防御。达到 1000 或 1800 时，分别提供 8% 或 16% 暴击率。可复算锐暴收益。',
    ['https://static.nanoka.cc/zzz/3.4/zh/character/1611.json']),
  1621:entry('洛克茜','roxy','仅展示 · 击破与回能',[332,316],[312,310,316],[crit,cd],[wind,atk,pen],[impact,energy],[crit,cd,atk],
    '公开配装参考。山大王四件需核对 50% 暴击。队伍已经有同类增益时，另看回能和冲击力。'),
  1631:entry('赛维里安','severian','仅展示 · 普攻直伤',[333],[311,310,339],[crit,cd],[wind,pen,atk],[atk],[crit,cd,atk,T.PEN],
    '公开配装参考。普攻路线先对照暴击、暴伤与风伤。减防队需另看穿透收益。'),
  1641:entry('菲欧妮','phoenix','仅展示 · 火异常',[313],[330,318],[ap],[fire,atk],[mastery],[ap,atk,T.ATK,T.PEN],
    '公开配装参考。异常路线以精通和掌控为参考。特殊暴击条件仍待核实。'),
  1651:entry('卡芙卡','','仅展示 · 电异常与回能',[313,324],[316,313,318],[ap],[electric,atk],[mastery,energy],[ap,atk,T.ATK,T.PEN],
    '公开配装参考。电异常与紊乱路线优先对照精通、掌控和回能。',
    ['https://tradee.gg/zh-Hant/blog/zenless-zone-zero/kafka-build-guide','https://uu-top.com/zh-hant/blog/zzz-kafka-build-guide']),
  1661:entry('知更鸟','robin','防御支援 · 初始生命',[337,319],[331,337,316],[hp],[hp],[hp,energy],health,
    '初始生命达到 26000 后，只为守护咏叹的防御增益可以停手。不要为双暴换掉生命盘。'),
}
