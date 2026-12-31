"""一次请求仅在本次宿主运行线程上可见。播放、日常和导出回调不继承。"""

from dataclasses import dataclass
from collections.abc import Callable
from threading import Lock, Thread, local

from one_dragon.base.operation.application.application_const import DEFAULT_GROUP_ID

from .const import APP_ID
from .mark_plan import Check


@dataclass(frozen=True)
class ScanOptions:
    scan_drive_disk: bool
    scan_wengine: bool
    scan_agent: bool
    only_max_level_drive_disk: bool = False


@dataclass(frozen=True)
class MarkOptions:
    check: Check
    buttons: object
    execute: bool
    finished: Callable[[], None]
    single: bool = False


_request = local()
_busy = Lock()


def take_scan(ctx, index: int) -> ScanOptions | MarkOptions | None:
    pending = getattr(_request, 'pending', None)
    if pending is None:
        return None
    del _request.pending
    owner, expected, options = pending
    if owner is not ctx or index != expected or ctx.current_instance_idx != expected:
        raise ValueError('实例已切换，扫描已取消。')
    return options


def start_once(ctx, index: int, options: ScanOptions | MarkOptions) -> str:
    if isinstance(options, ScanOptions) and not (options.scan_drive_disk or options.scan_wengine or options.scan_agent):
        return '请至少选择一项。'
    if ctx.current_instance_idx != index:
        return '实例已切换，请在当前实例重新打开。'
    if not ctx.ready_for_application:
        return '一条龙还在初始化，请稍后再试。'
    run = ctx.run_context
    if not run.is_context_stop or run.current_application is not None or not _busy.acquire(False):
        return '已有任务运行中，请结束后再试。'

    def worker():
        try:
            if ctx.current_instance_idx != index:
                return
            _request.pending = ctx, index, options
            # 与 ▶ 使用相同的宿主执行器，沿用暂停、F10、画面作用域及结束清理。
            run.run_application(APP_ID, index, DEFAULT_GROUP_ID, init_timeout=0)
        finally:
            _request.pending = None
            _busy.release()
            if isinstance(options, MarkOptions):
                options.finished()

    try:
        Thread(target=worker, name='disc-scan-once', daemon=True).start()
    except RuntimeError:
        _busy.release()
        return '无法启动扫描，请稍后再试。'
    return ''
