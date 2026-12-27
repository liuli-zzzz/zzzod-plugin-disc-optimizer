"""扫描始终需要在本机 Qt 窗口中明确确认。"""

from PySide6.QtCore import Qt
from PySide6.QtWidgets import QCheckBox, QDialog, QHBoxLayout, QLabel, QPushButton, QVBoxLayout

from .scan_once import ScanOptions, start_once

_dialog = None


class ScanDialog(QDialog):
    def __init__(self, ctx, index: int):
        super().__init__()
        self.ctx, self.index = ctx, index
        self.setWindowTitle(f'驱动盘优化器 · 实例 {index}')
        self.setWindowFlag(Qt.WindowType.WindowStaysOnTopHint)
        layout = QVBoxLayout(self)
        layout.setContentsMargins(22, 18, 22, 18)
        layout.setSpacing(12)
        layout.addWidget(QLabel('<b>这次要扫描哪些内容？</b>'))
        layout.addWidget(QLabel('请先确认游戏账号并回到大世界。扫描会操作游戏窗口，\n读取画面并在本机保存结果。按 F10 可停止。'))
        self.discs = QCheckBox('驱动盘')
        self.max_only = QCheckBox('只扫满级盘')
        self.engines = QCheckBox('音擎')
        self.agents = QCheckBox('代理人（含影画）')
        row = QHBoxLayout()
        row.addWidget(self.discs)
        row.addWidget(self.max_only)
        layout.addLayout(row)
        layout.addWidget(self.engines)
        layout.addWidget(self.agents)
        for box in (self.discs, self.engines, self.agents):
            box.setChecked(True)
        self.discs.toggled.connect(self.max_only.setEnabled)
        self.note = QLabel('完成后同步到本实例的选盘页。下次打开不会自动扫描。')
        layout.addWidget(self.note)
        actions = QHBoxLayout()
        cancel = QPushButton('取消')
        cancel.clicked.connect(self.reject)
        cancel.setDefault(True)
        self.start = QPushButton('开始扫描一次')
        self.start.setAutoDefault(False)
        self.start.clicked.connect(self.confirm)
        actions.addStretch()
        actions.addWidget(cancel)
        actions.addWidget(self.start)
        layout.addLayout(actions)
        cancel.setFocus()

    def confirm(self):
        options = ScanOptions(self.discs.isChecked(), self.engines.isChecked(), self.agents.isChecked(),
                              self.discs.isChecked() and self.max_only.isChecked())
        if self.ctx.current_instance_idx != self.index:
            self.note.setText('实例已切换，请在当前实例重新打开。')
            return
        # 桌面版与一条龙复用端口。先确保本轮能接收结果，避免扫完才发现冲突。
        from .flyout import _service
        try:
            _service(self.index, self.ctx)
        except (OSError, ValueError):
            self.note.setText('请先在桌面选盘启动窗口按回车关闭服务，再重试。')
            return
        error = start_once(self.ctx, self.index, options)
        if error:
            self.note.setText(error)
        else:
            self.accept()


def show_options(ctx, index: int):
    global _dialog
    if _dialog is None or not _dialog.isVisible():
        _dialog = ScanDialog(ctx, index)
    _dialog.showNormal()
    _dialog.raise_()
    _dialog.activateWindow()
