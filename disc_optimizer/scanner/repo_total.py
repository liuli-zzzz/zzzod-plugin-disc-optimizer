"""仓库页面标题数量 OCR。

页面顶部条形如「驱动仓库 [ 137 / 380 ]」，取分子（已拥有数量）。
主流程用它做导出后的数量审计，扫描前自检用它区分「仓库本来就空」与「画面认不出来」。
"""

import re

from one_dragon.utils.log_utils import log


def ocr_repo_total(operation, label: str | None = None) -> int | None:
    """OCR 当前仓库页标题里的已拥有数量，读不到返回 None。

    注意必须锚定含「仓库」字样的文本：页面顶部条还有右上角邦布等计数器会干扰。

    Args:
        operation: 具备 ctx 与 screenshot() 的 Operation 实例
        label: 日志前缀，缺省用 operation.op_name（驱动盘/音擎扫描共用本函数）
    """
    from .plugin_workspace import STORAGE_SCREEN_NAME

    prefix = label if label is not None else getattr(operation, 'op_name', '仓库')
    try:
        screen = operation.screenshot()
        title_area = operation.ctx.screen_loader.get_area(
            STORAGE_SCREEN_NAME, '顶部标题'
        )
        results = operation.ctx.ocr.crop_and_run_ocr(screen, title_area.rect)
        texts = list(results.keys())
        log.info(f'{prefix}仓库页顶部 OCR: {texts}')

        hits: set[int] = set()
        for text in texts:
            if '仓库' not in text or (label == '驱动盘' and '音擎' in text):
                continue
            matched = re.search(r'(\d+)\s*[/／]\s*(\d+)', text)
            if matched:
                count, capacity = map(int, matched.groups())
                if 0 <= count <= capacity and capacity > 0:
                    hits.add(count)
        if len(hits) == 1:
            return hits.pop()
        log.warning(f'{prefix}未读到可信仓库总数，将按翻页复核，不据此宣称全仓')
        return None
    except Exception as e:  # noqa: BLE001
        log.error(f'{prefix} OCR 仓库总数失败: {e}')
        return None
