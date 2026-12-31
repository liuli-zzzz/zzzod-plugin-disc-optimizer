"""For a write, never use the scanner's fallback set, slot, level or stat."""

from __future__ import annotations

import re
import unicodedata
from decimal import Decimal

from ...mark_plan import identity, set_names

UNITS = {
    'hp': 112,
    'atk': 19,
    'def': 15,
    'hp_': 3,
    'atk_': 3,
    'def_': 4.8,
    'crit_': 2.4,
    'crit_dmg_': 4.8,
    'anomProf': 9,
    'pen': 9,
}


# S-rank main values at +15. Validate the numerical value and unit too.
# The UI rounds whole numbers and displays percentages to one decimal place.
MAX_VALUES = {
    'hp': 2200,
    'atk': 316,
    'def': 184,
    'hp_': 30,
    'atk_': 30,
    'def_': 48,
    'crit_': 24,
    'crit_dmg_': 48,
    'anomProf': 92,
    'pen_': 24,
    'impact_': 18,
    'anomMas_': 30,
    'energyRegen_': 60,
}


def compact(value):
    # Both forms of 荆 occur in OCR results for the same 荆棘玫瑰 title.
    return ''.join(unicodedata.normalize('NFKC', value).split()).translate(str.maketrans('【】荊', '[]荆'))


def read_lines(ocr, panel):
    return [
        dict(
            text=compact(text),
            confidence=match.confidence,
            position=(match.x, match.y, match.x + match.w, match.y + match.h),
        )
        for text, boxes in ocr.run_ocr(panel).items()
        for match in boxes
    ]


def footer_state(ocr, frame):
    """Read only the two keyboard actions. The UID strip starts below the crop."""
    items = read_lines(ocr, frame[996:1059, 1410:1895].copy())
    words = sorted((it for it in items if it['confidence'] >= 0.83), key=lambda it: it['position'][0])
    text = ''.join(i['text'] for i in words)
    if '返回' in text or 'X弃置' in text or 'Y解除锁定' in text:
        return 'controller'
    # Each keyboard action describes what a press WOULD do. In particular,
    # 解除锁定 is positive evidence for a locked disc, never a request to unlock.
    match = re.fullmatch(r'R?(弃置|取消弃置|撤销弃置|解除弃置)T?(锁定|解除锁定)', text)
    if not match or words[0]['position'][0] < 112 or words[-1]['position'][2] < 393:
        return 'unknown'
    if match[1] != '弃置':
        return 'trash' if match[2] == '锁定' else 'unknown'
    return 'lock' if match[2] == '解除锁定' else 'clear'


def rows(items):
    groups = []
    for item in sorted(items, key=lambda it: it['position'][1]):
        y = item['position'][1]
        if not groups or y - groups[-1][0]['position'][1] > 18:
            groups.append([])
        groups[-1].append(item)
    for row in groups:
        yield ''.join(i['text'] for i in sorted(row, key=lambda it: it['position'][0]))


def parse_panel(parser, items, sets):
    # Positive evidence only. Unknown text cannot stand in for zero or an empty slot.
    # Do not silently drop a fourth substat. Ignore faint decoration only in
    # the header (e.g. the S emblem), never in the property rows.
    headings = [i['position'][1] for i in items if '主属性' in i['text']]
    if len(headings) != 1 or any(
        i['confidence'] < 0.83 and i['position'][1] >= headings[0] - 18 for i in items
    ):
        return None
    lines = list(rows([i for i in items if i['confidence'] >= 0.83]))
    text = ''.join(lines)
    name = re.search(r'([^\[\]]+)\[([1-6])\]', text)
    level = re.search(r'(?:等级|Lv\.?)(\d{1,2})/15(?!\d)', text, re.I)
    if (
        not name
        or not level
        or text.count('主属性') != 1
        or text.count('副属性') != 1
        or text.index('主属性') > text.index('副属性')
        or level.end() > text.index('主属性')
        or name.end() > level.start()
    ):
        return None
    matched = [key for key, cn in sets.items() if name[1].endswith(compact(cn))]
    if len(matched) != 1:
        return None
    slot = int(name[2])
    main_line = text.split('主属性', 1)[1].split('副属性', 1)[0]
    mains = [k for k in parser.MAIN_STAT_MAP if main_line.startswith(compact(k))]
    if not mains:
        return None
    label = max(mains, key=len)
    main = parser.MAIN_STAT_MAP[label]
    if slot <= 3:
        main = main.rstrip('_')
    if main == 'impact':
        main = 'impact_'
    digits = main_line[len(compact(label)) :].replace(',', '')
    if main.endswith('_dmg_') and main != 'crit_dmg_':
        digits = re.sub(r'^(?:属性)?伤害(?:加成)?', '', digits)
    main_value = re.fullmatch(r'(\d{1,4}(?:\.\d{1,2})?)(%?)', digits)
    if not main_value or main.endswith('_') != bool(main_value[2]):
        return None
    expected = Decimal(MAX_VALUES.get(main, 30)) * (5 + int(level[1])) / 20
    tolerance = Decimal('0.1') if main_value[2] else Decimal('0.99')
    if abs(Decimal(main_value[1]) - expected) > tolerance:
        return None
    stats = []
    active = False
    for line in lines:
        if '副属性' in line:
            active = True
            line = line.split('副属性', 1)[1]
        if not active or not line:
            continue
        if line.startswith('套装'):
            break
        names = [k for k in parser.SUB_STAT_MAP if line.startswith(compact(k))]
        if not names:
            return None
        label = max(names, key=len)
        key = parser.SUB_STAT_MAP[label]
        value = line[len(compact(label)) :].replace(',', '')
        match = re.fullmatch(r'(?:\+([1-5]))?(\d{1,4}(?:\.\d{1,2})?)(%?)', value)
        if not match:
            return None
        count = 1 + int(match[1] or 0)
        if key in ('hp', 'atk', 'def') and match[3]:
            key += '_'
        if key not in UNITS or key.endswith('_') != bool(match[3]):
            return None
        if Decimal(match[2]) != Decimal(str(UNITS[key])) * count:
            return None
        stats.append([key, count])
    try:
        return identity([matched[0], slot, int(level[1]), main, stats])
    except ValueError:
        return None


class Reader:
    def __init__(self, ctx, parser):
        self.ctx = ctx
        self.parser = parser
        self.names = set_names()
        self.parser.icon_matcher.save_debug_images = False

    def identify(self, panel):
        return parse_panel(self.parser, read_lines(self.ctx.ocr, panel), self.names)

    def free(self, panel):
        return self.parser.icon_matcher.read_owner(panel).state == 'empty'
