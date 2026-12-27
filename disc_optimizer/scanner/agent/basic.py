"""只从代理人基础面板读当前角色。影画未知时由选盘保留已确认值。"""
from __future__ import annotations

import re
import unicodedata
from typing import TYPE_CHECKING

import cv2
import numpy as np
from one_dragon.utils import cv2_utils
from one_dragon.utils.log_utils import log

from ..plugin_workspace import is_stop_requested, sleep_interruptible

if TYPE_CHECKING:
    from cv2.typing import MatLike
    from zzz_od.context.zzz_context import ZContext

    from .agent_scan_app import AgentScanApp

LIST_SCREEN = '选盘内置扫描-代理人列表'
SCREEN = '选盘内置扫描-代理人基础'


def crop(ctx: ZContext, screen: MatLike, area: str) -> MatLike:
    return cv2_utils.crop_image_only(screen, ctx.screen_loader.get_area(SCREEN, area).rect)


def selected(ctx: ZContext, screen: MatLike) -> bool:
    """技能、装备页也有「基础」文字，只有选中页签大面积呈亮黄色。输入为 RGB。"""
    tab = crop(ctx, screen, '基础页签')
    yellow = cv2.inRange(tab, (135, 135, 0), (255, 255, 95))
    return cv2.countNonZero(yellow) > yellow.size * 0.25


def compact(text: str) -> str:
    return re.sub(r'[\s·・「」『』.。&]', '', unicodedata.normalize('NFKC', text))


def mindscape(text: str) -> int | None:
    # 只接受独立影画框中的完整分数，缺字、形似字母均不能证明零影。
    match = re.fullmatch(r'([0-6])/6', ''.join(unicodedata.normalize('NFKC', text).split()))
    return int(match[1]) if match else None


def aliases(app: AgentScanApp) -> dict[str, str]:
    service = app.parser.translation_service
    names = {compact(row['CHS']): row['code']
             for row in service.translation_dict.get('character', {}).values()
             if row.get('CHS') and row.get('code') and not row['CHS'].startswith('(Test')}
    names.update({compact(k): v for k, v in service.name_to_code_override.items()})
    # 详情页使用全名，翻译表常用简称。单字和同名异构不能按子串猜。
    for full, short in {
        '蕾米埃尔丹': '蕾米埃尔', '星见雅': '雅', '月城柳': '柳', '猫宫又奈': '猫又', '本比格': '本', '简杜': '简',
        '亚历山德丽娜莎芭丝缇安': '丽娜',
        '奥菲丝': '奥菲丝鬼火', '0号安比': '零号安比',
        '安比德玛拉': '安比', '比利奇德': '比利', '凱撒金': '凯撒',
    }.items():
        if short in names:
            names[full] = names[short]
    return names


def resolve(name: str, names: dict[str, str]) -> str | None:
    if name in names:
        return names[name]
    # 允许外文姓名的姓氏，禁止模糊匹配把识别不清的影画交给另一人。
    matches = {key for short, key in names.items()
               if len(short) >= 2 and short in name and short not in ('安比', '比利')}
    return next(iter(matches)) if len(matches) == 1 else None


def portrait_edges(ctx: ZContext, frame: MatLike) -> tuple[bool, bool]:
    """两箭头之间有七格。只在唯一选框右侧全是灰暗头像时认定已到未拥有区。"""
    left = ctx.screen_loader.get_area(SCREEN, '上一位').rect
    right = ctx.screen_loader.get_area(SCREEN, '下一位').rect
    strip = frame[left.y1 - 5:left.y2 + 5, left.x2:right.x1]
    cells = np.array_split(strip, 7, axis=1)
    selected_slots = []
    for i, cell in enumerate(cells):
        # 只取上下边框，避免把头发或眼睛当成选框。
        border = np.concatenate((cell[:7, 18:-18], cell[-7:, 18:-18]))
        if cv2.countNonZero(cv2.inRange(border, (135, 135, 0), (255, 255, 95))) > border.shape[1] * 4:
            selected_slots.append(i)
    if len(selected_slots) != 1:
        return False, False
    index = selected_slots[0]
    following = cells[index + 1:]
    for cell in following:
        face = cell[9:-9, 25:-25]
        if face.max() > 140 or np.ptp(face, axis=2).max() > 8 or face.std() < 8:
            return index == 0, False
    return index == 0, bool(following)


