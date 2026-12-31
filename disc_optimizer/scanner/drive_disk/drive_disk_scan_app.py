from __future__ import annotations

from typing import TYPE_CHECKING

import cv2
import numpy as np
from cv2.typing import MatLike

from one_dragon.base.controller.drag_timing import DragTiming
from one_dragon.base.geometry.point import Point
from one_dragon.base.operation.operation_edge import node_from
from one_dragon.base.operation.operation_node import operation_node
from one_dragon.base.operation.operation_round_result import OperationRoundResult
from one_dragon.utils import cv2_utils
from one_dragon.utils.log_utils import log
from zzz_od.context.zzz_context import ZContext
from zzz_od.operation.zzz_operation import ZOperation

from ..parser.drive_disk_parser import DriveDiskParser
from ..plugin_workspace import (
    STORAGE_SCREEN_NAME,
    is_stop_requested,
    run_plugin_pipeline,
    sleep_interruptible,
)
from ..screenshot_cache import ScreenshotCache
from .disc_pages import Action, DiscPages, detail_mark, similar

if TYPE_CHECKING:
    from ..ocr_worker import OcrWorker

MAX_SCROLL_ROUNDS = 400
ROW_Y_TOLERANCE = 50
DRAG_MOVE_MIN_DIFF = 5.0
# Unity ScrollRect 启拖死区补偿（像素）：补偿起手空白但不过冲触发多跳一行
DRAG_THRESHOLD_COMPENSATION = 10
# 匀速慢拖 + 到达终点后停顿 0.25s 再松手，消除惯性滑行，避免跨过吸附阈值多跳一行
PAGE_DRAG_TIMING = DragTiming(press_wait=0.08, move_duration=0.8, release_wait=0.25)


