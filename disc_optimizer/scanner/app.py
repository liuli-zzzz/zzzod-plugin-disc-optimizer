"""仓库扫描器插件。

原作：kawayiYokami（2026-02，一条龙基座内置扫描器 13 笔提交，含配套分析器
github.com/kawayiYokami/zzz_optimizer）；本独立插件由 idk500 于 2026-10 从基座
迁移适配并维护。GPL-3.0，原作署名保留。
"""
from __future__ import annotations

import json
import os
import shutil
import time
from typing import TYPE_CHECKING

from one_dragon.base.operation.operation_base import OperationResult
from one_dragon.base.operation.operation_edge import node_from
from one_dragon.base.operation.operation_node import operation_node
from one_dragon.base.operation.operation_round_result import OperationRoundResult
from one_dragon.utils.log_utils import log
from zzz_od.application.zzz_application import ZApplication
from zzz_od.operation.back_to_normal_world import BackToNormalWorld

from .. import const
from .agent import basic
from .agent.agent_scan_app import AgentScanApp
from ..scan_once import ScanOptions
from .drive_disk.disc_pages import disc_audit
from .utils.portrait_index import review_owners
from .drive_disk.drive_disk_scan_app import DriveDiskScanApp
from .ocr_worker import OcrWorker
from .plugin_workspace import (
    exports_dir,
    is_stop_requested,
    screenshots_dir,
)
from .repo_total import ocr_repo_total
from .screenshot_cache import ScreenshotCache
from .warehouse_nav import click_warehouse_tab, goto_drive_warehouse, read_top_title
from .wengine.wengine_scan_app import WengineScanApp

if TYPE_CHECKING:
    from zzz_od.context.zzz_context import ZContext

