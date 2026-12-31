"""Open the current local workspace on demand, independently of scanning."""

from one_dragon.base.operation.application.application_factory import ApplicationFactory
from one_dragon.base.operation.application_base import Application
from one_dragon.base.operation.operation_node import operation_node

from . import const


class DiscOptimizer(Application):
    def __init__(self, ctx, instance_idx):
        self.scan_instance = instance_idx
        super().__init__(ctx, app_id=const.APP_ID, op_name=const.APP_NAME,
                         need_check_game_win=False, use_factory_run_record=False)

    def accept_scan(self, path, exported: bytes) -> bool:
        # Called by the scanner after closing the export. No operation execution.
        if self.ctx.current_instance_idx != self.scan_instance:
            return False
        from .flyout import sync_export
        return sync_export(self.scan_instance, path, exported, self.ctx)

    @operation_node(name='打开本地选盘', is_start_node=True, screenshot_before_round=False)
    def open_local(self):
        if self.ctx.current_instance_idx != self.scan_instance:
            return self.round_fail('实例已切换，请在当前实例重新打开。')
        from .flyout import open_workbench
        try:
            if open_workbench(self.scan_instance, self.ctx):
                return self.round_success('已打开本地选盘')
        except (ValueError, OSError, RuntimeError) as exc:
            return self.round_fail(f'选盘启动失败，{exc}')
        return self.round_fail('无法打开浏览器，请从设置齿轮复制本机地址。')


class DiscOptimizerFactory(ApplicationFactory):
    def __init__(self, ctx):
        super().__init__(const)
        self.ctx = ctx

    def create_application(self, instance_idx: int, group_id: str):
        from .scan_once import take_scan, MarkOptions
        options = take_scan(self.ctx, instance_idx)
        if isinstance(options, MarkOptions):
            from .scanner.drive_disk.mark_app import MarkApp
            return MarkApp(self.ctx, instance_idx, options)
        if options is not None:
            from .scanner.app import InventoryScanApp
            return InventoryScanApp(self.ctx, options)
        return DiscOptimizer(self.ctx, instance_idx)

    def create_run_record(self, instance_idx: int):
        # Opening a local page is repeatable and has no daily completion state.
        return None

    def create_config(self, instance_idx: int, group_id: str):
        # No host YAML or scanner config. The factory permits an empty config.
        return None
