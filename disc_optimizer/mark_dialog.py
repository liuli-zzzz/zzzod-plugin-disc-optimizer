"""An in-memory request can only open a local Qt review. No task is scheduled."""

from __future__ import annotations

from threading import Lock
from time import monotonic

from PySide6.QtCore import QTimer, Qt, Signal
from PySide6.QtWidgets import (
    QApplication,
    QCheckBox,
    QDialog,
    QFileDialog,
    QHBoxLayout,
    QLabel,
    QPlainTextEdit,
    QPushButton,
    QVBoxLayout,
)

from .const import APP_ID
from .mark_plan import Check, NAMES, set_names
from .scan_once import MarkOptions, start_once

_pending = Lock()
_window = None


def _dismissed(_result):
    global _window
    dialog, _window = _window, None
    if dialog is not None:
        dialog.clock.stop()
        dialog.deleteLater()
        _pending.release()


def offer_marks(ctx, index, plan):
    return _offer(ctx, index, lambda: MarkDialog(ctx, index, plan))


def offer_calibration(ctx, index):
    return _offer(ctx, index, lambda: CalibrationDialog(ctx, index))


def _offer(ctx, index, make_dialog):
    app = QApplication.instance()
    if not app or app.closingDown() or ctx.current_instance_idx != index or not _pending.acquire(False):
        return False

    def open_review():
        global _window
        try:
            _window = make_dialog()
            _window.finished.connect(_dismissed)
            _window.show()
            _window.raise_()
            _window.activateWindow()
        except Exception:
            _pending.release()
            raise

    QTimer.singleShot(0, app, open_review)
    return True


SAMPLE_NAMES = (('clear', '普通'), ('lock', '锁定'), ('trash', '弃置'))