class InventoryScanApp(ZApplication):

    def __init__(
        self,
        ctx: ZContext,
        config: ScanOptions,
    ) -> None:
        super().__init__(ctx=ctx, app_id=const.APP_ID, op_name='选盘 · 扫描一次')
        self.config = config
        self._scan_instance = ctx.current_instance_idx
        self._scan_drive_disk: bool = self.config.scan_drive_disk
        self._scan_wengine: bool = self.config.scan_wengine
        self._scan_agent: bool = self.config.scan_agent

        self.screenshots_dir: str = str(screenshots_dir(self.ctx))
        self.screenshot_cache = ScreenshotCache(
            save_dir=self.screenshots_dir, save_to_disk=True
        )

        self.ocr_worker = OcrWorker(ctx)
        # 从仓库返回大世界只做一次，避免重试时把刚打开的列表关掉。
        self._wengine_escaped: bool = False
        self._agent_escaped: bool = False
        self._basic_click_page: str | None = None
        # 扫描前 OCR 到的游戏内驱动盘总数(用于导出审计) None 表示没读到
        self._disc_game_total: int | None = None

        self.drive_disk_scanner = DriveDiskScanApp(
            ctx,
            screenshot_cache=self.screenshot_cache,
            ocr_worker=self.ocr_worker,
            only_max_level=self.config.only_max_level_drive_disk,
        )
        self.wengine_scanner = WengineScanApp(
            ctx, screenshot_cache=self.screenshot_cache, ocr_worker=self.ocr_worker
        )
        self.agent_scanner = AgentScanApp(ctx, self.ocr_worker)

    def after_operation_done(self, result: OperationResult) -> None:
        """人工停止、超时或节点失败时在这里统一导出一次。"""
        try:
            if result is not None and result.success:
                return  # 完整导出节点已跑过
            self.ocr_worker.stop()
            self._export_partial_on_abort()
        finally:
            super().after_operation_done(result)

    @operation_node(name='开始前返回', is_start_node=True)
    def back_at_first(self) -> OperationRoundResult:
        """返回大世界"""
        op = BackToNormalWorld(self.ctx)
        return self.round_by_op_result(op.execute())

    @node_from(from_name='开始前返回')
    @operation_node(name='准备截图文件夹')
    def prepare_screenshots_dir(self) -> OperationRoundResult:
        """准备临时截图文件夹（先全量扫描落盘，扫描结束后再统一 OCR）"""
        if os.path.exists(self.screenshots_dir):
            try:
                shutil.rmtree(self.screenshots_dir)
            except PermissionError as e:
                # 上轮截图被看图器/杀软/OneDrive 占用时清不掉:降级为复用旧目录,不中断本轮扫描
                log.warning(f'旧截图目录清理失败,本轮复用现有目录: {e}')
        os.makedirs(self.screenshots_dir, exist_ok=True)
        self.screenshot_cache.reset_all()
        self._disc_game_total = None
        self.drive_disk_scanner.total_scanned = 0
        self.drive_disk_scanner.incomplete_reason = ''
        self.ocr_worker.reset()
        self.ocr_worker.start()
        self.drive_disk_scanner.screenshots_dir = self.screenshots_dir
        self.wengine_scanner.screenshots_dir = self.screenshots_dir
        self._warn_window_aspect()
        return self.round_success('截图文件夹已准备，OCR工作线程已启动')

    def _warn_window_aspect(self) -> None:
        """预警：非 16:9 窗口下游戏会重排仓库布局，固定 rect 全部漂移。"""
        try:
            import ctypes
            import ctypes.wintypes

            import win32gui

            hwnd = None

            def _cb(h, _):
                nonlocal hwnd
                if win32gui.GetWindowText(h) == '绝区零' and win32gui.IsWindowVisible(h):
                    hwnd = h

            win32gui.EnumWindows(_cb, None)
            if hwnd is None:
                return
            rc = ctypes.wintypes.RECT()
            ctypes.windll.user32.GetClientRect(hwnd, ctypes.byref(rc))
            w, h = rc.right, rc.bottom
            if w <= 0 or h <= 0:
                return
            ratio = w / h
            if abs(ratio - 16 / 9) > 0.04:
                log.warning(
                    f'游戏窗口 {w}x{h}（宽高比 {ratio:.3f}）偏离 16:9，'
                    f'游戏会重排仓库页布局导致自动导航不稳定；'
                    f'建议把游戏窗口分辨率调为 1280x720 或 1920x1080')
        except Exception as e:  # noqa: BLE001
            log.debug(f'窗口宽高比检测跳过: {e}')

    @node_from(from_name='准备截图文件夹')
    @operation_node(name='导航到驱动盘界面', node_max_retry_times=10)
    def goto_drive_disk_screen(self) -> OperationRoundResult:
        """导航到驱动盘界面"""
        if not self._scan_drive_disk:
            return self.round_success('跳过驱动盘')
        return goto_drive_warehouse(self, self.round_by_goto_screen)

    @node_from(from_name='导航到驱动盘界面')
    @operation_node(name='扫描驱动盘')
    def scan_drive_disks(self) -> OperationRoundResult:
        """扫描驱动盘"""
        if not self._scan_drive_disk:
            log.debug("已跳过驱动盘扫描")
            return self.round_success('驱动盘已跳过')
        log.debug("开始扫描驱动盘...")
        self._disc_game_total = self._ocr_disc_total()
        self.drive_disk_scanner.expected_total = (
            None if self.config.only_max_level_drive_disk else self._disc_game_total
        )
        result = self.drive_disk_scanner.execute()
        if result.success:
            log.debug("驱动盘扫描完成")
            return self.round_success('驱动盘扫描完成')
        else:
            log.error(f"驱动盘扫描失败: {result.status}")
            # 交给 after_operation_done 在 OCR 停止后统一导出，避免生成两份相同的中断文件。
            return self.round_fail(
                f'驱动盘扫描失败: {result.status}'
                f'（已扫到的部分数据若非空会导出为 partial 文件，见日志）')

    def _filter_export_items(
        self, discs: list[dict], wengines: list[dict]
    ) -> tuple[list[dict], list[dict]]:
        """按配置过滤导出条目：始终过滤 B 级音擎；开启仅扫满级盘时只保留 15 级驱动盘。"""
        discs = [dict(d) for d in discs]
        filtered_wengines = [
            dict(w)
            for w in wengines
            if not self.wengine_scanner.parser.is_b_rank(str(w.get('key', '')))
        ]
        b_removed = len(wengines) - len(filtered_wengines)
        if b_removed > 0:
            log.info(f'导出过滤: 已排除 {b_removed} 个 B 级音擎')

        if self.config.only_max_level_drive_disk:
            filtered_discs = [d for d in discs if d.get('level', 0) >= 15]
            non_max = len(discs) - len(filtered_discs)
            if non_max > 0:
                log.info(f'导出过滤(仅满级盘): 已排除 {non_max} 个非 15 级驱动盘')
        else:
            filtered_discs = discs

        return filtered_discs, filtered_wengines

    def _publish_inventory(self, path, data) -> None:
        payload = json.dumps(data, indent=2, ensure_ascii=False).encode('utf-8')
        path.write_bytes(payload)
        try:
            from ..flyout import sync_export
            index = self._scan_instance
            if index is None or index != self.ctx.current_instance_idx:
                log.warning('实例已切换，未自动同步。请从优化器齿轮选择本次导出。')
            elif not sync_export(index, path, payload, self.ctx):
                log.warning('文件已保存，请用优化器齿轮预览或手动导入 JSON。')
        except Exception as exc:  # Browser/optimizer failures must never fail a completed export.
            log.warning(f'文件已保存，本地交接未完成（{type(exc).__name__}），可手动导入。')

    def _export_partial_on_abort(self) -> None:
        """扫描中断/失败时把已扫到的数据导出为 partial 文件，不白扫"""
        try:
            discs, wengines = self._filter_export_items(
                list(self.ocr_worker.scanned_discs or []),
                list(self.ocr_worker.scanned_wengines or []),
            )
            characters = list(self.ocr_worker.scanned_agents or [])
            if not (discs or wengines or characters):
                log.info('中断导出: 尚未扫到任何数据，无部分数据可存')
                return
            export_path = exports_dir(self.ctx) / f'inventory_partial_{int(time.time() * 1000)}.json'
            export_data = {
                'format': 'ZOD',
                'dbVersion': 2,
                'source': 'Zenless Optimizer',
                'version': 1,
                'discs': discs,
                'wengines': wengines,
                'characters': characters,
                'audit': {
                    'partial': True,
                    'exported': len(discs),
                    'exported_wengines': len(wengines),
                    'exported_characters': len(characters),
                },
            }
            if self._scan_drive_disk:
                counts, message = disc_audit(
                    len(discs), self._disc_game_total, self.drive_disk_scanner.total_scanned,
                    self.config.only_max_level_drive_disk, self.drive_disk_scanner.incomplete_reason,
                    aborted=True,
                )
                export_data['audit'].update(counts)
                log.warning(message)
            review_owners(export_data)
            self._publish_inventory(export_path, export_data)
            log.info(f'中断导出: 驱动盘 {len(discs)} 音擎 {len(wengines)} 角色 {len(characters)}，'
                     f'已存到 {export_path}（部分数据，可导入分析器但可能不全）')
        except Exception as e:  # noqa: BLE001
            log.warning(f'中断导出失败(不影响主流程): {e}')

    def _ocr_disc_total(self) -> int | None:
        """OCR 驱动盘仓库页标题「驱动仓库 [ x / y ]」取 x 读不到返回 None"""
        return ocr_repo_total(self, label='驱动盘')

    @node_from(from_name='扫描驱动盘')
    @operation_node(name='导航到音擎界面', node_max_retry_times=5)
    def goto_wengine_screen(self) -> OperationRoundResult:
        """导航到音擎界面"""
        self.ocr_worker.pause()
        if not self._scan_wengine:
            self.ocr_worker.resume()
            return self.round_success('跳过音擎')

        title = read_top_title(self)
        if '音擎仓库' in title:
            self.ocr_worker.resume()
            return self.round_success('已在音擎仓库')
        if '驱动仓库' in title:
            if click_warehouse_tab(self, 'tab_wengine.png', '音擎仓库', label='音擎'):
                self.ocr_worker.resume()
                return self.round_success('已切换到音擎仓库')
            # 点页签失败 → 走原逃逸路径兜底
            log.warning('音擎页签模板切换失败，回退返回大世界路由')

        # 逃逸只做一次: goto 中间态会重入本节点 每轮逃逸会把上轮打开的菜单关掉形成死循环
        if not self._wengine_escaped:
            op = BackToNormalWorld(self.ctx)
            back_result = self.round_by_op_result(op.execute())
            if not back_result.is_success:
                self.ocr_worker.resume()
                return back_result
            self._wengine_escaped = True
        result = self.round_by_goto_screen(screen=self.screenshot(), screen_name='仓库-音擎仓库')
        if result.is_success or result.is_fail:
            self.ocr_worker.resume()
        return result

    @node_from(from_name='导航到音擎界面')
    @operation_node(name='扫描音擎')
    def scan_wengines(self) -> OperationRoundResult:
        """扫描音擎"""
        if not self._scan_wengine:
            log.debug("已跳过音擎扫描")
            return self.round_success('音擎已跳过')
        log.debug("开始扫描音擎...")
        result = self.wengine_scanner.execute()
        if result.success:
            log.debug("音擎扫描完成")
            return self.round_success('音擎扫描完成')
        else:
            log.error(f"音擎扫描失败: {result.status}")
            return self.round_fail(f'音擎扫描失败: {result.status}'
                                   f'（已扫到的部分数据会导出为 partial 文件，见日志）')

    @node_from(from_name='扫描音擎')
    @operation_node(name='打开代理人列表', node_max_retry_times=8, screenshot_before_round=False)
    def open_agent_list(self) -> OperationRoundResult:
        if not self._scan_agent:
            return self.round_success('跳过角色')
        self.ocr_worker.pause()
        # 仅扫代理人时，开始前已经回过大世界。
        if (self._scan_drive_disk or self._scan_wengine) and not self._agent_escaped:
            back = BackToNormalWorld(self.ctx).execute()
            if not back.success:
                return self.round_by_op_result(back)
            self._agent_escaped = True

        ctrl = self.ctx.controller
        if is_stop_requested(self.ctx):
            return self.round_fail('人工结束')
        if ctrl.background_mode:
            # 后台模式使用虚拟手柄，不能向前台应用发送 C。从菜单进入同一个列表。
            nav = self.round_by_goto_screen(screen=self.screenshot(), screen_name='菜单')
            if not nav.is_success:
                return nav
            area = self.ctx.screen_loader.get_area('菜单', '底部列表')
            result = self.round_by_ocr_and_click(self.screenshot(), '代理人', area=area)
            if not result.is_success:
                return self.round_retry('等待菜单底部代理人入口', wait=0.4)
        else:
            if not ctrl.game_win.is_win_active:
                return self.round_retry('请将游戏切回前台', wait=0.5)
            # PC 默认快捷键。按键和等待列表分为两个节点，慢帧不会触发第二次 C。
            ctrl.btn_press('c', press_time=0.08)
        return self.round_success('等待代理人列表', wait=0.7)

    @node_from(from_name='打开代理人列表')
    @operation_node(name='导航到代理人界面', node_max_retry_times=14)
    def goto_agent_screen(self) -> OperationRoundResult:
        """列表右侧竖排「基础」和详情底部横排页签是两个位置。攻略入口在两页都有。"""
        if not self._scan_agent:
            return self.round_success('跳过角色')
        if is_stop_requested(self.ctx):
            return self.round_fail('人工结束')
        screen = self.last_screenshot
        page = self.check_and_update_current_screen(
            screen, screen_name_list=[basic.LIST_SCREEN, basic.SCREEN]
        ) if screen is not None else None
        if page == basic.SCREEN and basic.selected(self.ctx, screen):
            return self.round_success('已确认代理人基础页')
        if page == basic.LIST_SCREEN:
            area = '列表基础'
        elif page == basic.SCREEN:
            area = '基础页签'
        else:
            return self.round_retry('等待代理人界面，请确认 C 可打开代理人列表', wait=0.35)
        if self._basic_click_page != page and self.round_by_click_area(page, area).is_success:
            self._basic_click_page = page
            return self.round_retry('已点击基础，等待详情', wait=0.65)
        return self.round_retry('等待基础页签选中', wait=0.35)

    @node_from(from_name='导航到代理人界面')
    @operation_node(name='扫描角色', screenshot_before_round=False)
    def scan_agents(self) -> OperationRoundResult:
        """扫描角色（期间暂停后台 OCR，避免与角色扫描内联 OCR 并发）"""
        if not self._scan_agent:
            log.debug("已跳过角色扫描")
            return self.round_success('角色已跳过')
        log.debug("开始扫描角色...")
        result = self.agent_scanner.execute()
        self.ocr_worker.resume()
        if result.success:
            log.debug("角色扫描完成")
            return self.round_success('角色扫描完成')
        else:
            log.error(f"角色扫描失败: {result.status}")
            # 不让角色环节的失败把已经扫好的驱动盘/音擎一起废掉
            return self.round_fail(f'角色扫描失败: {result.status}'
                                   f'（已扫到的部分数据会导出为 partial 文件，见日志）')

    @node_from(from_name='扫描角色')
    @operation_node(name='等待OCR完成')
    def wait_ocr_complete(self) -> OperationRoundResult:
        """等待后台 OCR 线程处理完剩余截图（随时响应 F10 停止）"""
        log.info('等待后台 OCR 处理完成...')
        completed = self.ocr_worker.wait_complete()
        self.ocr_worker.stop()
        self.screenshot_cache.reset_all()
        if not completed or is_stop_requested(self.ctx):
            return self.round_fail('人工结束')
        log.debug('OCR处理完成，已清空内存缓存')
        return self.round_success('OCR处理完成')

    @node_from(from_name='等待OCR完成')
    @operation_node(name='导出扫描结果')
    def export_all_data(self) -> OperationRoundResult:
        """导出所有扫描数据到一个JSON文件"""
        try:
            export_data = {
                'format': 'ZOD',
                'dbVersion': 2,
                'source': 'Zenless Optimizer',
                'version': 1,
                'discs': self.ocr_worker.scanned_discs,
                'wengines': self.ocr_worker.scanned_wengines,
                'characters': self.ocr_worker.scanned_agents,
            }

            # 扫描时已经按相邻页面的实际位置核对过重叠。同词条的独立格必须保留。
            export_data['discs'], export_data['wengines'] = self._filter_export_items(
                export_data['discs'], export_data['wengines']
            )
            prefix = 'inventory'
            message = '已按设置跳过驱动盘'
            if self._scan_drive_disk:
                audit, message = disc_audit(
                    len(export_data['discs']), self._disc_game_total, self.drive_disk_scanner.total_scanned,
                    self.config.only_max_level_drive_disk, self.drive_disk_scanner.incomplete_reason,
                )
                export_data['audit'] = audit
                if audit['partial']:
                    prefix = 'inventory_partial'
                    log.warning(message)
                else:
                    log.info(message)
            if not (self._scan_agent and self._scan_wengine and self._scan_drive_disk) or self.config.only_max_level_drive_disk:
                export_data.setdefault('audit', {})['partial'] = True
                prefix = 'inventory_partial'
            if self._scan_agent and self.agent_scanner.basic_incomplete:
                export_data.setdefault('audit', {})['partial'] = True
                prefix = 'inventory_partial'
            export_path = exports_dir(self.ctx) / f'{prefix}_{int(time.time() * 1000)}.json'
            review_owners(export_data)
            self._publish_inventory(export_path, export_data)

            log.info(f'已保存扫描结果到 {export_path}')
            log.info(f'驱动盘: {len(export_data["discs"])}个, 音擎: {len(export_data["wengines"])}个, 角色: {len(export_data["characters"])}个')

            return self.round_success(f'{message}，已保存 {export_path.name}')

        except Exception as e:  # noqa: BLE001
            log.error(f'导出扫描结果失败: {e}')
            return self.round_fail(f'导出失败: {e}')
