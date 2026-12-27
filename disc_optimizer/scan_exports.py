"""只读一条龙仓库扫描器的导出。列表不打开文件，网页无法指定路径。"""

from __future__ import annotations

import json
import os
import re
import stat
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

DIRECTORIES = ('plugin_data/disc_optimizer/exports', 'plugin_data/inventory_scan/exports', '.debug/inventory_exports')
EXPORT_NAME = re.compile(r'inventory_(partial_)?([0-9]{10}|[0-9]{13})\.json')
MAX_BYTES = 32 * 1024 * 1024


def _identity(info: os.stat_result) -> tuple[int, ...]:
    return info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns


def _regular(path: Path) -> os.stat_result:
    info = path.lstat()
    if (not stat.S_ISREG(info.st_mode) or info.st_nlink != 1
            or getattr(info, 'st_file_attributes', 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT
            or path.resolve(strict=True) != path):
        raise ValueError('只能预览原目录内的普通文件。')
    return info


@dataclass(frozen=True)
class ScanExport:
    path: Path
    stamp: int
    partial: bool
    legacy: bool
    identity: tuple[int, ...]

    @property
    def label(self) -> str:
        kind = '部分' if self.partial else '普通'
        date = datetime.fromtimestamp(self.stamp / 1000).strftime('%Y-%m-%d %H:%M:%S')
        return f'{kind}  ·  {date}' + ('  ·  旧目录' if self.legacy else '')

    def read(self) -> bytes:
        """仅传递点击时选中的这一份快照，写入未完成或文件已换时要求重新选择。"""
        changed = '导出文件有变化，请等导出结束后刷新列表。'
        if _identity(_regular(self.path)) != self.identity:
            raise ValueError(changed)
        if self.identity[2] > MAX_BYTES:
            raise ValueError('文件超过 32 MiB，请打开本地选盘后手选文件。')
        with self.path.open('rb') as stream:
            if _identity(os.fstat(stream.fileno())) != self.identity:
                raise ValueError(changed)
            data = stream.read(MAX_BYTES + 1)
            if len(data) != self.identity[2] or _identity(os.fstat(stream.fileno())) != self.identity:
                raise ValueError(changed)
        try:
            parsed = json.loads(data.decode('utf-8-sig'))
        except (ValueError, RecursionError) as exc:
            raise ValueError('文件尚未写完或 JSON 损坏，请刷新后重试。') from exc
        if (not isinstance(parsed, dict) or parsed.get('format') != 'ZOD'
                or not any(isinstance(parsed.get(k), list) for k in ('characters', 'discs', 'wengines'))):
            raise ValueError('没有识别到扫描器的 ZOD 清单，请检查所选文件。')
        return data


def list_exports(work_dir: Path) -> list[ScanExport]:
    """新旧目录跨实例共用，文件名时间戳只用于排序，不用于推断账号或完整性。"""
    root = work_dir.resolve(strict=True)
    rows: list[ScanExport] = []
    for relative in DIRECTORIES:
        directory = root / relative
        try:
            if directory.resolve(strict=True) != directory or not directory.is_dir():
                continue
            files = list(directory.iterdir())
        except (OSError, RuntimeError):
            continue
        for path in files:
            match = EXPORT_NAME.fullmatch(path.name)
            if not match:
                continue
            try:
                identity = _identity(_regular(path))
            except (OSError, ValueError, RuntimeError):
                continue
            digits = match[2]
            stamp = int(digits) * (1000 if len(digits) == 10 else 1)
            rows.append(ScanExport(path, stamp, bool(match[1]), relative == DIRECTORIES[-1], identity))
    return sorted(rows, key=lambda row: (-row.stamp, row.legacy, row.partial, row.path.name))