class _SamplingDialog(QDialog):
    """Share the per-instance samples without attaching a plan to calibration."""

    success_hint = '校准通过。请恢复示例盘状态，再开始核对。'

    def __init__(self, ctx, index):
        super().__init__()
        from .scanner.drive_disk.mark_vision import Calibration

        self.ctx, self.index = ctx, index
        self.folder = ctx.get_plugin_data_dir(APP_ID) / 'marking' / str(index)
        self.calibration = Calibration()
        self.buttons = None
        self.running = False
        self.cancel = QPushButton('关闭')
        self.cancel.clicked.connect(self.reject)
        self.cancel.setAutoDefault(False)
        self.cancel.setDefault(True)

    def add_samples(self, layout):
        bar = QHBoxLayout()
        self.capture = {}
        for key, title in SAMPLE_NAMES:
            button = QPushButton('取样 · ' + title)
            button.setMinimumHeight(32)
            button.clicked.connect(lambda _, k=key: self.sample(k))
            button.setAutoDefault(False)
            self.capture[key] = button
            bar.addWidget(button)
        self.use_file = QCheckBox('从截图取样')
        self.use_file.setToolTip('选择三张完整的 16:9 游戏截图，可遮挡 UID。只读取本机文件。')
        self.reset = QPushButton('重置本次取样')
        self.reset.setAutoDefault(False)
        self.reset.clicked.connect(self.reset_samples)
        bar.addWidget(self.use_file)
        bar.addWidget(self.reset)
        layout.addLayout(bar)
        self.note = QLabel()
        self.note.setWordWrap(True)
        self.note.setTextFormat(Qt.TextFormat.PlainText)
        layout.addWidget(self.note)

    def load_samples(self, initial_hint):
        self.clock = QTimer(self)
        self.clock.timeout.connect(self.progress)
        self.clock.start(1000)
        try:
            from .scanner.drive_disk.mark_vision import Buttons

            self.buttons = Buttons.load(self.folder)
        except Exception:
            self.note.setText('校准文件无法读取，请重新取样。')
        else:
            self.note.setText('已载入本机按钮校准。' if self.buttons else initial_hint)

    def invalidate(self):
        self.refresh()

    def refresh(self):
        ready = not self.running and self.ctx.current_instance_idx == self.index
        for button in self.capture.values():
            button.setEnabled(ready)
        self.use_file.setEnabled(ready)
        self.reset.setEnabled(ready and bool(self.calibration.samples))
        self.cancel.setEnabled(not self.running)

    def progress(self):
        if self.ctx.current_instance_idx != self.index and not self.running:
            self.invalidate()
            self.note.setText('一条龙实例已切换，请关闭并从对应实例重新打开。')

    def closeEvent(self, event):
        if self.running:
            event.ignore()
            return
        super().closeEvent(event)

    def reject(self):
        if not self.running:
            self.clock.stop()
            super().reject()

    def reset_samples(self):
        from .scanner.drive_disk.mark_vision import Calibration, Buttons

        self.invalidate()
        self.calibration = Calibration()
        for button in self.capture.values():
            button.setText(button.text().rstrip(' ✓'))
        try:
            self.buttons = Buttons.load(self.folder)
        except Exception:
            self.buttons = None
        self.note.setText(
            '已清空本次取样。' + ('已恢复上次校准。' if self.buttons else '仍需三种状态的样本。')
        )
        self.refresh()

    def sample(self, key):
        if self.running or self.ctx.current_instance_idx != self.index:
            return
        self.invalidate()
        self.running = True
        self.refresh()
        if self.use_file.isChecked():
            path, _ = QFileDialog.getOpenFileName(
                self, self.capture[key].text() + ' · 完整游戏画面', '', '游戏截图 (*.png *.jpg *.jpeg *.webp)'
            )
            if path:
                self.collect(key, path)
            else:
                self.running = False
                self.refresh()
            return
        self.note.setText('3 秒后读取游戏画面，请切回驱动仓库并把鼠标移开按钮。')
        self.showMinimized()
        QTimer.singleShot(3000, lambda: self.collect(key))

    def collect(self, key, path=None):
        try:
            from .scanner.drive_disk.mark_vision import check_layout, read_sample

            if self.ctx.current_instance_idx != self.index or not self.ctx.run_context.is_context_stop:
                raise ValueError('实例变更或任务运行中')
            if path:
                frame = read_sample(path)
            else:
                controller = self.ctx.controller
                controller.game_win.init_win()
                handle = check_layout(controller)
                _, frame = controller.screenshot(independent=True)
                if not handle or frame is None or handle != check_layout(controller):
                    raise ValueError('未读到稳定的前台游戏窗口')
            self.buttons = None
            buttons = self.calibration.add(key, frame)
            self.capture[key].setText(self.capture[key].text().rstrip(' ✓') + ' ✓')
            missing = [label for k, label in SAMPLE_NAMES if k not in self.calibration.samples]
            if missing:
                self.note.setText(f'已取样 {len(self.calibration.samples)}/3，下一步请取样「{missing[0]}」。')
            if buttons:
                buttons.save(self.folder)
                self.reset_samples()
                if not self.buttons:
                    raise ValueError('校准文件读回失败。请检查目录权限后重新取样。')
                self.note.setText(self.success_hint)
        except ValueError as e:
            self.note.setText(str(e))
        except Exception:
            self.note.setText('取样未完成，请检查游戏前台窗口和截图设置。')
        finally:
            self.running = False
            self.showNormal()
            self.activateWindow()
            self.refresh()


