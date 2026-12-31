"""播放、设置齿轮和扫描完成后的交接共用同一实例服务。"""

from pathlib import Path
from threading import RLock
import webbrowser

from one_dragon.utils.os_utils import get_work_dir
from one_dragon_qt.widgets.app_setting.app_setting_flyout import AppSettingFlyout
from PySide6.QtCore import Qt, QTimer, QUrl
from PySide6.QtGui import QDesktopServices
from PySide6.QtWidgets import QApplication, QComboBox, QHBoxLayout, QLabel, QPushButton

from .scan_exports import ScanExport, list_exports
from .serve import Session, port_for

_sessions: dict[int, Session] = {}
_quit_hook = None
_lock = RLock()


def stop_all():
    with _lock:
        for session in list(_sessions.values()):
            session.close()
        _sessions.clear()


def _offer_scan(ctx, index: int):
    # HTTP 和 ▶ 都可能在后台线程，只在 Qt 主线程展示原生确认框。
    app = QApplication.instance()
    if app and not app.closingDown():
        from .scan_dialog import show_options
        QTimer.singleShot(0, app, lambda: show_options(ctx, index))


def _service(index: int, ctx=None) -> Session:
    """The play button, gear and export worker share the same instance and port."""
    global _quit_hook
    with _lock:
        if index not in _sessions:
            if _quit_hook is None:
                app = QApplication.instance()
                if app is None or app.closingDown():
                    raise ValueError('请在一条龙界面启动本地选盘。')
                _quit_hook = app.aboutToQuit.connect(stop_all, Qt.ConnectionType.DirectConnection)
            _sessions[index] = Session(index)
        if ctx is not None:
            from .mark_dialog import offer_calibration, offer_marks
            _sessions[index].server.show_dialog = lambda: _offer_scan(ctx, index)
            _sessions[index].server.offer_marks = lambda plan: offer_marks(ctx, index, plan)
            _sessions[index].server.show_calibration = lambda: offer_calibration(ctx, index)
        return _sessions[index]


def open_workbench(index: int, ctx) -> bool:
    """Play only opens this instance. Do not pick or import an export."""
    return webbrowser.open(_service(index, ctx).url, new=2)


def sync_export(index: int, path: Path, exported: bytes, ctx=None) -> bool:
    # Shared directories contain multiple accounts. Never pick "latest".
    item = next((row for row in list_exports(Path(get_work_dir())) if row.path == path), None)
    if not item or item.read() != exported:
        return False
    server = _service(index, ctx).server
    url = server.preview_url(item.path.name, exported, sync=True)
    return webbrowser.open(url, new=2)


class DiscFlyout(AppSettingFlyout):
    def _setup_ui(self, layout):
        self.status = QLabel()
        self.status.setFixedWidth(328)
        self.status.setWordWrap(True)
        self.status.setTextFormat(Qt.TextFormat.PlainText)
        self.status.setTextInteractionFlags(Qt.TextInteractionFlag.TextSelectableByMouse)
        layout.addWidget(self.status)

        self.scan = QPushButton('扫描一次…')
        self.scan.clicked.connect(self.scan_options)
        layout.addWidget(self.scan)

        row = QHBoxLayout()
        self.files = QComboBox()
        self.files.setAccessibleName('仓库扫描器导出文件')
        self.files.setMinimumWidth(240)
        self.refresh = QPushButton('刷新')
        self.refresh.clicked.connect(self.init_config)
        row.addWidget(self.files, 1)
        row.addWidget(self.refresh)
        layout.addLayout(row)

        self.preview = QPushButton('预览所选导出')
        self.launch = QPushButton('打开本地选盘')
        self.stop = QPushButton('停止本实例服务')
        self.preview.clicked.connect(self.preview_export)
        self.launch.clicked.connect(self.open_local)
        self.stop.clicked.connect(self.stop_local)
        for widget in (self.preview, self.launch, self.stop):
            layout.addWidget(widget)

    def init_config(self):
        self.scan.setEnabled(False)
        self.files.clear()
        self.files.setEnabled(False)
        self.preview.setEnabled(False)
        try:
            self.index = self.ctx.current_instance_idx
            port = port_for(self.index)
            if self.index is None:
                raise ValueError('请选择实例后重新打开设置')
        except ValueError as error:
            self.status.setText(str(error))
            self.stop.setEnabled(False)
            self.launch.setEnabled(False)
            return
        self.scan.setEnabled(True)
        self.launch.setEnabled(True)
        self.stop.setEnabled(self.index in _sessions)
        header = f'实例 {self.index}  ·  127.0.0.1:{port}\n'
        try:
            exports = list_exports(Path(get_work_dir()))
        except (OSError, RuntimeError):
            self.status.setText(header + '无法读取导出目录。可打开本地选盘，手选 JSON。')
            return
        if not exports:
            self.files.addItem('尚无扫描器导出')
            self.status.setText(header + '默认不扫描。首次可扫描一次，或打开选盘导入文件。')
            return
        for item in exports:
            self.files.addItem(item.label, item)
            self.files.setItemData(self.files.count() - 1, item.path.name, Qt.ItemDataRole.ToolTipRole)
        self.files.setEnabled(True)
        self.preview.setEnabled(True)
        self.status.setText(header + '默认不扫描。扫描后自动同步，也可按时间选文件预览。')

    def scan_options(self):
        if self.ctx.current_instance_idx != self.index:
            self.init_config()
            return
        from .scan_dialog import show_options
        show_options(self.ctx, self.index)

    def preview_export(self):
        item = self.files.currentData()
        if isinstance(item, ScanExport):
            self._open(item)

    def open_local(self):
        self._open(None)

    def _open(self, item: ScanExport | None):
        if self.ctx.current_instance_idx != self.index:
            self.init_config()
            return
        try:
            data = item.read() if item else None
        except ValueError as error:
            self.status.setText(str(error))
            return
        except (OSError, RuntimeError):
            self.status.setText('无法读取所选导出，请刷新列表或手选文件。')
            return
        try:
            session = _service(self.index, self.ctx)
            self.stop.setEnabled(True)
            url = session.url
            if item is not None and data is not None:
                url = session.server.preview_url(item.path.name, data)
            if QDesktopServices.openUrl(QUrl(url)):
                message = '请在浏览器确认目标存档。\n' if item else '已启动本地选盘，可重新打开。\n'
            else:
                if item:
                    session.server.discard_preview()
                message = '请复制地址到本机浏览器，再手选文件。\n'
            self.status.setText(message + session.url)
        except (OSError, ValueError, TypeError) as error:
            self.status.setText('无法启动本地选盘。' + str(error))

    def stop_local(self):
        if self.ctx.current_instance_idx != self.index:
            self.init_config()
            return
        with _lock:
            session = _sessions.pop(self.index, None)
            if session:
                session.close()
        self.init_config()
