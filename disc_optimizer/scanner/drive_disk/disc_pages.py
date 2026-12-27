"""驱动盘翻页核验。仅在相邻两页之间按整行位置确认重叠。"""
from __future__ import annotations

from dataclasses import dataclass
from enum import Enum, auto
from typing import TYPE_CHECKING

import cv2
import numpy as np

if TYPE_CHECKING:
    from cv2.typing import MatLike

# 将亮色文字与动态深色背景分开。单格分数仅用于等刷新和整行投票。
SIMILARITY_LIMIT = 0.035
ROW_AGREEMENT = 0.80
PAGE_AGREEMENT = 2 / 3
BOTTOM_CONFIRMATIONS = 2
STALL_LIMIT = 3


def detail_mark(panel: MatLike) -> MatLike:
    """从 RGB 属性面板生成单通道文字特征。忽略动态背景的轻微变化。"""
    gray = cv2.cvtColor(panel, cv2.COLOR_RGB2GRAY)
    thumb = cv2.resize(gray, (144, 167), interpolation=cv2.INTER_AREA)
    return np.clip(thumb.astype(np.int16) - 70, 0, 45).astype(np.uint8)


def similar(a: MatLike, b: MatLike) -> bool:
    """比较两张单通道文字特征图。空白面板不能证明翻页重叠。"""
    mass = cv2.sumElems(a)[0] + cv2.sumElems(b)[0]
    return mass > 0 and cv2.sumElems(cv2.absdiff(a, b))[0] <= mass * SIMILARITY_LIMIT


def same_row(left: list[MatLike], right: list[MatLike], agreement: float = ROW_AGREEMENT) -> bool:
    """按列比较单通道特征。孤立的相同面板不能作为重叠证据。"""
    if not left or len(left) != len(right):
        return False
    hits = sum(similar(a, b) for a, b in zip(left, right, strict=True))
    return hits >= agreement * len(left)


class Action(Enum):
    ADVANCE = auto()
    RETRY = auto()
    LAST_ROW = auto()
    INCOMPLETE = auto()


@dataclass
class Landing:
    action: Action
    panels: list[MatLike]
    overlap: int = 0
    reason: str = ''


class DiscPages:
    """首屏按格入库。拖拽后只暂存第 2、3 行，核对后提交新行。"""

    def __init__(self) -> None:
        self.previous: list[list[MatLike]] = [[], []]
        self.current: list[list[MatLike]] = [[], []]
        self.panels: list[list[MatLike]] = [[], []]
        self.stalls: int = 0
        self.last_mark: MatLike | None = None

    def add(self, row: int, panel: MatLike, mark: MatLike, after_drag: bool) -> bool:
        """输入 RGB 面板及单通道特征。返回 True 表示该格可立即交给 OCR。"""
        self.last_mark = mark
        if row not in (1, 2):
            return True
        if not after_drag:
            self.previous[row - 1].append(mark)
            return True
        self.current[row - 1].append(mark)
        self.panels[row - 1].append(panel)
        return False

    def resolve(self, accepted: int, total: int | None, tail: int) -> Landing:
        """已拖拽后核对两个完整行。本方法检查缺口，调用方按仓库总数限制提交。"""
        now, panels = self.current, self.panels
        self.current, self.panels = [[], []], [[], []]
        if not all(now) or not all(self.previous):
            return Landing(Action.INCOMPLETE, [], reason='翻页后未识别到两行完整详情')
        # 静止必须两行同时命中，可容忍少量文字闪动。一行重叠则沿用更严格的票数。
        if all(same_row(a, b, PAGE_AGREEMENT) for a, b in zip(self.previous, now, strict=True)):
            self.stalls += 1
            short = total is not None and accepted + tail < total
            if self.stalls < (STALL_LIMIT if short else BOTTOM_CONFIRMATIONS):
                return Landing(Action.RETRY, [], overlap=2)
            if short:
                reason = f'连续 {self.stalls} 次翻页无进展，剩余可见格不足以覆盖仓库'
                # 仅差一行以内或已见不满行时，仍读取可见末行。大缺口不冒险点未到底的第四行。
                if tail and (tail < len(now[1]) or total - accepted - tail <= len(now[1])):
                    return Landing(Action.LAST_ROW, [], overlap=2, reason=reason)
                return Landing(Action.INCOMPLETE, [], overlap=2, reason=reason)
            return Landing(Action.LAST_ROW, [], overlap=2)

        # 正常拖动两行。末页吸附或短拖仅移动一行时，新第 2 行就是旧第 3 行。
        overlap = int(same_row(self.previous[1], now[0]))
        self.previous = now
        self.stalls = 0
        return Landing(Action.ADVANCE, [p for row in panels[overlap:] for p in row], overlap)


def disc_audit(
    exported: int,
    total: int | None,
    accepted: int,
    only_max: bool,
    reason: str = '',
    aborted: bool = False,
) -> tuple[dict, str]:
    """数量一致仅说明计数相符。中断、筛选、数量未知和异常均不能代表全仓。"""
    audit = {'exported': exported, 'scanned_slots': accepted, 'partial': True}
    notes = []
    if aborted:
        notes.append('扫描中断')
    if reason:
        notes.append(reason)
    if only_max:
        audit['only_max_level'] = True
        notes.append(f'仅满级筛选，导出 {exported} 张')
    elif total is None:
        notes.append(f'导出 {exported} 张，未读到可信仓库总数')
    else:
        delta = exported - total
        audit.update(game_total=total, delta=delta)
        ratio = f'（{exported / total:.1%}）' if total and delta <= 0 else ''
        count = f'驱动盘 {exported}/{total}{ratio}'
        if delta < 0:
            count += f'，少 {-delta} 张'
        elif delta > 0:
            count += f'，多 {delta} 张，请检查重复识别'
        if accepted != exported:
            notes.append(f'确认 {accepted} 格，识别 {exported} 张')
        audit['partial'] = bool(notes) or delta != 0
        notes.insert(0, count)
    if reason:
        audit['stop_reason'] = reason
    label = '部分结果' if audit['partial'] else '数量相符'
    return audit, label + ' · ' + '，'.join(notes)
