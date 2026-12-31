# 来源、修改与许可

- 本工具基于 [kawayiYokami / zzz_optimizer（UpDown）](https://github.com/kawayiYokami/zzz_optimizer) 开发。优化器代码遵循 [GNU AGPL-3.0](LICENSE)。liuli-zzzz 于 2026-12-23 至 2026-12-31 修改导入、数据适配、影画详情、选盘策略、强化顺序、条件比较、驱动盘整理与标记、离线服务和一条龙集成。[本版完整源码](https://github.com/liuli-zzzz/zzzod-plugin-disc-optimizer/tree/v0.11.1)及[独立源码归档](https://github.com/liuli-zzzz/zzzod-plugin-disc-optimizer/archive/refs/tags/v0.11.1.zip)。
- 扫描器原作 kawayiYokami，独立插件由 idk500 拆分维护。基于 [zzzod-plugin-inventory-scan](https://github.com/idk500/zzzod-plugin-inventory-scan) 1.5.0 改造，新增角色基础页影画识别、仓库校验、音擎归属处理、一次性扫描和驱动盘标记核对，保留 [GPL-3.0](scanner/LICENSE)。感谢[绝区零一条龙](https://github.com/OneDragon-Anything/ZenlessZoneZero-OneDragon)提供宿主、OCR 与自动化接口。
- 游戏数值、技能和影画资料参考原项目、Hakush 及 [Nanoka 正式服版本表](https://static.nanoka.cc/manifest.json)。配装候选参考 [Prydwen](https://www.prydwen.gg/zenless/) 等公开攻略和社区资料，来源链接保留在相应规则中。排序、阈值和强化建议由本项目计算。
- 驱动盘整理参考 B 站[摔摔889](https://www.bilibili.com/video/BV17HfyYCE32/)、[一丁尼摸摸夏老板](https://www.bilibili.com/video/BV1MDrSBoE34/)和[老袜不是老袜](https://www.bilibili.com/video/BV1MUGj6ZEus/)的公开攻略。校验选中框与界面布局时参考 [ZZZ-Scanner.Next](https://github.com/ZztIsolation/ZZZ-Scanner.Next/tree/main/Tests/Fixtures/SelectionAnchor) 和 [ok-zzz](https://github.com/R0smontis/ok-zzz/tree/bcad673fa2b3e4cf82fdf18fba5575c9afb57124/tests/fixtures/warehouse) 公开样例，发行包未附带这些截图。
- 美术来自原项目、[米游社图鉴](https://baike.mihoyo.com/zzz/)、[HoYoWiki](https://wiki.hoyolab.com/pc/zzz/) 和原扫描器，部分半身图从立绘裁切。新增素材及模板的出处与校验值见 [ASSETS.json](ASSETS.json)。未收录敌人图片。
- 《绝区零》的名称、图像、文本和相关商标归米哈游、HoYoverse 或相应权利人所有。本工具由社区独立维护，未获官方背书。开源代码许可不授予游戏素材或第三方资料的再分发权。未核实覆盖全部素材的再分发授权。涉及权属或移除请求请[联系维护者](https://github.com/liuli-zzzz/zzzod-plugin-disc-optimizer/issues)。
- 界面采用 Vue、Pinia、Dexie、Tailwind CSS、daisyUI 和 [Google Material Design Icons](https://github.com/google/material-design-icons) 的部分 SVG。图标由 @material-design-icons/svg 提供，按需用于界面遮罩。

## 随包依赖


- [@material-design-icons/svg 0.14.15](licenses/@material-design-icons-svg.txt) · Apache-2.0
- [@vue/reactivity 3.5.27](licenses/@vue-reactivity.txt) · MIT
- [@vue/runtime-core 3.5.27](licenses/@vue-runtime-core.txt) · MIT
- [@vue/runtime-dom 3.5.27](licenses/@vue-runtime-dom.txt) · MIT
- [@vue/shared 3.5.27](licenses/@vue-shared.txt) · MIT
- [daisyui 5.5.16](licenses/daisyui.txt) · MIT
- [dexie 4.3.0](licenses/dexie.txt) · Apache-2.0
- [pinia 3.0.4](licenses/pinia.txt) · MIT
- [tailwindcss 4.1.18](licenses/tailwindcss.txt) · MIT
- [vue 3.5.27](licenses/vue.txt) · MIT
