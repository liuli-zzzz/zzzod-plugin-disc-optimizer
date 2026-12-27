"""在代理人基础页逐人读取角色、等级和影画。"""

from __future__ import annotations

from typing import TYPE_CHECKING

from one_dragon.base.operation.operation_node import operation_node
from one_dragon.base.operation.operation_round_result import OperationRoundResult
from one_dragon.utils.log_utils import log
from zzz_od.operation.zzz_operation import ZOperation

from ..parser.agent_parser import AgentParser
from ..plugin_workspace import is_stop_requested
from . import basic

if TYPE_CHECKING:
    from zzz_od.context.zzz_context import ZContext
    from ..ocr_worker import OcrWorker


class AgentScanApp(ZOperation):

    def __init__(self, ctx: ZContext, ocr_worker: OcrWorker):
        super().__init__(ctx=ctx, op_name='角色与影画扫描')
        self.ocr_worker = ocr_worker
        self.parser = AgentParser()
        self.basic_incomplete = False
        self.click_wait = 0.45
        self._counter = 0

    @operation_node(name='扫描代理人', is_start_node=True)
    def scan_agents(self) -> OperationRoundResult:
        self.basic_incomplete = False
        self.basic_issue = ''
        try:
            if basic.scan_basic(self, self.last_screenshot):
                return self.round_success('已扫描角色和影画')
        except Exception:
            log.warning('[角色扫描] 基础页读取异常，保留已读角色', exc_info=True)
        if is_stop_requested(self.ctx):
            return self.round_fail('人工结束')
        self.basic_incomplete = True
        return self.round_fail(self.basic_issue or '读取基础页时发生异常，已保留已扫角色。')

    def _append_agent(self, key: str, level: int, cinema: int | None = None) -> None:
        """按 ZOD 角色结构落数据；未读取的核心技标记为未知。"""
        if self.ocr_worker is not None and any(a['key'] == key for a in self.ocr_worker.scanned_agents):
            return  # 反向补扫时不重复入库
        self._counter += 1
        level = max(1, min(level, 80))
        promotion = max(0, level // 10 - 1)
        agent_data = {
            'key': key,
            'level': level,
            'core': 0,
            'coreKnown': False,
            'mindscape': cinema if cinema is not None else 0,
            'mindscapeKnown': cinema is not None,
            'dodge': 1,
            'basic': 1,
            'chain': 1,
            'special': 1,
            'assist': 1,
            'promotion': promotion,
            'potential': 0,
            'equippedDiscs': {},
            'equippedWengine': '',
            'id': f'zzz_agent_{self._counter}',
        }
        if self.ocr_worker is not None:
            self.ocr_worker.scanned_agents.append(agent_data)
        else:
            log.debug(f'[角色扫描] 无 ocr_worker，角色数据仅记录日志: {agent_data}')
