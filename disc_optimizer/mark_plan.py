"""Account operations accept only typed disc identities. No coordinates, scripts or paths."""

from __future__ import annotations

import json
import re
from collections import Counter
from dataclasses import dataclass, field
from pathlib import Path

NAMES = {
    'hp': '生命值',
    'hp_': '生命值%',
    'atk': '攻击力',
    'atk_': '攻击力%',
    'def': '防御力',
    'def_': '防御力%',
    'crit_': '暴击率',
    'crit_dmg_': '暴击伤害',
    'anomProf': '异常精通',
    'pen': '穿透值',
    'pen_': '穿透率',
    'impact_': '冲击力',
    'anomMas_': '异常掌控',
    'energyRegen_': '能量自动回复',
    **{
        k + '_dmg_': v + '伤'
        for k, v in zip(
            ('ice', 'fire', 'electric', 'ether', 'physical', 'wind'), ('冰', '火', '电', '以太', '物理', '风')
        )
    },
}
SUBS = {'hp', 'hp_', 'atk', 'atk_', 'def', 'def_', 'crit_', 'crit_dmg_', 'anomProf', 'pen'}
BASIC = {'atk_', 'hp_', 'def_'}
MAINS = {
    1: {'hp'},
    2: {'atk'},
    3: {'def'},
    4: BASIC | {'crit_', 'crit_dmg_', 'anomProf'},
    5: BASIC | {'pen_'} | {k for k in NAMES if k.endswith('_dmg_') and k != 'crit_dmg_'},
    6: BASIC | {'impact_', 'anomMas_', 'energyRegen_'},
}
Disc = tuple[str, int, int, str, tuple[tuple[str, int], ...]]


def set_names():
    path = Path(__file__).parent / 'scanner/assets/wiki_data/zzz_translation.json'
    return {key: value['CHS']['name'] for key, value in json.loads(path.read_bytes())['equipment'].items()}


def identity(value: list) -> Disc:
    if not isinstance(value, list) or len(value) != 5:
        raise ValueError('盘数据不完整')
    group, slot, level, main, pairs = value
    if (
        not isinstance(group, str)
        or not re.fullmatch(r'[0-9]{5}', group)
        or type(slot) is not int
        or type(level) is not int
        or not 0 <= level <= 15
        or not isinstance(main, str)
        or main not in MAINS.get(slot, ())
        or not isinstance(pairs, list)
        or len(pairs) not in (3, 4)
    ):
        raise ValueError('盘属性无效')
    stats = {}
    for pair in pairs:
        if not isinstance(pair, list) or len(pair) != 2:
            raise ValueError('词条格式无效')
        key, count = pair
        if (
            not isinstance(key, str)
            or key not in SUBS
            or key == main
            or key in stats
            or type(count) is not int
            or not 1 <= count <= 1 + level // 3
        ):
            raise ValueError('词条不合法')
        stats[key] = count
    if sum(stats.values()) - level // 3 not in (3, 4) or level >= 3 and len(stats) != 4:
        raise ValueError('词条数与等级不符')
    return group, slot, level, main, tuple(sorted(stats.items()))


@dataclass(frozen=True)
class Plan:
    action: str
    targets: dict[Disc, str]

    @classmethod
    def parse(cls, payload: bytes):
        obj = json.loads(payload.decode('utf-8'))
        if (
            not isinstance(obj, dict)
            or set(obj) != {'action', 'items'}
            or obj['action'] not in ('trash', 'lock')
        ):
            raise ValueError('仅支持锁定或弃置')
        items = obj['items']
        if not isinstance(items, list) or not 1 <= len(items) <= 5000:
            raise ValueError('清单数量无效')
        targets = {}
        ids = set()
        names = set_names()
        for row in items:
            if not isinstance(row, dict) or set(row) != {'disc', 'id'}:
                raise ValueError('清单字段无效')
            key = identity(row['disc'])
            ref = row['id']
            if (
                not isinstance(ref, str)
                or not re.fullmatch(r'[A-Za-z0-9_~.#-]{1,80}', ref)
                or ref in ids
                or key in targets
                or key[0] not in names
            ):
                raise ValueError('重复或未知盘')
            if obj['action'] == 'trash' and (key[1] > 3 or key[2]):
                raise ValueError('账号弃置只允许未强化的 1–3 号盘')
            ids.add(ref)
            targets[key] = ref
        return cls(obj['action'], targets)


@dataclass
class Check:
    """One read-only traversal; reject all ambiguous matches even if only one seems free."""

    plan: Plan
    counts: Counter = field(default_factory=Counter)
    states: dict = field(default_factory=dict)
    samples: dict = field(default_factory=dict)
    positions: dict = field(default_factory=dict)
    confirmed: set = field(default_factory=set)
    attempted: set = field(default_factory=set)
    total: int = 0
    handle: int = 0
    completed: bool = False
    message: str = ''
    visited: int = 0
    unknown: int = 0
    started: bool = False
    first: object = None

    def observe(self, key, state, sample, position=None):
        if key in self.plan.targets:
            self.counts[key] += 1
            self.states[key] = state
            self.samples[key] = sample
            self.positions[key] = position

    def status(self, key):
        if key in self.confirmed:
            return '已回读确认'
        if key in self.attempted:
            return '已尝试，须人工核对'
        if self.counts[key] > 1:
            return '重盘，跳过'
        if not self.counts[key]:
            return '未匹配'
        state = self.states[key]
        if state == self.plan.action:
            return '已是目标状态'
        if state == 'clear':
            return '可执行' if self.completed else '等待核对完成'
        return {
            'lock': '已锁定',
            'trash': '已弃置',
            'worn': '穿戴或归属不明',
            'ambiguous': '疑似重盘，跳过',
            'uncalibrated': '盘面匹配，待校准',
            'conflict': '按钮与底部提示未能相互确认',
        }.get(state, '按钮状态不明')

    def can_apply(self, key):
        return (
            self.completed
            and self.counts[key] == 1
            and self.states[key] == 'clear'
            and key not in self.attempted
        )

    def eligible(self):
        return {k for k in self.plan.targets if self.can_apply(k)}

    def apply(self, key, read, click, active):
        """Each read is fresh. A failed postcondition never triggers a second click."""
        if not self.can_apply(key) or not active():
            return False
        for _ in range(2):
            if read() != (key, 'clear') or not active():
                raise ValueError('写入前盘或状态发生变化，已停止')
        self.attempted.add(key)
        if click(self.plan.action) is False or not active() or read() != (key, self.plan.action):
            raise ValueError('未确认标记结果，已停止，切勿重复点击')
        self.confirmed.add(key)
        return True
