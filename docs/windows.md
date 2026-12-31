# 独立版使用说明

1. 在 Windows 64 位系统上完整解压 ZIP，保留程序和 site 文件夹的相对位置。双击 **启动驱动盘优化器.exe**。无需另装一条龙或 Python。本版程序未做数字签名。
2. 保留命令窗口，在自动打开的浏览器里选择「导入本地存档」。如果没有自动打开，请访问 http://127.0.0.1:38460/ 。
3. 选择已有的仓库 JSON 文件，确认导入后点「去选盘」。可以使用一条龙扫描器导出的文件。已有存档先导出备份，按需合并。
4. 选角色后查看六盘、换盘对比和强化顺序。独立版不控制游戏，不提供自动扫描。需要扫描时请使用[一条龙插件](https://github.com/liuli-zzzz/zzzod-plugin-disc-optimizer/releases)。
5. 使用结束后回到命令窗口按回车停止本地服务。存档留在当前浏览器，独立版与一条龙实例的地址和存档各自独立。清理浏览数据或更换浏览器前先导出备份。

## 整理驱动盘

点顶部「锁定 / 弃置」进入「建议锁定」，可以切换到「建议弃置」，也可以按套装和号位筛选。默认勾选筛选范围内的所有建议，点「只选这张」可单独处理。锁定会阻止删除，弃置会排除选盘。支持撤销上次本地标记、取消标记和导出清单。所有改动只影响当前存档。

要在游戏内操作，请从一条龙插件打开，点「扫描」旁的「校准」，按[校准和复核说明](https://github.com/liuli-zzzz/zzzod-plugin-disc-optimizer/blob/v0.11.2/disc_optimizer/使用说明.md#第一次用游戏内标记)执行。该功能仍在试用，建议先用一张闲盘试锁。

## 启动与许可

解压目录中也有同版 Python 启动脚本，可选用 Python 3.10 或更高版本运行。程序只监听本机。请勿直接打开 site/index.html。

[项目主页与源码](https://github.com/liuli-zzzz/zzzod-plugin-disc-optimizer) · [来源与许可](https://github.com/liuli-zzzz/zzzod-plugin-disc-optimizer/blob/v0.11.2/disc_optimizer/NOTICE.md)