class CalibrationDialog(_SamplingDialog):
    """A sample-only window with no targets, execution controls or task dispatch."""

    success_hint = '校准通过，已保存三种按钮状态。请恢复示例盘原状，关闭后回到网页点「锁定 / 弃置」。'

    def __init__(self, ctx, index):
        super().__init__(ctx, index)
        self.setWindowTitle(f'驱动盘 · 实例 {index} · 锁定与弃置校准')
        self.resize(690, 375)
        layout = QVBoxLayout(self)
        layout.setContentsMargins(20, 18, 20, 16)
        layout.setSpacing(12)
        title = QLabel('校准游戏内锁定与弃置')
        title.setStyleSheet('font-size: 18px; font-weight: 700')
        layout.addWidget(title)
        for text in (
            '在简体中文「驱动仓库」用前台键鼠选同一张未穿戴的闲盘。使用 16∶9 窗口，至少 1280×720，保留完整详情和底部提示。',
            '<b>1　普通</b>　确认没有锁定或弃置标记，点「取样 · 普通」。<br>'
            '<b>2　锁定</b>　手动锁定同一张盘，点「取样 · 锁定」。<br>'
            '<b>3　弃置</b>　先手动解锁，再标记弃置，点「取样 · 弃置」。',
            '每次点击取样后，请在 <b>3 秒内</b> 切回游戏并移开鼠标。已有截图可勾选「从截图取样」，按状态选择三张完整画面，UID 可遮挡。只在本机保存按钮区域。',
            '<b>完成后请恢复原状。</b> 取样窗口不会替你改盘。先检查其他任务的拆解设置，避免误拆已弃置的盘。',
        ):
            label = QLabel(text)
            label.setWordWrap(True)
            layout.addWidget(label)
        layout.addStretch()
        self.add_samples(layout)
        layout.addWidget(self.cancel, alignment=Qt.AlignmentFlag.AlignRight)
        self.load_samples('尚未校准。请先取样普通状态。')
        self.refresh()


