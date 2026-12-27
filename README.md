# 绝区零驱动盘优化器

给一名代理人从已有仓库选出六张盘，告诉你哪些值得换、哪张先强化一档。适用于 Windows 中文服和绝区零一条龙。选盘在本机完成，游戏内换装和强化由你决定。

**[下载插件 ZIP](https://github.com/liuli-zzzz/zzzod-plugin-disc-optimizer/releases/download/v0.10.3-beta.1/disc_optimizer.zip)** · [版本说明](https://github.com/liuli-zzzz/zzzod-plugin-disc-optimizer/releases/tag/v0.10.3-beta.1) · [对应源码](https://github.com/liuli-zzzz/zzzod-plugin-disc-optimizer/archive/refs/tags/v0.10.3-beta.1.zip) · [反馈问题](https://github.com/liuli-zzzz/zzzod-plugin-disc-optimizer/issues)

## 开始使用

1. 在一条龙的「插件管理 → 导入 ZIP」选择 `disc_optimizer.zip`。包内已有图标、立绘和扫描模板，安装时无需另下素材或另装扫描器。若插件列表没有刷新，重启一条龙。
2. 点「驱动盘优化器」一行的 ▶，浏览器会打开本机页面。有旧仓库可以直接导入。首次空仓的扫描引导可跳过。
3. 需要扫描时，确认游戏账号，回到大世界。点网页顶部「扫描」，在一条龙窗口勾选范围，点「开始扫描一次」。扫描默认关闭，按 **F10** 可停止。只补影画时，仅选「代理人」即可。
4. 选角色，查看换盘建议和强化顺序。点「查看六盘」对照主属性、副词条和归属。标有「一起换」的盘请整组调整。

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

仓库保留可读的前端源码、插件 Python 源码及静态数据。构建使用 Python 3.11、Node.js 24 和 pnpm 12。普通玩家安装 ZIP 即可。开发者在仓库根目录运行

```sh
pnpm --dir web/optimizer install --frozen-lockfile --ignore-scripts
python scripts/build_site.py
```

构建脚本刷新网页与完整性清单。提交构建结果并推送匹配插件版本的标签后，由[一条龙插件工具](https://github.com/OneDragon-Anyone/plugin-tools)校验、打包和发布。工作流取自[插件模板](https://github.com/OneDragon-Anyone/plugin-template)，保留其 [MIT 许可](licenses/plugin-template.txt)。