class DriveDiskScanApp(ZOperation):
    """驱动盘/音擎仓库扫描操作：逐行扫描当前页，页尾从第 4 行拖到第 2 行翻页。"""

    def __init__(
        self,
        ctx: ZContext,
        screenshot_cache: ScreenshotCache | None = None,
        ocr_worker: OcrWorker | None = None,
        only_max_level: bool = False,
    ) -> None:
        ZOperation.__init__(
            self,
            ctx=ctx,
            op_name='驱动盘自动扫描',
            node_max_retry_times=100000,
        )
        self.scan_tag: str = 'drive_disk_scan'
        self.cache_type: str = 'drive_disk'
        self.only_max_level: bool = only_max_level

        self.current_row_idx: int = 0
        self.current_col_idx: int = 0
        self.grid_rows: list[list[Point]] = []
        self.total_scanned: int = 0
        self._scroll_rounds: int = 0
        self._last_page_new_count: int = 0
        self._need_select_first: bool = False
        self._at_bottom: bool = False
        # 第 1 页顶部对齐时记录第 2 行的基准 y，后续翻页始终对齐此基准，避免误差累积
        self._target_row1_y: float | None = None

        self.screenshot_cache: ScreenshotCache | None = screenshot_cache
        self.ocr_worker: OcrWorker | None = ocr_worker
        self.screenshots_dir: str | None = None
        self.screenshot_index: int = 0
        self.parser = DriveDiskParser()
        self.expected_total: int | None = None
        self.incomplete_reason: str = ''
        self._pages: DiscPages = DiscPages()
        self._grid_width: int | None = None

    def _grid_click(self, point):
        return self.ctx.controller.click(point)

    def _grid_drag(self, end, start):
        return self.ctx.controller.drag_to(end=end, start=start, timing=PAGE_DRAG_TIMING)

    def _disc_limit_reached(self) -> bool:
        """按已交给 OCR 的格数限量，避免等待后台识别时重复提交末页。"""
        return (
            self.cache_type == 'drive_disk'
            and self.expected_total is not None
            and self.total_scanned >= self.expected_total
        )

    def _finish_at_limit(self, extra_visible: bool) -> OperationRoundResult:
        if extra_visible:
            self.incomplete_reason = '达到标题数量时仍有其他可见格，已停止以免重复记录'
            log.warning(self.incomplete_reason)
        log.info(f'[{self.op_name}] 已确认 {self.total_scanned}/{self.expected_total} 格，停止翻页')
        return self.round_success('已达到驱动仓库数量')

    def _submit_disc(self, panel: MatLike) -> None:
        """每个确认的新格独立保存一份 RGB 面板，保留同属性、同截图的不同盘。"""
        if self.screenshot_cache is None:
            raise RuntimeError('缺少驱动盘截图缓存')
        index = self.screenshot_cache.save('drive_disk', panel)
        self.screenshot_index = index + 1
        if self.ocr_worker is not None:
            saved_path = self.screenshot_cache.get_saved_path('drive_disk', index)
            self.ocr_worker.submit('disc', saved_path or panel, self.parser)
        self.total_scanned += 1

    def _save_screenshot(self, row: int, col: int, screenshot: MatLike) -> None:
        """从 RGB 帧取详情。翻页后仅保留两行独立的裁剪图，核对前不写入 OCR。"""
        rect = self.ctx.screen_loader.get_area(STORAGE_SCREEN_NAME, '驱动盘属性').rect
        panel = cv2_utils.crop_image_only(screenshot, rect).copy()
        mark = detail_mark(panel)
        previous = self._pages.last_mark
        if not np.any(mark) or (previous is not None and similar(previous, mark)):
            # 切格时偶尔仍是上一盘的详情。再取一次，仍相同也保留不同位置的盘。
            if not sleep_interruptible(self.ctx, 0.15):
                return
            panel = cv2_utils.crop_image_only(self.screenshot(), rect).copy()
            mark = detail_mark(panel)
            if not np.any(mark):
                raise ValueError(f'驱动盘第 {row + 1} 行第 {col + 1} 格详情为空')
        if self._pages.add(row, panel, mark, after_drag=self._scroll_rounds > 0):
            self._submit_disc(panel)

    def _check_landing(self) -> OperationRoundResult | None:
        """只对刚完成的拖拽判定落点，正常移动和需要重拖时沿用原有节点流转。"""
        tail = len(self.grid_rows[3]) if len(self.grid_rows) >= 4 else 0
        landing = self._pages.resolve(self.total_scanned, self.expected_total, tail)
        if landing.action == Action.INCOMPLETE:
            self.incomplete_reason = landing.reason
            log.warning(f'[{self.op_name}] {landing.reason}，保留已确认的 {self.total_scanned} 格')
            return self.round_success('翻页未确认，保留部分结果')
        if landing.action == Action.RETRY:
            log.warning(f'[{self.op_name}] 两行详情均未移动，第 {self._pages.stalls} 次复核，重试翻页')
            return None
        if landing.action == Action.LAST_ROW:
            if landing.reason:
                self.incomplete_reason = landing.reason
                log.warning(landing.reason)
            log.info(f'[{self.op_name}] 连续 {self._pages.stalls} 次两行位置相同，读取末行')
            self._at_bottom = True
            return None
        if landing.overlap:
            log.info(f'[{self.op_name}] 只移动了一行，已跳过上一页末个已读行')
        for panel in landing.panels:
            if is_stop_requested(self.ctx):
                return self.round_fail('人工结束')
            if self._disc_limit_reached():
                break
            self._submit_disc(panel)
        # 批量提交只发生在中间两行。此时若已达上限，第四行尚未读取，保持部分标记。
        if self._disc_limit_reached():
            return self._finish_at_limit(extra_visible=True)
        return None

    def _valid_disc_grid(self) -> bool:
        """避免把检测缺行当成末页。满屏时中间两行应与已确认的列数一致。"""
        rows = self.grid_rows
        if not rows:
            return self.expected_total == 0 and not self._scroll_rounds
        if len(rows) < 4:
            return not self._scroll_rounds and (
                self.expected_total is None or sum(map(len, rows)) >= self.expected_total
            )
        if len(rows) != 4 or len(rows[1]) != len(rows[2]):
            return False
        if not self._scroll_rounds and len(rows[0]) != len(rows[1]):
            return False
        width = self._grid_width or len(rows[1])
        if len(rows[1]) != width or len(rows[3]) > width:
            return False
        self._grid_width = width
        return True

    def _storage_signature(self, screen: MatLike) -> MatLike | None:
        """从 RGB 帧取仓库灰度缩略图。驱动盘仅记录帧差，按相邻行详情判断位移。"""
        try:
            rect = self.ctx.screen_loader.get_area(
                STORAGE_SCREEN_NAME, '驱动盘仓库'
            ).rect
            patch = screen[rect.y1:rect.y2, rect.x1:rect.x2]
            if patch is None or patch.size == 0:
                return None
            gray = cv2.cvtColor(patch, cv2.COLOR_RGB2GRAY)
            return cv2.resize(gray, (160, 120))
        except Exception:  # noqa: BLE001
            return None

    def _detect_grid_rows(self, screen: MatLike) -> list[list[Point]]:
        """通过插件本地 CV 流水线识别当前可见方格并按行聚类排序。"""
        cv_ctx = run_plugin_pipeline(self.ctx, '驱动盘方格', screen)
        if cv_ctx.error_str is not None:
            log.warning(f'方格检测流水线报错: {cv_ctx.error_str}')
            return []
        if cv_ctx.contours is None or len(cv_ctx.contours) == 0:
            return []

        all_grids = [
            Point(x1 + (x2 - x1) / 2, y1 + (y2 - y1) / 2)
            for x1, y1, x2, y2 in cv_ctx.get_absolute_rects()
        ]
        rows = self._sort_grids(all_grids)
        if self.cache_type == 'drive_disk':
            # 同一格偶尔有内外两个轮廓，只合并同一行中中心重合的检测点。
            for i, row in enumerate(rows):
                unique = [row[0]]
                for point in row[1:]:
                    if point.x - unique[-1].x > ROW_Y_TOLERANCE // 2:
                        unique.append(point)
                rows[i] = unique
        return rows

    @staticmethod
    def _sort_grids(all_disks: list[Point]) -> list[list[Point]]:
        """将所有方格按 y 分行、同行按 x 从左到右排序。"""
        if not all_disks:
            return []

        sorted_by_y = sorted(all_disks, key=lambda d: d.y)
        rows: list[list[Point]] = []
        current_row: list[Point] = [sorted_by_y[0]]

        for disk in sorted_by_y[1:]:
            if abs(disk.y - current_row[0].y) <= ROW_Y_TOLERANCE:
                current_row.append(disk)
            else:
                current_row.sort(key=lambda d: d.x)
                rows.append(current_row)
                current_row = [disk]

        if current_row:
            current_row.sort(key=lambda d: d.x)
            rows.append(current_row)

        return rows

    @operation_node(name='初始化对齐', is_start_node=True)
    def initialize_align(self) -> OperationRoundResult:
        """开始前点击 (1,1) 确保列表顶部对齐。"""
        self.current_row_idx = 0
        self.current_col_idx = 0
        self.total_scanned = 0
        self._scroll_rounds = 0
        self._last_page_new_count = 0
        self._need_select_first = False
        self._at_bottom = False
        self._target_row1_y = None
        self._pages = DiscPages()
        self._grid_width = None
        self.incomplete_reason = ''
        self.screenshot_index = 0

        self.ctx.controller.mouse_move(Point(0, 0))
        if not sleep_interruptible(self.ctx, 0.05):
            return self.round_fail('人工结束')

        screen = self.screenshot()
        self.grid_rows = self._detect_grid_rows(screen)
        if not self.grid_rows or len(self.grid_rows[0]) == 0:
            if self.cache_type == 'drive_disk' and self.expected_total != 0:
                return self.round_retry('驱动盘网格暂未就绪', wait=0.25)
            return self.round_success('网格为空')

        if self._grid_click(self.grid_rows[0][0]) is False:
            return self.round_retry('首格未选中', wait=0.2)
        if not sleep_interruptible(self.ctx, 0.1):
            return self.round_fail('人工结束')
        return self.round_success(f'已对齐到(1,1) 检测到{len(self.grid_rows)}行')

    @node_from(from_name='初始化对齐')
    @node_from(from_name='扫描当前行', status='换行')
    @node_from(from_name='扫描当前行', status='滚动')
    @operation_node(name='检测网格')
    def detect_grid(self) -> OperationRoundResult:
        """每次进入新行或拖拽翻页后重检当前可见网格坐标。"""
        if is_stop_requested(self.ctx):
            return self.round_fail('人工结束')

        self.ctx.controller.mouse_move(Point(0, 0))
        if not sleep_interruptible(self.ctx, 0.02):
            return self.round_fail('人工结束')

        screen = self.screenshot()
        self.grid_rows = self._detect_grid_rows(screen)
        if self.cache_type == 'drive_disk' and not self._valid_disc_grid():
            return self.round_retry('网格行列异常，等待稳定后重检', wait=0.25)
        if not self.grid_rows:
            return self.round_success('网格为空')

        # 拖拽翻页后先点目标起始行第 1 格（第 2 行，绝不碰第 1 行）再进入扫描
        if self._need_select_first and self.current_row_idx < len(self.grid_rows):
            self._need_select_first = False
            start_row = self.grid_rows[self.current_row_idx]
            if start_row:
                if self._grid_click(start_row[0]) is False:
                    self._need_select_first = True
                    return self.round_retry('翻页后首格未选中', wait=0.2)
                if not sleep_interruptible(self.ctx, 0.15):
                    return self.round_fail('人工结束')
                self.screenshot()

        if self._target_row1_y is None and len(self.grid_rows) >= 2 and self.grid_rows[1]:
            self._target_row1_y = self.grid_rows[1][0].y

        return self.round_success(
            f'检测到{len(self.grid_rows)}行 第1行{len(self.grid_rows[0])}列'
        )

    def _should_stop_early(self) -> tuple[bool, str]:
        """是否满足业务提前终止条件（子类可覆盖）。"""
        if not self.only_max_level or self.cache_type != 'drive_disk':
            return False, ''
        if self.ocr_worker is None:
            return False, ''
        discs = self.ocr_worker.scanned_discs
        if len(discs) >= 3 and all(d.get('level', 0) < 15 for d in discs[-3:]):
            return True, '仅扫满级盘模式：连续检测到非满级驱动盘'
        return False, ''

    @node_from(from_name='检测网格')
    @operation_node(name='扫描当前行')
    def scan_current_row(self) -> OperationRoundResult:
        """逐格扫描当前行；整页扫完后从最后一个可点击格子拖到区域上边缘翻页。"""
        if not self.grid_rows:
            return self.round_success('扫描完成')

        if self.current_row_idx >= len(self.grid_rows):
            log.info(f'[{self.op_name}] 扫描完成，共扫描 {self.total_scanned} 格')
            return self.round_success('扫描完成')

        if is_stop_requested(self.ctx):
            return self.round_fail('人工结束')
        if self._disc_limit_reached():
            return self._finish_at_limit(extra_visible=True)

        current_row = self.grid_rows[self.current_row_idx]
        if self.current_col_idx >= len(current_row):
            log.info(f'[{self.op_name}] 扫描完成，共扫描 {self.total_scanned} 格')
            return self.round_success('扫描完成')

        while self.current_col_idx < len(current_row):
            if is_stop_requested(self.ctx):
                return self.round_fail('人工结束')
            stop_early, stop_reason = self._should_stop_early()
            if stop_early:
                log.info(f'[{self.op_name}] {stop_reason}，提前结束扫描')
                return self.round_success('扫描完成')

            self._save_screenshot(
                self.current_row_idx, self.current_col_idx, self.last_screenshot
            )
            if self.cache_type != 'drive_disk':
                self.total_scanned += 1
            if is_stop_requested(self.ctx):
                return self.round_fail('人工结束')

            next_col = self.current_col_idx + 1
            if self._disc_limit_reached():
                return self._finish_at_limit(
                    extra_visible=next_col < len(current_row) or self.current_row_idx + 1 < len(self.grid_rows)
                )
            if next_col >= len(current_row):
                break

            target = current_row[next_col]
            log.debug(f'[点击] 同行，点击({self.current_row_idx},{next_col})')
            if self._grid_click(target) is False:
                return self.round_fail('同行点击失败，终止以免重复读取')
            self.current_col_idx = next_col
            if self.cache_type == 'drive_disk' and not sleep_interruptible(self.ctx, 0.12):
                return self.round_fail('人工结束')
            if is_stop_requested(self.ctx):
                return self.round_fail('人工结束')
            self.screenshot()

        if is_stop_requested(self.ctx):
            return self.round_fail('人工结束')

        stop_early, stop_reason = self._should_stop_early()
        if stop_early:
            log.info(f'[{self.op_name}] {stop_reason}，提前结束扫描')
            return self.round_success('扫描完成')

        if self.cache_type == 'drive_disk' and self._scroll_rounds and self.current_row_idx == 2:
            result = self._check_landing()
            if result is not None:
                return result

        # 例：已读 2277 格，第四行恰好剩 3 格。直接读完三格，不再拖动重读中间两行。
        if (
            self.cache_type == 'drive_disk'
            and self.current_row_idx == 2
            and len(self.grid_rows) == 4
            and self.expected_total is not None
            and self.total_scanned + len(self.grid_rows[3]) == self.expected_total
        ):
            self._at_bottom = True
            log.info(f'[{self.op_name}] 数量与可见末行吻合，直接读取最后 {len(self.grid_rows[3])} 格')

        # 未确认到底前只扫前三行，第四行留作拖拽起点。
        next_row = self.current_row_idx + 1
        should_continue_in_page = (
            next_row < len(self.grid_rows)
            and len(self.grid_rows[next_row]) > 0
            and (self._at_bottom or next_row < 3)
        )
        if should_continue_in_page:
            target = self.grid_rows[next_row][0]
            log.debug(f'[点击] 换行，点击({next_row},0)')
            if self._grid_click(target) is False:
                return self.round_fail('换行点击失败，终止以免重复读取')
            self.current_row_idx = next_row
            self.current_col_idx = 0
            if not sleep_interruptible(self.ctx, 0.15):
                return self.round_fail('人工结束')
            return self.round_success('换行')

        # 已到底且当前页剩余行全部扫完，直接结束
        if self._at_bottom or len(self.grid_rows) <= 3 or len(self.grid_rows[3]) == 0:
            log.info(f'[{self.op_name}] 扫描完成，共扫描 {self.total_scanned} 格')
            return self.round_success('扫描完成')

        # 音擎沿用原去重规则。驱动盘只有在核对相邻行后才会入库。
        if self.cache_type != 'drive_disk' and self.screenshot_cache is not None:
            new_count = self.screenshot_cache.get_new_count(self.cache_type)
            if self._scroll_rounds > 0 and new_count <= self._last_page_new_count:
                log.info(f'[{self.op_name}] 本页无新增条目，已到达底部（共 {new_count} 个）')
                return self.round_success('扫描完成')
            self._last_page_new_count = new_count

        self._scroll_rounds += 1
        if self._scroll_rounds > MAX_SCROLL_ROUNDS:
            self.incomplete_reason = '达到翻页安全上限'
            log.warning(f'[{self.op_name}] 翻页轮数达到上限，强制结束扫描')
            return self.round_success('扫描完成')

        # 把第 4 行拖到第 1 页记录的第 2 行基准 y（向上微补 10px 抵消启拖空白，避免过冲多跳一行）
        row4_cell = self.grid_rows[3][-1]
        base_row1_y = (
            self._target_row1_y
            if self._target_row1_y is not None
            else self.grid_rows[1][0].y
        )
        drag_end = Point(row4_cell.x, base_row1_y - DRAG_THRESHOLD_COMPENSATION)

        # 拖拽前后都把鼠标移到 (0,0) 再截对比图，消除悬停高亮与底部回弹动画造成的假帧差
        self.ctx.controller.mouse_move(Point(0, 0))
        if not sleep_interruptible(self.ctx, 0.05):
            return self.round_fail('人工结束')
        before = self._storage_signature(self.screenshot())

        log.info(
            f'[{self.op_name}] 第 {self._scroll_rounds} 次拖拽翻页(第4行->第2行): '
            f'({row4_cell.x:.0f},{row4_cell.y:.0f}) -> ({drag_end.x:.0f},{drag_end.y:.0f})'
        )
        self._grid_drag(drag_end, row4_cell)
        self.ctx.controller.mouse_move(Point(0, 0))
        if not sleep_interruptible(self.ctx, 0.45):
            return self.round_fail('人工结束')

        after = self._storage_signature(self.screenshot())
        if before is not None and after is not None and before.shape == after.shape:
            diff = float(np.abs(before.astype(np.int16) - after.astype(np.int16)).mean())
            if self.cache_type == 'drive_disk':
                if diff < DRAG_MOVE_MIN_DIFF:
                    log.info(f'[{self.op_name}] 帧差 {diff:.2f}，将按两行详情核对位移，已确认 {self.total_scanned} 格')
            elif diff < DRAG_MOVE_MIN_DIFF:
                log.info(f'[{self.op_name}] 拖拽后画面未移动(帧差 {diff:.2f})，已到底部，继续扫完最后一行')
                self._at_bottom = True
                target = self.grid_rows[3][0]
                self._grid_click(target)
                self.current_row_idx = 3
                self.current_col_idx = 0
                if not sleep_interruptible(self.ctx, 0.15):
                    return self.round_fail('人工结束')
                return self.round_success('换行')

        self.current_row_idx = 1
        self.current_col_idx = 0
        self._need_select_first = True
        return self.round_success('滚动')
