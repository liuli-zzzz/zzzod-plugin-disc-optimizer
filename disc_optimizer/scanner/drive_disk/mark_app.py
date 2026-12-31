"""One explicit host operation. No auto-navigation, salvage, unlock or change of account."""

from __future__ import annotations

import time

import cv2
from one_dragon.base.geometry.point import Point
from one_dragon.base.operation.application_base import Application
from one_dragon.base.operation.operation_node import operation_node
from one_dragon.utils.log_utils import log

from ...const import APP_ID
from ...scan_once import MarkOptions
from ..plugin_workspace import sleep_interruptible
from ..repo_total import ocr_repo_total
from ..warehouse_nav import read_top_title
from .disc_pages import detail_mark, similar
from .drive_disk_scan_app import DriveDiskScanApp
from .mark_ocr import Reader, footer_state
from .mark_vision import check_layout, crop_buttons, selection


class MarkWalk(DriveDiskScanApp):
    """Reuse the scanner's grid and overlap accounting, never its OCR queue or exports."""

    def __init__(self, ctx, index, options: MarkOptions):
        super().__init__(ctx)
        self.options = options
        self.review = options.check
        self.index = index
        self.reader = Reader(ctx, self.parser)
        self.pending = {}
        self.unknown = []
        self.first = None
        self.anchor = None
        self.deadline = time.monotonic() + 3600

    def guard(self):
        if (
            not self.ctx.run_context.is_context_running
            or self.ctx.current_instance_idx != self.index
            or time.monotonic() > self.deadline
        ):
            raise ValueError('已停止、超时或实例已切换')
        if not self.review.handle or check_layout(self.ctx.controller) != self.review.handle:
            raise ValueError('游戏窗口发生变化')
        return True

    def wait_frame(self, delay=0.15):
        if not sleep_interruptible(self.ctx, delay):
            raise ValueError('已停止')
        self.guard()
        frame = self.screenshot()
        if frame is None or frame.shape != (1080, 1920, 3):
            raise ValueError('游戏截图无效')
        return frame

    def check_page(self):
        self.guard()
        if '驱动仓库' not in read_top_title(self):
            raise ValueError('请停在驱动仓库，关闭筛选与弹窗')
        if ocr_repo_total(self, '驱动盘') != self.expected_total:
            raise ValueError('仓库数量变化，需重新核对')
        if footer_state(self.ctx.ocr, self.wait_frame(0)) == 'controller':
            raise ValueError('请切换为键鼠操作，保持驱动仓库在前台')

    def _detect_grid_rows(self, screen):
        rows = super()._detect_grid_rows(screen)
        for row in rows:
            for index, p in enumerate(row):
                # In some frames CV returns the selected tile's outer border
                # instead of its rarity strip. Normalize only a verified border.
                if min(abs(p.y - y) for y in (275, 449, 623, 797)) <= 15:
                    strip = Point(p.x, p.y + 45)
                    if selection(screen, strip):
                        row[index] = strip
        return rows

    def _grid_click(self, point):
        self.guard()
        if not (100 < point.x < 1320 and 230 < point.y < 885):
            raise ValueError('仓库格坐标异常')
        if self.anchor is None:
            self.check_page()
        self.anchor = point
        self.guard()
        return self.ctx.controller.click(point)

    def _grid_drag(self, end, start):
        self.check_page()
        if not (100 < start.x < 1320 and 760 < start.y < 886 and 390 < end.y < 580):
            raise ValueError('翻页位置异常')
        self.guard()
        return super()._grid_drag(end, start)

    def _submit_disc(self, panel):
        self.total_scanned += 1
        self.review.visited = self.total_scanned
        if self.options.execute:
            return
        key, state, mark, position = self.pending.pop(id(panel))
        if key is None:
            self.review.unknown += 1
            self.unknown.append(mark)
        elif key in self.review.plan.targets:
            self.review.observe(key, state, mark, position)

    def _check_landing(self):
        result = super()._check_landing()
        self.pending.clear()  # overlapping rows were never submitted
        return result

    def read(self, frame):
        if frame is None or not selection(frame, self.anchor):
            raise ValueError('选中框和目标格不符')
        panel = frame[267:768, 1408:1838].copy()
        key = self.reader.identify(panel)
        if not key or key not in self.review.plan.targets:
            return panel, key, 'unknown'
        if not self.reader.free(panel):
            return panel, key, 'worn'
        hint = footer_state(self.ctx.ocr, frame)
        if hint == 'controller':
            raise ValueError('游戏已切换为手柄模式，已停止')
        if self.options.buttons is None:
            return panel, key, hint if hint in ('lock', 'trash') else 'uncalibrated'
        state = self.options.buttons.read(crop_buttons(frame))
        return panel, key, state if state == hint else 'conflict'

    def toggle(self, key):
        self.check_page()
        self.guard()
        controller = self.ctx.controller
        controller.mouse_move(Point(0, 0))

        def read_again():
            panel, current, state = self.read(self.wait_frame())
            if not similar(detail_mark(panel), self.review.samples[key]):
                raise ValueError('盘面与预检不同，停止操作')
            return current, state

        def click(action):
            # Recheck focus, grid and button pixels after the potentially slow OCR.
            frame = self.wait_frame(0.05)
            buttons = self.options.buttons
            if (
                not selection(frame, self.anchor)
                or buttons.read(crop_buttons(frame)) != 'clear'
                or not similar(detail_mark(frame[267:768, 1408:1838]), self.review.samples[key])
            ):
                raise ValueError('点击前画面已变化，已停止')
            self.guard()
            ok = controller.click(Point(*buttons.points[action]))
            if ok is False:
                return False
            self.guard()
            controller.mouse_move(Point(0, 0))
            return sleep_interruptible(self.ctx, 0.40)

        self.review.apply(key, read_again, click, self.guard)

    def _save_screenshot(self, row, col, screenshot):
        self.guard()
        point = self.grid_rows[row][col]
        if abs(self.anchor.x - point.x) > 10 or abs(self.anchor.y - point.y) > 10:
            raise ValueError('网格已移动，停止以免错盘')
        if screenshot is None or not selection(screenshot, point):
            screenshot = self.wait_frame(0.25)
        panel, key, state = self.read(screenshot)
        mark = detail_mark(panel)
        if key is None or self._pages.last_mark is not None and similar(self._pages.last_mark, mark):
            panel, key, state = self.read(self.wait_frame())
            mark = detail_mark(panel)
        if not cv2.countNonZero(mark):
            raise ValueError('详情为空')
        if self.first is None:
            self.first = mark
            if self.options.execute:
                if self.review.first is None or not similar(mark, self.review.first):
                    raise ValueError('首盘与预检不符，请回到仓库顶部并保持排序')
            else:
                self.review.first = mark
        position = (self._scroll_rounds, row, col)
        if self.options.execute:
            if key in self.review.plan.targets and self.review.can_apply(key):
                if self.review.positions[key] != position:
                    raise ValueError('盘在仓库中的位置与预检不符，请重新核对')
                if state != 'clear':
                    raise ValueError('预检后盘的状态或穿戴发生变化')
                self.toggle(key)
        else:
            self.pending[id(panel)] = (key, state, mark, position)
        if self._pages.add(row, panel, mark, after_drag=self._scroll_rounds > 0):
            self._submit_disc(panel)

    def current_only(self):
        # Explicitly selected physical copy, never search for another one or move the grid.
        self.check_page()
        frame = self.wait_frame()
        hits = [point for row in self._detect_grid_rows(frame) for point in row if selection(frame, point)]
        if len(hits) != 1 or len(self.review.plan.targets) != 1:
            raise ValueError('只允许一张盘，且需有唯一的选中框')
        self.anchor = hits[0]
        panel, key, state = self.read(frame)
        if key not in self.review.plan.targets:
            raise ValueError('选中盘详情与清单不符，未操作')
        self.review.visited = 1
        position = (self.anchor.x, self.anchor.y)
        if self.options.execute:
            previous = self.review.positions[key]
            if len(previous) != 2 or any(abs(a - b) > 8 for a, b in zip(previous, position)):
                raise ValueError('当前格与预检不同，请重新核对')
            self.toggle(key)
        else:
            self.review.observe(key, state, detail_mark(panel), position)
            self.review.completed = True

    def traverse(self):
        self.guard()
        self.check_page()
        self.guard()
        # Drive these three scanner methods explicitly. Never retry an exception
        # or let the operation engine launch a game through a fallback route.
        result = self.initialize_align()
        while result.is_success:
            result = self.detect_grid()
            if not result.is_success:
                break
            self.guard()
            result = self.scan_current_row()
            if self.options.execute and not self.review.eligible():
                return
            if result.status not in ('换行', '滚动'):
                break
        if not result.is_success or self.incomplete_reason or self.total_scanned != self.expected_total:
            raise ValueError(self.incomplete_reason or '仓库遍历不完整，请检查筛选、排序与首行')
        if self.options.execute:
            if self.review.eligible():
                raise ValueError('部分目标未重新找到，未继续点击')
            return
        self.check_page()
        for key, mark in self.review.samples.items():
            if any(similar(mark, other) for other in self.unknown):
                self.review.states[key] = 'ambiguous'
        self.review.completed = True


