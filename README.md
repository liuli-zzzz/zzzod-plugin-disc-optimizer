# 绝区零驱动盘优化器

从你已有的驱动盘里为一个角色挑出六张，对照现穿，告诉你哪几张要一起换、下一档先升哪张。选盘在本机完成，换装和强化由你在游戏里操作。

## 下载 · 0.10.3 Beta 1

| 选择版本 | 下载 | 怎么用 |
| --- | --- | --- |
| Windows 独立版 | **[下载 Windows x64 版](https://github.com/liuli-zzzz/zzzod-plugin-disc-optimizer/releases/download/v0.10.3-beta.1/DiscOptimizer-Windows-x64-v0.10.3-beta.1.zip)** · 48.4 MiB | 完整解压，双击 `启动驱动盘优化器.exe`，导入已有仓库 JSON。无需安装一条龙或 Python。 |
| 一条龙插件 | **[下载 disc_optimizer.zip](https://github.com/liuli-zzzz/zzzod-plugin-disc-optimizer/releases/download/v0.10.3-beta.1/disc_optimizer.zip)** · 39.7 MiB | 在一条龙「插件管理 → 导入 ZIP」里直接选择压缩包。支持从游戏画面扫描。 |

**只需下载其中一个。** 两个版本使用相同的选盘规则，图片都已随包提供。 自动扫描仅在一条龙插件中提供，默认关闭。

[发行说明](https://github.com/liuli-zzzz/zzzod-plugin-disc-optimizer/releases/tag/v0.10.3-beta.1) · [独立版使用说明](docs/windows.md) · [本版源码](https://github.com/liuli-zzzz/zzzod-plugin-disc-optimizer/archive/refs/tags/v0.10.3-beta.1.zip) · [反馈问题](https://github.com/liuli-zzzz/zzzod-plugin-disc-optimizer/issues)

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

以上截图来自一条龙插件版。独立版没有顶部的「扫描」按钮。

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
- 本版为 Beta。自动操作可能受分辨率、游戏版本和界面状态影响，扫描前请了解游戏规则，自行决定是否启用。遇到问题可停止并手动导入。反馈时请隐去 UID 和个人信息。

## 推荐依据

采用 3.4 正式服数据。推荐方案默认按核心技 F、音擎 60 级满突破比较，保留存档原值，未统一计入音擎精炼和被动。比较指数只适合在同一角色和设定下对照。详见[选盘和强化规则](disc_optimizer/攻略选盘与强化顺序.md)。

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