class MarkDialog(_SamplingDialog):
    done_work = Signal()

    def __init__(self, ctx, index, plan):
        super().__init__(ctx, index)
        self.plan = plan
        self.action = '锁定' if plan.action == 'lock' else '弃置'
        self.check = Check(plan)
        self.names = set_names()
        self.executing = False
        self.expiry = 0
        self.setWindowTitle(f'驱动盘 · 实例 {index} · 游戏内{self.action}')
        self.resize(720, 560)
        layout = QVBoxLayout(self)
        layout.setSpacing(10)
        layout.addWidget(
            QLabel(
                f'<b>{self.action}清单 · {len(plan.targets)} 张</b>　只对本次核对成功的盘设置标记，F10 停止。'
            )
        )
        help_text = QLabel(
            '请核实账号，使用简体中文、前台键鼠和 16:9 窗口，保持底部操作提示可见。单张模式请先选中实物。批量请清空筛选，回到首行。'
            '批量核对会逐格点击，不改标记。执行前请回到相同首行，保持排序和账号不变。'
        )
        help_text.setWordWrap(True)
        layout.addWidget(help_text)
        if plan.action == 'trash':
            risk = QLabel(
                '注意：一条龙其他任务可能会拆解「全部已弃置」。请先检查相关设置。本功能不拆解，撤销本地标记不会恢复游戏。'
            )
            risk.setWordWrap(True)
            risk.setStyleSheet('color:#bf4826;font-weight:600')
            layout.addWidget(risk)
        self.records = QPlainTextEdit()
        self.records.setReadOnly(True)
        layout.addWidget(self.records)
        tip = QLabel(
            '首次校准请在游戏内选择一张闲盘，按对应状态分别取样，最后恢复原样。'
            '点取样后 3 秒内切回游戏并移开鼠标。也可勾选「从截图取样」，分别选三张完整游戏截图。只保存按钮区域小图。'
        )
        tip.setWordWrap(True)
        layout.addWidget(tip)
        self.add_samples(layout)
        self.single = QCheckBox('只核对当前选中的这一张，不翻页。请本人确认具体实物。')
        self.single.setVisible(len(plan.targets) == 1)
        self.single.setChecked(len(plan.targets) == 1)
        self.single.toggled.connect(self.invalidate)
        layout.addWidget(self.single)
        self.consent = QCheckBox(f'我已核实账号、上方可执行清单和排序，确认在游戏内{self.action}。')
        self.consent.toggled.connect(self.refresh)
        layout.addWidget(self.consent)
        row = QHBoxLayout()
        self.preview = QPushButton('先核对，不改标记')
        self.preview.clicked.connect(lambda: self.run(False))
        self.commit = QPushButton('执行')
        self.commit.clicked.connect(lambda: self.run(True))
        for button in (self.cancel, self.preview, self.commit):
            button.setAutoDefault(False)
            row.addWidget(button)
        layout.addLayout(row)
        self.done_work.connect(self.finished_work, Qt.ConnectionType.QueuedConnection)
        self.load_samples('尚未校准，可先核对盘面。要改游戏标记，请先取样三种状态。')
        self.render()
        self.refresh()

    def render(self):
        lines = []
        for d, ref in self.plan.targets.items():
            group, slot, level, main, pairs = d
            stats = ' / '.join(NAMES[k] + (f'+{n - 1}' if n > 1 else '') for k, n in pairs)
            state = self.check.status(d) if self.check.handle else '待核对'
            if self.check.started and self.check.can_apply(d):
                state = '未执行'
            lines.append(f'[{state}] {ref}　{self.names[group]} [{slot}] +{level}　{NAMES[main]}　{stats}')
        self.records.setPlainText('\n'.join(lines))

    def invalidate(self):
        self.check = Check(self.plan)
        self.expiry = 0
        self.consent.setChecked(False)
        self.render()
        self.refresh()

    def refresh(self):
        ready = not self.running and self.ctx.current_instance_idx == self.index
        n = len(self.check.eligible()) if self.check.completed and not self.check.started else 0
        self.consent.setEnabled(ready and self.buttons is not None and n > 0 and monotonic() < self.expiry)
        self.commit.setEnabled(self.consent.isEnabled() and self.consent.isChecked())
        self.commit.setText(f'在游戏内{self.action} {n} 张')
        self.preview.setEnabled(ready)
        self.single.setEnabled(not self.running)
        super().refresh()

    def progress(self):
        if self.running and self.check.total:
            c = self.check
            self.note.setText(
                f'已检查 {c.visited}/{1 if self.single.isChecked() else c.total} 格，已回读 {len(c.confirmed)} 张。按 F10 可停止。'
            )
        if self.expiry and monotonic() >= self.expiry and not self.running:
            self.note.setText('预检已过期，请重新核对。')
            self.invalidate()
        super().progress()

    def run(self, execute):
        if self.running or execute and self.buttons is None:
            return
        if execute:
            self.refresh()
            if not self.commit.isEnabled():
                return
        else:
            self.invalidate()
        self.expiry = 0
        self.check.message = ''
        self.check.visited = 0
        self.executing = execute
        self.running = True
        self.refresh()
        options = MarkOptions(self.check, self.buttons, execute, self.done_work.emit, self.single.isChecked())
        self.showMinimized()
        error = start_once(self.ctx, self.index, options)
        if error:
            self.check.message = error
            self.finished_work()

    def finished_work(self):
        self.running = False
        self.showNormal()
        self.activateWindow()
        c = self.check
        if self.executing:
            # Even a dispatch failure consumes the previous consent and review.
            c.started = True
            self.executing = False
        if c.completed and not c.started and self.buttons is not None:
            self.expiry = monotonic() + 600
        self.consent.setChecked(False)
        self.render()
        self.refresh()
        msg = (c.message or '已中止，未完成核对').rstrip('。')
        if c.completed and self.buttons is None:
            msg += '，仅核对盘面。校准后请重新核对'
        self.note.setText(
            f'{msg}。可执行 {len(c.eligible()) if not c.started else 0}，已回读 {len(c.confirmed)}，'
            f'待人工确认 {len(c.attempted - c.confirmed)}，未识别 {c.unknown} 格。'
            + ('请保持当前盘选中。' if self.single.isChecked() else '再次运行前请回到首行。')
        )
