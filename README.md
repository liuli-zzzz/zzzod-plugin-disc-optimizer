# 绝区零驱动盘优化器

从你已有的驱动盘里为一个角色挑出六张，对照现穿，告诉你哪几张要一起换、下一档先升哪张。选盘在本机完成，换装和强化由你在游戏里操作。

## 下载 · 0.11.2 正式版

| 选择版本 | 下载 | 怎么用 |
| --- | --- | --- |
| Windows 独立版 | **[下载 Windows x64 版](https://github.com/liuli-zzzz/zzzod-plugin-disc-optimizer/releases/download/v0.11.2/DiscOptimizer-Windows-x64-v0.11.2.zip)** | 完整解压，双击 `启动驱动盘优化器.exe`，导入已有仓库 JSON。无需安装一条龙或 Python。 |
| 一条龙插件 | **[下载 disc_optimizer.zip](https://github.com/liuli-zzzz/zzzod-plugin-disc-optimizer/releases/download/v0.11.2/disc_optimizer.zip)** | 在[插件市场](https://zzz-plugin-data.onedragon-anyone.top/plugins/disc_optimizer/)搜索「驱动盘优化器」，或在一条龙「插件管理 → 导入 ZIP」选择压缩包。 |

**只需下载其中一个。** 两个版本使用相同的选盘规则，图片都已随包提供。扫描和游戏内标记仅在一条龙插件中提供，默认关闭。

[发行说明](https://github.com/liuli-zzzz/zzzod-plugin-disc-optimizer/releases/tag/v0.11.2) · [独立版使用说明](docs/windows.md) · [本版源码](https://github.com/liuli-zzzz/zzzod-plugin-disc-optimizer/archive/refs/tags/v0.11.2.zip) · [反馈问题](https://github.com/liuli-zzzz/zzzod-plugin-disc-optimizer/issues)

## 整理驱动盘

在任意页面点顶部 **「锁定 / 弃置」** 就能看到「建议锁定」，也能切换到「建议弃置」。插件版在「扫描」右边另有 **「校准」**，无需先导入仓库或选盘。升级后请重新打开一条龙，再点插件 ▶。独立版支持本地整理。

![一条龙版顶部的扫描、锁定与弃置、校准入口](docs/screenshots/mark-toolbar.png)

按套装或号位查看建议和每张盘的保留理由。默认只建议弃置未强化的 S 级 1–3 号闲盘，同套同号位还得有至少两张备用。已穿戴、已固定、归属不明和当前方案要用的盘会受保护。两种版本都能应用本地标记、撤销上次更改或导出清单。

**游戏内标记仍在试用，尚未通过真实账号写入验收。** 首次点「校准」，在游戏里对同一张闲盘依次取样普通、锁定、解锁后弃置，结束后手动恢复原状。可在本机直接取样，无需上传截图。建议按[校准与核对步骤](disc_optimizer/使用说明.md#第一次用游戏内标记)先试一张，点「复核建议锁定 → 只选这张 → 发送至一条龙」。只有在一条龙窗口完成校准、核对、勾选并确认执行后，才会点击游戏里的标记按钮。按 **F10** 可停止。

本功能不会拆解、解锁或取消游戏内弃置。本地撤销只影响本地存档。**其他任务可能会拆解「全部已弃置」，使用前先检查一条龙的拆解设置。** [留弃规则与攻略来源](disc_optimizer/使用说明.md#如何决定留弃)

<details>
<summary>查看一条龙的校准窗口</summary>

![校准窗口内的三种取样按钮及截图选项](docs/screenshots/mark-calibration.png)

</details>

## 实际配装示例

**叶瞬光需要一起换哪几张？** 这套仓库里，3、5、6 号位一起换，另外三张沿用。图中的 1.62% 是指定条件下的比较指数，不能当作整场伤害提升。

![叶瞬光六盘方案，三个需要换入的盘位用绿色标出](docs/screenshots/ye-shunguang-plan.png)

**同样是物伤主词条，为什么换 5 号盘？** 点开盘位，能看到换入后暴击率多 4.8 个百分点，攻击力百分比少 6 个百分点。底部还会汇总整组换盘的变化。

![叶瞬光五号位的两张物伤盘及副词条差值](docs/screenshots/slot-5-comparison.png)

**蕾米埃尔不用换盘，还值得强化吗？** 先保留现穿。仓库的 6 号备选可以从 +0 试到 +3，看看是否命中异常精通，再决定要不要继续投入。

![蕾米埃尔的仓库试升候选、下一档和风险提示](docs/screenshots/remielle-upgrade.png)

<details>
<summary>查看音擎仓库和穿戴标记</summary>

按职业筛选，查看音擎等级、精炼、属性和装备状态。

![强攻音擎列表，包括已经装备和仍为零级的音擎](docs/screenshots/w-engine-inventory.png)

</details>

以上配装示例取自早期插件版。新版入口见上方顶栏示例。独立版没有「扫描」和「校准」按钮。

## 开始使用

- **独立版**打开后保留启动窗口，在浏览器里点「导入本地存档」，选择仓库 JSON。结束后回到启动窗口按回车退出。程序未做数字签名。
- **一条龙插件**安装后点「驱动盘优化器」一行的 ▶。已有仓库可直接导入，首次空仓的扫描引导可以跳过。
- **需要扫描时**，确认游戏账号，回到大世界。点网页顶部「扫描」，在一条龙窗口勾选范围，点「开始扫描一次」。按 **F10** 可停止。只补影画时，仅选「代理人」即可。
- **选角色后**查看推荐方案。点盘位可对照主属性、副词条和归属。标有「一起换」的盘请整组调整。

独立版与插件版、不同一条龙实例之间分别保存数据。迁移时请从原版导出，再用新版本导入。

## 扫描和存档

- 一次扫描会用一条龙控制前台游戏、切换页面和识别画面。代理人扫描从 C 键进入列表，再点「基础」读取等级和影画。音擎从仓库识别穿戴头像。归属不明时请在角色页核对。本版不扫描装备页，无需米游社登录。
- 本地网页只监听 127.0.0.1。扫描截图和导出保存在一条龙的 `plugin_data/disc_optimizer/` 下，选盘存档按浏览器和实例隔离。插件不会将玩家仓库或截图上传到项目仓库。
- 扫描会尝试同步到当前实例的仓库。多个在用仓库会先预览，部分扫描保留原穿戴，冲突项留待核对。切换游戏账号前请分实例或在「存档 → 一条龙扫描同步」选择每次预览。清理浏览器或迁移前请先导出备份。
- 扫描和游戏内标记需要控制前台游戏。分辨率、游戏版本和界面状态会影响识别，请先了解游戏规则，自行决定是否启用。遇到问题可停止并手动导入。反馈时请隐去 UID 和个人信息。

## 推荐依据

采用 3.4 正式服数据。推荐方案默认按核心技 F、音擎 60 级满突破比较，保留存档原值，未统一计入音擎精炼和被动。比较指数只适合在同一角色和设定下对照。详见[选盘和强化规则](disc_optimizer/攻略选盘与强化顺序.md)。

## 构建与测试

仓库已包含可加载的 `disc_optimizer` 目录。修改网页后，在项目根目录依次运行以下命令。构建使用仓库中的游戏资料和锁文件。

```sh
pnpm --dir web/optimizer install --frozen-lockfile --ignore-scripts
pnpm --dir web/optimizer run typecheck
pnpm --dir web/optimizer test
python scripts/build_site.py
```

插件要求一条龙 2.6.2 或以上和 Python 3.11 或以上。若本机有一条龙源码和对应的 Python 环境，可在该环境中运行 `python scripts/scanner/test_marks.py <一条龙源码根目录> .`，用模拟画面和虚拟点击验证锁定、弃置和停机。Windows x64 环境安装 PyInstaller 后可执行 `python scripts/build_windows.py` 生成独立版。插件包按[一条龙官方工具](https://github.com/OneDragon-Anyone/plugin-tools)构建并校验。

## 署名与许可

感谢 [kawayiYokami（UpDown）的 zzz_optimizer](https://github.com/kawayiYokami/zzz_optimizer)、扫描器原作者 kawayiYokami、[idk500 拆分维护的仓库扫描器](https://github.com/idk500/zzzod-plugin-inventory-scan) 以及[绝区零一条龙](https://github.com/OneDragon-Anything/ZenlessZoneZero-OneDragon)社区。liuli-zzzz 维护本版的选盘、强化建议、影画识别及插件整合。

优化器代码沿用 [AGPL-3.0](LICENSE)，内置扫描器沿用 [GPL-3.0](disc_optimizer/scanner/LICENSE)。本项目为非官方社区工具。游戏美术、名称及相关资料归各自权利人所有，代码开源许可不涵盖这些素材。数据、攻略和依赖的来源见[完整署名](disc_optimizer/NOTICE.md)。素材权属或移除请求请通过 [Issues](https://github.com/liuli-zzzz/zzzod-plugin-disc-optimizer/issues) 联系维护者。

## 从源码构建

仓库保留可读的前端源码、插件 Python 源码及静态数据。构建使用 Python 3.11、Node.js 24 和 pnpm 12。在仓库根目录运行以下命令。

```sh
pnpm --dir web/optimizer install --frozen-lockfile --ignore-scripts
python scripts/build_site.py
```

脚本刷新网页与完整性清单。若还需要生成 Windows x64 独立版，可在 Windows 的 64 位 CPython 环境中安装 PyInstaller 后运行 `python scripts/build_windows.py`，压缩包会写入 `dist/`。本次独立版使用 CPython 3.14.5 和 PyInstaller 6.22.3。

制作一条龙插件时，提交构建结果并推送匹配插件版本的标签后，由[一条龙插件工具](https://github.com/OneDragon-Anyone/plugin-tools)校验、打包和发布。工作流取自[插件模板](https://github.com/OneDragon-Anyone/plugin-template)，保留其 [MIT 许可](licenses/plugin-template.txt)。