class MarkApp(Application):
    def __init__(self, ctx, index, options):
        super().__init__(
            ctx,
            app_id=APP_ID,
            op_name='驱动盘 · 账号标记',
            need_check_game_win=False,
            use_factory_run_record=False,
        )
        self.index = index
        self.options = options

    @operation_node(
        name='核对驱动仓库', is_start_node=True, node_max_retry_times=0, screenshot_before_round=False
    )
    def mark(self):
        check = self.options.check
        try:
            if not self.ctx.is_game_window_ready or self.ctx.current_instance_idx != self.index:
                raise ValueError('请在当前实例打开游戏的驱动仓库')
            handle = check_layout(self.ctx.controller)
            if not handle:
                raise ValueError('未识别游戏窗口')
            if self.options.execute:
                if (
                    self.options.buttons is None
                    or not check.completed
                    or check.started
                    or not check.eligible()
                    or check.handle != handle
                ):
                    raise ValueError('预检无效或已使用，请重新核对')
                check.started = True
            else:
                if check.handle:
                    raise ValueError('请重新发起预检')
                check.handle = handle
            walk = MarkWalk(self.ctx, self.index, self.options)
            if not self.options.execute:
                walk.guard()
                check.total = ocr_repo_total(walk, '驱动盘') or 0
            if not 0 < check.total <= 10000:
                raise ValueError('未读到可信的仓库总数')
            walk.expected_total = check.total
            if self.options.single:
                walk.current_only()
            else:
                walk.traverse()
            check.message = '已结束，请核对逐盘结果' if self.options.execute else '核对完成，尚未修改游戏'
            return self.round_success(check.message)
        except ValueError as exc:
            check.message = str(exc)
        except Exception as exc:
            log.warning('账号标记中止 %s', type(exc).__name__)
            check.message = '识别或操作异常，已停止，请检查游戏界面'
        return self.round_fail(check.message)
