"""仓库小头像的离线识别。默认、换装按角色合并，证据不足时不分配。"""
import re
from dataclasses import dataclass
from pathlib import Path

import cv2
import numpy as np
from cv2.typing import MatLike

from one_dragon.utils import cv2_utils, os_utils
from one_dragon.utils.log_utils import log

# 仓库头像为 31 × 31。只比较内圆像素，避开 UI 描边与头像边缘。
_Y, _X = np.ogrid[-15:16, -15:16]
_MASK = _X * _X + _Y * _Y < 13 * 13
_MIN_SCORE = 0.72
_MIN_MARGIN = 0.10
_NAME_ALIAS = {'浮波柚叶': '柚叶', '星辉比利': '星徽·比利', '奥菲丝': '奥菲丝&「鬼火」'}


def _normalized(name: str) -> str:
    return re.sub(r'[「」·\s]', '', _NAME_ALIAS.get(name, name))


def _pixels(image: MatLike) -> np.ndarray:
    resized = cv2.resize(image[:, :, :3], (31, 31), interpolation=cv2.INTER_AREA)
    return resized[_MASK].astype(np.float32)


def _feature(pixels: np.ndarray) -> np.ndarray:
    # 一半比较明暗结构，一半保留 RGB 相对色彩。两部分分别归一化。
    structure = pixels - pixels.mean(axis=0)
    color = pixels - pixels.mean()
    return np.concatenate((
        structure.ravel() / max(float(np.linalg.norm(structure)), 1.0),
        color.ravel() / max(float(np.linalg.norm(color)), 1.0),
    )) * np.float32(2 ** -0.5)


@dataclass(frozen=True)
class OwnerRead:
    state: str
    key: str = ''
    ranking: tuple[tuple[str, float], ...] = ()

    def fields(self) -> dict:
        data: dict = {'location': self.key}
        if self.state == 'empty':
            return data
        if self.state != 'matched':
            data['ownerUncertain'] = True
        trace: dict = {'state': self.state}
        if self.ranking:
            trace['template'] = self.ranking[0][0]
            trace['score'] = round(self.ranking[0][1], 4)
        if len(self.ranking) > 1:
            trace['margin'] = round(self.ranking[0][1] - self.ranking[1][1], 4)
        data['ownerRecognition'] = trace
        return data


class PortraitIndex:
    def __init__(self, icons: dict, dictionary: dict, use_host: bool = True) -> None:
        entries: list[tuple[str, str, np.ndarray]] = []
        names: dict[str, set[str]] = {}
        for record in dictionary.get('character', {}).values():
            code = record.get('code')
            name = record.get('CHS')
            if not code or not name or name.startswith('(Test'):
                continue
            names.setdefault(_normalized(name), set()).add(code)
            filename = record.get('icon', '').replace('IconRole', 'IconRoleCircle') + '.webp'
            image = icons.get(filename)
            if image is not None and image.ndim == 3:
                entries.append((code, filename, _feature(_pixels(image))))
        if use_host:
            try:
                # 复用一条龙已安装的快速支援头像，包含攻略页字典未提供的时装。
                from zzz_od.game_data.agent import AgentEnum
                directory = Path(os_utils.get_work_dir()) / 'assets/template/battle'
                for entry in AgentEnum:
                    agent = entry.value
                    codes = names.get(_normalized(getattr(agent, 'agent_name', '')), set())
                    if len(codes) != 1:
                        continue
                    for variant in getattr(agent, 'template_id_list', ()):
                        if not re.fullmatch(r'[a-z0-9_]+', variant):
                            continue
                        source = directory / f'avatar_quick_{variant}' / 'raw.png'
                        if not source.is_file():
                            continue
                        try:
                            image = cv2_utils.read_image(str(source))
                            if image is not None and image.ndim == 3:
                                entries.append((next(iter(codes)), variant, _feature(_pixels(image))))
                        except (OSError, ValueError, cv2.error):
                            log.warning(f'跳过无法读取的换装头像 {variant}')
            except (ImportError, AttributeError, OSError, TypeError) as exc:
                log.warning(f'宿主头像不可用，只比较内置头像：{exc}')
        self.labels: list[tuple[str, str]] = [(c, n) for c, n, _ in entries]
        self.matrix: np.ndarray | None = np.stack([v for _, _, v in entries]) if entries else None

    def classify(self, icon: MatLike | None) -> OwnerRead:
        if icon is None or icon.ndim != 3 or icon.shape[:2] != (31, 31) or icon.shape[2] < 3:
            return OwnerRead('invalid')
        pixels = _pixels(icon)
        # 黑色空背景和低饱和度的真实头像要区分。平坦亮块也不能当闲盘。
        if float(pixels.std()) < 4:
            return OwnerRead('empty' if float(pixels.mean()) < 48 else 'uncertain')
        if self.matrix is None:
            return OwnerRead('unavailable')
        scores = np.einsum('ij,j->i', self.matrix, _feature(pixels))
        best: dict[str, tuple[str, float]] = {}
        for idx in np.argsort(-scores, kind='stable'):
            code, form = self.labels[idx]
            best.setdefault(code, (form, float(scores[idx])))
            if len(best) == 5:
                break
        ranking = tuple(best.values())
        if (len(ranking) < 2 or not np.isfinite(ranking[0][1]) or ranking[0][1] < _MIN_SCORE
                or ranking[0][1] - ranking[1][1] < _MIN_MARGIN):
            return OwnerRead('uncertain', ranking=ranking)
        return OwnerRead('matched', next(iter(best)), ranking)


def review_owners(payload: dict) -> dict[str, int]:
    """保留冲突双方的证据，不让旧 ZOD 读取端静默选中其中一把或一张。"""
    counts: dict[str, int] = {}
    for category in ('discs', 'wengines'):
        rows = payload.get(category) or []
        groups: dict[tuple[str, str], list[dict]] = {}
        for row in rows:
            owner = row.get('location')
            if owner:
                groups.setdefault((owner, str(row.get('slotKey', 'engine'))), []).append(row)
        for (owner, _), claims in groups.items():
            if len(claims) < 2:
                continue
            for row in claims:
                row['location'] = ''
                row['ownerUncertain'] = True
                row['ownerRecognition'] = {**row.get('ownerRecognition', {}), 'state': 'conflict', 'candidate': owner}
        counts[category] = sum(bool(item.get('ownerUncertain')) for item in rows)
    payload['ownerReview'] = counts
    if any(counts.values()):
        log.warning(f"归属待核对：{counts['discs']} 张驱动盘，{counts['wengines']} 把音擎。暂未指定穿戴。")
    return counts