def read_cinema(ctx: ZContext, image: MatLike) -> int | None:
    def recognize(view: MatLike) -> int | None:
        return mindscape(ctx.ocr.run_ocr_single_line(view, threshold=0.94))

    value = recognize(image)
    if value is not None:
        return value
    # 彩色徽章会压低数字置信度。去色或避开边缘，仍须完整读到 n/6。
    gray = cv2.cvtColor(cv2.cvtColor(image, cv2.COLOR_RGB2GRAY), cv2.COLOR_GRAY2RGB)
    for view in (gray, gray[3:-3, 4:-4], image[1:-1, 4:-4]):
        value = recognize(view)
        if value is not None:
            return value
    return None


def read_panel(ctx: ZContext, frame: MatLike) -> tuple[str, int, int | None] | None:
    """角色、等级、影画来自同一帧，切人过渡时绝不沿用上一帧读数。"""
    if frame is None or not selected(ctx, frame):
        return None
    ocr = ctx.ocr
    level = re.fullmatch(r'等级(0?[1-9]|[1-5]\d|60)', compact(
        ocr.run_ocr_single_line(crop(ctx, frame, '等级'), threshold=0.85)))
    if not level:
        return None
    # 全名可能被分成姓、名两块，按横坐标拼接。
    title = crop(ctx, frame, '角色名')
    parts = ocr.run_ocr(title, threshold=0.85)
    name = compact(''.join(sorted(parts, key=lambda t: parts[t].max.x)))
    if not name:
        # 检测框可能裁掉姓名的一部分。整行直读使用原图，保留同一置信度门槛。
        name = compact(ocr.run_ocr_single_line(title, threshold=0.85))
    cinema = read_cinema(ctx, crop(ctx, frame, '影画数')) if name else None
    return name, int(level[1]), cinema


def scan_basic(app: AgentScanApp, frame: MatLike) -> bool:
    """从当前人向右走到起点。不能循环的列表到末尾后换向，已读角色不重复入库。"""
    ctx = app.ctx
    names = aliases(app)
    seen: set[str] = set()
    first = previous = ''
    direction = '下一位'
    started_left = False
    missed = 0

    def stop(reason: str) -> bool:
        app.basic_issue = f'{previous} 之后{reason}' if previous else reason
        return False

    for step in range(2 * len(names) + 2):
        if is_stop_requested(ctx):
            return False
        row = read_panel(ctx, frame)
        if row is None or not row[0] or row[0] == previous:
            # 慢帧只等画面更新，不连点跳过角色。
            if not sleep_interruptible(ctx, 0.30):
                return False
            frame = app.screenshot()
            row = read_panel(ctx, frame)
        if row is None:
            if frame is None or not selected(ctx, frame):
                return stop('未确认基础页，已停止切人')
            return stop('未读到代理人等级，已保留已扫角色')

        name, level, cinema = row
        at_left, at_locked = portrait_edges(ctx, frame)
        if step == 0:
            first, started_left = name, at_left
        if not name:
            # 页签与等级都有效，只缺姓名时跳过这一格，避免中断剩余扫描。
            if step and not previous:
                return stop('连续两格未读到姓名，已停止切人')
            missed += 1
            log.warning(f'[角色扫描] 第 {step + 1} 格姓名未读到，跳过该格')
        elif name == previous:
            if direction == '上一位':
                break
            direction = '上一位'
        elif direction == '下一位' and name == first and step:
            break
        elif name not in seen:
            seen.add(name)
            key = resolve(name, names)
            if key is None:
                missed += 1
                log.warning(f'[角色扫描] 基础页未匹配 {name}，跳过影画')
            else:
                app._append_agent(key, level, cinema)
                label = f'{cinema} 影' if cinema is not None else '影画未识别'
                log.info(f'[角色扫描] {name} Lv{level}，{label}')
        previous = name
        if direction == '下一位' and at_locked:
            if started_left:
                break
            direction = '上一位'
        if direction == '上一位' and at_left:
            break
        if is_stop_requested(ctx) or not app.round_by_click_area(SCREEN, direction).is_success:
            return stop(f'点击{direction}失败')
        if not sleep_interruptible(ctx, app.click_wait):
            return False
        frame = app.screenshot()
    else:
        return stop('未找到列表终点，已停止切人')
    rows = app.ocr_worker.scanned_agents
    count = len(rows)
    known = sum(row['mindscapeKnown'] for row in rows)
    log.info(f'[角色扫描] 基础页识别 {count} 人，其中影画已读 {known} 人')
    if not count:
        return stop('没有匹配到代理人')
    app.basic_incomplete = bool(missed) or known < count or count < 2
    if missed:
        log.warning(f'[角色扫描] {missed} 个名字待核对，按部分扫描合并，不重复扫全表')
    return True
