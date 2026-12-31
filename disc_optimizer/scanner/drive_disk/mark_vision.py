"""Local, per-layout calibration. No full frame, UID or item panel is saved."""

from __future__ import annotations

import cv2
import numpy as np

# The only eligible controls are inside the lower left part of the detail card.
# These bounds delimit the search. Click points come from measured state changes.
X, Y, W, H = 1390, 710, 225, 213
STATES = ('clear', 'lock', 'trash')


def crop_buttons(rgb):
    if rgb is None or rgb.shape != (1080, 1920, 3):
        raise ValueError('需要 16:9 的 1920×1080 标准截图')
    return cv2.cvtColor(rgb[Y : Y + H, X : X + W], cv2.COLOR_RGB2GRAY)


def read_sample(path):
    # Validate dimensions before allocating pixel buffers. Qt handles unicode
    # paths. The file is read only, never copied into the plug-in directory.
    from PySide6.QtGui import QImage, QImageReader

    reader = QImageReader(str(path))
    size = reader.size()
    if not (720 <= size.height() <= 4320 and abs(size.width() / size.height() - 16 / 9) < 0.005):
        raise ValueError('请用完整的 16:9 游戏画面，可遮挡 UID，分辨率至少 1280×720')
    img = reader.read().convertToFormat(QImage.Format.Format_RGB888)
    if img.isNull() or img.size() != size:
        raise ValueError('无法读取原图，请改用 PNG 游戏截图')
    raw = np.frombuffer(img.constBits(), np.uint8).reshape(img.height(), img.bytesPerLine())
    pixels = raw[:, : img.width() * 3].reshape(img.height(), img.width(), 3)
    return cv2.resize(pixels, (1920, 1080), interpolation=cv2.INTER_LINEAR)


class Calibration:
    def __init__(self):
        self.samples = {}
        self.marks = {}

    def add(self, key, frame):
        from .disc_pages import detail_mark, similar

        if key not in STATES:
            raise ValueError('无法识别取样状态')
        strip = crop_buttons(frame)
        # Exclude the controls and all of the inventory grid. This fingerprint
        # only lives for the three captures and is never saved with the buttons.
        mark = detail_mark(frame[267:Y, 1408:1838])
        if cv2.countNonZero(mark) < 180 or any(
            not similar(mark, other) for name, other in self.marks.items() if name != key
        ):
            raise ValueError('盘面为空或与其他样本不符，请在同一张盘上取样，或重置本次取样')
        self.samples[key] = strip
        self.marks[key] = mark
        return Buttons(self.samples.copy()) if len(self.samples) == 3 else None


def _center(base, changed, left, right):
    mask = cv2.threshold(cv2.absdiff(base, changed), 55, 255, cv2.THRESH_BINARY)[1]
    mask[:, :left] = 0
    mask[:, right:] = 0
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
    _, _, stats, _ = cv2.connectedComponentsWithStats(mask)
    possible = [
        (int(x + w // 2), int(y + h // 2))
        for x, y, w, h, area in stats[1:]
        if 14 <= w <= 75 and 14 <= h <= 75 and area >= 125 and 0.55 <= w / h <= 1.8
    ]
    if len(possible) != 1:
        raise ValueError('没有唯一的按钮变化，请核对状态，移开鼠标，关闭浮层')
    return possible[0]


class Buttons:
    """Learn the idle and active appearance of BOTH toggles on this machine."""

    def __init__(self, samples):
        if set(samples) != set(STATES) or any(
            v.shape != (H, W) or v.dtype != np.uint8 for v in samples.values()
        ):
            raise ValueError('需要普通、锁定、弃置三份按钮样本')
        self.samples = samples
        base = samples['clear']
        tx, ty = _center(base, samples['trash'], 10, 100)
        lx, ly = _center(base, samples['lock'], 100, 202)
        if not (
            30 <= tx <= 82
            and 107 <= lx <= 178
            and 48 <= lx - tx <= 110
            and abs(ly - ty) <= 9
            and 28 <= ty < H - 28
            and 28 <= ly < H - 28
        ):
            raise ValueError('标记按钮布局与驱动仓库不一致')
        self.points = {'lock': (X + lx, Y + ly), 'trash': (X + tx, Y + ty)}
        self.parts = {}
        for name, (x, y) in self.points.items():
            cut = np.s_[y - Y - 25 : y - Y + 25, x - X - 25 : x - X + 25]
            off, on = base[cut], samples[name][cut]
            contrast = cv2.absdiff(off, on) > 50
            if contrast.sum() < 110 or min(off.std(), on.std()) < 12:
                raise ValueError('按钮特征不足，请重新取样')
            self.parts[name] = (cut, off, on, contrast)
        if any(self.read(v) != k for k, v in samples.items()):
            raise ValueError('三态相互冲突，请用同一张盘重新取样')

    def read(self, strip):
        if strip.shape != (H, W) or strip.dtype != np.uint8:
            return 'unknown'
        enabled = []
        for name, (cut, off, on, mask) in self.parts.items():
            patch = strip[cut]
            errors = [cv2.absdiff(patch, ref) for ref in (off, on)]
            scores = [float(err[mask].mean()) for err in errors]
            index = int(scores[1] < scores[0])
            if min(scores) > 24 or abs(scores[1] - scores[0]) < 35 or errors[index].mean() > 17:
                return 'unknown'
            if index:
                enabled.append(name)
        return 'unknown' if len(enabled) > 1 else enabled[0] if enabled else 'clear'

    def save(self, folder):
        folder.mkdir(parents=True, exist_ok=True)
        path = folder / 'buttons.npz'
        with (folder / 'buttons.tmp').open('wb') as f:
            np.savez_compressed(f, **self.samples)
        (folder / 'buttons.tmp').replace(path)

    @classmethod
    def load(cls, folder):
        path = folder / 'buttons.npz'
        if not path.is_file() or path.stat().st_size > 200000:
            return None
        with np.load(path, allow_pickle=False) as data:
            return cls({name: data[name] for name in STATES})


def check_layout(controller):
    if controller.background_mode or not controller.game_win.is_win_active:
        raise ValueError('请使用前台键鼠模式，保持游戏窗口在前台')
    rect = controller.game_win.win_rect
    if rect is None or rect.height < 720 or abs(rect.width / rect.height - 16 / 9) > 0.005:
        raise ValueError('请使用 16:9 游戏窗口，至少 1280×720')
    return controller.game_win.get_hwnd()


def selection(frame, point):
    # A selected grid has a near-continuous yellow upper frame and two side edges.
    x, y = int(point.x), int(point.y)
    if not (115 <= x <= 1310 and 210 <= y <= 894) or min(abs(y - row) for row in (320, 494, 668, 842)) > 24:
        return False
    patch = frame[y - 140 : y + 32, x - 74 : x + 75]
    mask = cv2.inRange(patch, (115, 135, 0), (255, 255, 97)) > 0
    # The inventory detector centres the orange rarity bar near the bottom.
    top = np.flatnonzero(mask[:116, 31:118].sum(axis=1) >= 64)
    if not len(top):
        return False
    edge = mask[int(top[0]) + 5 : int(top[0]) + 97].sum(axis=0)
    return bool(edge[:30].max() >= 47 and edge[-30:].max() >= 47)
