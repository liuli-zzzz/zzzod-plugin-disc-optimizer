"""Exercise the real host factory, native review, grid walker and feedback loop with synthetic frames only."""

import json
import logging
import os
import sys
from contextlib import chdir
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace as Obj
from unittest.mock import patch
from unittest import TestCase

import cv2
import numpy as np


def run(host, root):
    sys.path[:0] = [str(root), str(host / 'src')]
    from one_dragon.utils import os_utils

    os_utils.set_work_dir(Path.cwd())
    from PySide6.QtWidgets import QApplication
    from one_dragon.base.operation.application.application_run_context import ApplicationRunContext
    from one_dragon.base.screen.screen_loader import ScreenContext
    from one_dragon.base.geometry.point import Point
    from disc_optimizer import mark_dialog
    from disc_optimizer.mark_plan import Check, Plan
    from disc_optimizer.factory import DiscOptimizerFactory, DiscOptimizer
    from disc_optimizer.scan_once import MarkOptions, start_once, _busy
    from disc_optimizer.scanner.drive_disk.mark_app import MarkWalk, MarkApp
    from disc_optimizer.scanner.drive_disk.mark_vision import Buttons, crop_buttons, Calibration, read_sample
    from disc_optimizer.scanner.drive_disk.mark_ocr import compact, footer_state, parse_panel
    from disc_optimizer.scanner.parser.drive_disk_parser import DriveDiskParser
    from disc_optimizer.scanner.drive_disk import mark_app

    case = TestCase()

    def make(action='lock'):
        return dict(
            action=action,
            items=[dict(id='zzz_disc_7', disc=['31000', 1, 0, 'hp', [['atk', 1], ['def', 1], ['pen', 1]]])],
        )

    def plan(obj):
        return Plan.parse(json.dumps(obj).encode())

    p = plan(make())
    target = next(iter(p.targets))
    for invalid in [
        make('delete'),
        {**make(), 'x': 1560},
        {**make(), 'items': []},
        {**make(), 'items': make()['items'] * 2},
    ]:
        with case.assertRaises(ValueError):
            plan(invalid)
    for i, v in [(0, '00000'), (1, True), (2, 1), (3, 'hp_'), (4, [['atk', 1]] * 3)]:
        x = make('trash')
        x['items'][0]['disc'][i] = v
        with case.assertRaises(ValueError):
            plan(x)

    def lines(words):
        return [
            dict(text=t, confidence=0.99, position=(0, 40 * i, 90, 40 * i + 20)) for i, t in enumerate(words)
        ]

    words = ['啄木鸟电音[1]', '等级0/15', '主属性', '生命值550', '副属性', '攻击力19', '防御力15', '穿透值9']

    def parse(text):
        return parse_panel(DriveDiskParser, lines(text), {'31000': '啄木鸟电音'})

    assert parse(words) == target
    assert compact('荊棘玫瑰【２】') == '荆棘玫瑰[2]'
    for i, v in [
        (0, '啄木鸟电音'),
        (1, '等级0/12'),
        (1, '等级0'),
        (3, '生命值2200'),
        (3, '生命值'),
        (3, '生命值550%'),
        (5, '攻击力18'),
        (7, '攻击力19'),
    ]:
        assert parse(words[:i] + [v] + words[i + 1 :]) is None
    faint = lines(words + ['暴击率2.4%'])
    faint[-1]['confidence'] = 0.46
    assert parse_panel(DriveDiskParser, faint, {'31000': '啄木鸟电音'}) is None
    for state in ('lock', 'trash', 'worn', 'unknown', 'ambiguous', 'uncalibrated', 'conflict'):
        r = Check(p, completed=True)
        r.observe(target, state, None)
        assert not r.eligible()
    r = Check(p, completed=True)
    r.observe(target, 'clear', None)
    r.observe(target, 'clear', None)
    assert not r.eligible()
    for state, expected in [('wrong', 0), ('after', 1), ('stop', 0)]:
        r = Check(p, completed=True)
        r.observe(target, 'clear', None)
        clicks = []
        if state == 'stop':
            assert not r.apply(target, lambda: None, clicks.append, lambda: False)
        else:
            with case.assertRaises(ValueError):
                r.apply(
                    target,
                    lambda: (target, 'lock' if state == 'wrong' else 'clear'),
                    clicks.append,
                    lambda: True,
                )
        assert len(clicks) == expected and not r.confirmed
        if expected:
            assert not r.apply(target, lambda: None, clicks.append, lambda: True)

    def frame(state='clear', column=0):
        arr = np.zeros((1080, 1920, 3), np.uint8)
        x = 167 + 135 * column
        cv2.rectangle(arr, (x - 64, 210), (x + 64, 340), (232, 229, 0), 6)
        for i in range(6):
            cv2.rectangle(arr, (1520, 340 + i * 60), (1680, 355 + i * 60), (230, 230, 230), -1)
        for x, flag in [(1450, 'trash'), (1529, 'lock')]:
            cv2.circle(arr, (x, 826), 24, (70,) * 3, -1)
            cv2.rectangle(arr, (x - 10, 815), (x + 10, 837), (247,) * 3 if state == flag else (0,) * 3, -1)
        return arr

    def hints(state):
        if state == 'controller':
            return {'返回': [Obj(x=410, y=33, w=40, h=20, confidence=0.98)]}
        if state == 'unknown':
            return {}
        return {
            '取消弃置' if state == 'trash' else '弃置': [Obj(x=208, y=30, w=80, h=22, confidence=0.99)],
            '解除锁定' if state == 'lock' else '锁定': [Obj(x=390, y=30, w=65, h=22, confidence=0.99)],
        }

    for hint in ('lock', 'clear', 'trash', 'unknown', 'controller'):
        assert footer_state(Obj(run_ocr=lambda _image, h=hint: hints(h)), frame()) == hint

    samples = {k: crop_buttons(frame(k)) for k in ('clear', 'lock', 'trash')}
    buttons = Buttons(samples)
    assert buttons.points == {'trash': (1450, 826), 'lock': (1529, 826)}
    assert buttons.read(np.zeros_like(samples['lock'])) == 'unknown'
    with case.assertRaises(ValueError):
        Buttons({**samples, 'lock': samples['trash']})
    app = QApplication.instance() or QApplication([])
    # Each screenshot has to show the same idle disk. No UID, grid or full image
    # should survive the native calibration.
    loader = Calibration()
    bad = frame('lock')
    bad[420:690, 1470:1590] = 255
    assert loader.add('clear', frame()) is None
    with case.assertRaises(ValueError):
        loader.add('lock', bad)
    files = {}
    for key in samples:
        path = Path.cwd() / ('截图-' + key + '.png')
        path.write_bytes(cv2.imencode('.png', cv2.cvtColor(frame(key), cv2.COLOR_RGB2BGR))[1].tobytes())
        assert np.array_equal(read_sample(path), frame(key))
        files[key] = str(path)
    cropped = Path.cwd() / 'crop.png'
    cropped.write_bytes(cv2.imencode('.png', frame()[267:900, 1408:1838])[1].tobytes())
    with case.assertRaises(ValueError):
        read_sample(cropped)
    game = Obj(is_win_active=True, win_rect=Obj(width=1920, height=1080), get_hwnd=lambda: 31)
    ctx = Obj(
        current_instance_idx=2,
        is_game_window_ready=True,
        ready_for_application=True,
        controller=Obj(
            init_before_context_run=lambda: True,
            game_win=game,
            background_mode=False,
            mouse_move=lambda *_: None,
        ),
        screen_loader=ScreenContext(),
        get_plugin_data_dir=lambda name: Path.cwd() / 'plugin_data' / name,
    )
    ctx.run_context = ApplicationRunContext(ctx)
    ctx.run_context.registry_application(DiscOptimizerFactory(ctx))
    assert ctx.screen_loader.load_extra_screen_dir(str(root / 'disc_optimizer/screen_info'), 'disc_optimizer')
    ctx.screen_loader.enter_scope('disc_optimizer')
    assert not Buttons.load(ctx.get_plugin_data_dir('disc_optimizer') / 'marking/2')
    assert not mark_dialog.offer_calibration(ctx, 1)
    with patch.object(mark_dialog, 'start_once') as start:
        assert mark_dialog.offer_calibration(ctx, 2)
        assert not mark_dialog.offer_calibration(ctx, 2)
        assert not mark_dialog.offer_marks(ctx, 2, p)
        app.processEvents()
        wizard = mark_dialog._window
        assert isinstance(wizard, mark_dialog.CalibrationDialog) and wizard.isVisible()
        assert not any(hasattr(wizard, k) for k in ('plan', 'commit', 'run', 'preview', 'consent'))
        assert wizard.buttons is None
        ctx.current_instance_idx = 3
        wizard.progress()
        assert not wizard.capture['clear'].isEnabled()
        ctx.current_instance_idx = 2
        wizard.reject()
        assert mark_dialog._window is None and not mark_dialog._pending.locked()
        assert mark_dialog.offer_calibration(ctx, 2)
        app.processEvents()
        wizard = mark_dialog._window
        wizard.use_file.setChecked(True)
        for key in samples:
            with patch.object(mark_dialog.QFileDialog, 'getOpenFileName', return_value=(files[key], '')):
                wizard.capture[key].click()
        assert '校准通过' in wizard.note.text() and wizard.buttons.points == buttons.points
        assert [f.name for f in wizard.folder.iterdir()] == ['buttons.npz']
        assert not Buttons.load(wizard.folder.parent / '3')
        wizard.cancel.click()
        start.assert_not_called()
    print('PASS dedicated calibration, no inventory or execution, one instance, file input, shared samples')
    assert not mark_dialog.offer_marks(ctx, 3, p)
    assert mark_dialog.offer_marks(ctx, 2, p)
    assert not mark_dialog.offer_marks(ctx, 2, p)
    app.processEvents()
    ui = mark_dialog._window
    assert ui.isVisible() and not ui.commit.isEnabled() and ui.preview.isEnabled()
    assert not ui.consent.isChecked() and '啄木鸟' in ui.records.toPlainText()
    assert ui.buttons.points == buttons.points and ui.single.isChecked()
    assert not mark_dialog.offer_calibration(ctx, 2)
    ui.use_file.setChecked(True)
    for key in samples:
        with patch.object(mark_dialog.QFileDialog, 'getOpenFileName', return_value=(files[key], '')):
            ui.capture[key].click()
    assert ui.buttons and not ui.calibration.samples and ui.buttons.points == buttons.points, ui.note.text()
    assert not ui.commit.isEnabled()
    assert Buttons.load(ui.folder).read(samples['trash']) == 'trash'
    ui.check.handle = 31
    ui.check.observe(target, 'clear', None)
    ui.check.completed = True
    ui.finished_work()
    assert not ui.commit.isEnabled() and ui.consent.isEnabled()
    ui.consent.click()
    assert ui.commit.isEnabled()
    ui.single.click()
    assert not ui.commit.isEnabled() and not ui.consent.isChecked()
    ui.reject()
    assert not mark_dialog._pending.locked() and mark_dialog._window is None
    assert isinstance(DiscOptimizerFactory(ctx).create_application(2, 'one_dragon'), DiscOptimizer)
    calls = []

    def fake_execute(task):
        calls.append(task.options)
        from one_dragon.base.operation.operation_base import OperationResult

        return OperationResult(success=True)

    job = MarkOptions(Check(p), buttons, False, lambda: None)
    with patch.object(MarkApp, 'execute', fake_execute):
        assert not start_once(ctx, 2, job)
        assert _busy.acquire(timeout=12)
        _busy.release()
        assert calls == [job]
    assert isinstance(DiscOptimizerFactory(ctx).create_application(2, 'one_dragon'), DiscOptimizer)
    ctx.run_context = Obj(is_context_running=True, is_context_stop=False)
    ctx.ocr = Obj(
        run_ocr=lambda panel: (
            hints(m.state)
            if panel.shape[0] == 63
            else {t: [Obj(x=0, y=40 * i, w=90, h=20, confidence=0.98)] for i, t in enumerate(words)}
        )
    )

    class Machine:
        def __init__(self):
            self.state = 'clear'
            self.clicks = []
            self.column = 0

        def capture(self):
            return 0, frame(self.state, self.column)

        def click(self, point):
            self.clicks.append((point.x, point.y))
            if point.x < 1300:
                self.column = round((point.x - 167) / 135)
            else:
                assert self.state == 'clear'
                self.state = {1450: 'trash', 1529: 'lock'}[point.x]
            return True

    for action in ('lock', 'trash'):
        for single in (True, False):
            m = Machine()
            ctx.controller.screenshot = m.capture
            ctx.controller.click = m.click
            check = Check(plan(make(action)))
            with (
                patch.object(mark_app, 'read_top_title', return_value='驱动仓库'),
                patch.object(mark_app, 'ocr_repo_total', return_value=1),
                patch.object(MarkWalk, '_detect_grid_rows', return_value=[[Point(167, 320)]]),
            ):

                def operation(write):
                    options = MarkOptions(check, buttons, write, lambda: None, single)
                    return MarkApp(ctx, 2, options).mark()

                for hint in ('controller', 'lock', 'unknown'):
                    with patch.object(mark_app, 'footer_state', return_value=hint):
                        result = operation(False)
                        assert result.is_fail == (hint == 'controller')
                        assert not check.eligible() and m.state == 'clear'
                        if hint == 'controller':
                            assert not m.clicks
                    check = Check(plan(make(action)))

                result = operation(False)
                assert result.is_success and check.eligible() == {target}, (check.message, check.states)
                assert m.state == 'clear'
                result = operation(True)
                assert result.is_success and check.confirmed == {target}, (check.message, m.clicks)
                assert m.state == action and m.clicks.count(buttons.points[action]) == 1
                assert operation(True).is_fail and m.clicks.count(buttons.points[action]) == 1

    # Multi-cell traversal, duplicate exclusion, changed ordering and interrupted
    # confirmation. The controller here only updates in-memory synthetic frames.
    class GridMachine:
        def __init__(self, keys, scenario):
            self.scenario = scenario
            self.keys = keys
            self.states = ['clear'] * len(keys)
            self.column = 0
            self.actions = []
            self.drop = False

        def capture(self):
            im = frame(self.states[self.column], self.column)
            code = self.keys[self.column]
            cv2.rectangle(im, (1430 + code * 30, 284), (1455 + code * 30, 309), (200,) * 3, -1)
            if self.scenario == 'worn' and code == 1:
                cv2.rectangle(im, (1462, 321), (1482, 334), (200,) * 3, -1)
            return 0, im

        def click(self, point):
            if point.x < 1300:
                self.column = round((point.x - 167) / 135)
            else:
                flag = {1450: 'trash', 1529: 'lock'}[point.x]
                self.actions.append((self.column, flag))
                if not self.drop:
                    self.states[self.column] = flag
            return True

    def multi(keys, scenario):
        machine = GridMachine(keys, scenario)
        ctx.controller.screenshot = machine.capture
        ctx.controller.click = machine.click
        grid = [[Point(167 + 135 * i, 320) for i in range(len(keys))]]
        data = make()
        data['items'].append(
            dict(id='second', disc=['31000', 1, 0, 'hp', [['def_', 1], ['def', 1], ['pen', 1]]])
        )
        second_words = words[:5] + ['防御力4.8%'] + words[6:]
        valid = [words, second_words, words[:5] + ['暴击率2.4%'] + words[6:]]
        ctx.ocr = Obj(
            run_ocr=lambda panel: (
                hints(machine.states[machine.column])
                if panel.shape[0] == 63
                else {
                    t: [Obj(x=0, y=40 * i, w=90, h=20, confidence=0.98)]
                    for i, t in enumerate(valid[machine.keys[machine.column]])
                }
            )
        )
        check = Check(plan(data))
        with (
            patch.object(mark_app, 'read_top_title', return_value='驱动仓库'),
            patch.object(mark_app, 'ocr_repo_total', return_value=len(keys)),
            patch.object(MarkWalk, '_detect_grid_rows', return_value=grid),
        ):

            def run_grid(execute):
                return MarkApp(ctx, 2, MarkOptions(check, buttons, execute, lambda: None)).mark()

            assert run_grid(False).is_success and not machine.actions and check.visited == len(keys), (
                check.message
            )
            if scenario == 'worn':
                assert sorted(check.states.values()) == ['clear', 'worn'], check.states
            if scenario == 'duplicate':
                assert check.status(target) == '重盘，跳过'
            if scenario == 'reordered':
                machine.keys.reverse()
            if scenario == 'moved':
                machine.keys[1:] = machine.keys[:0:-1]
            if scenario == 'failed-click':
                machine.drop = True
            if scenario == 'stop':
                ctx.run_context.is_context_running = False
            if scenario == 'inactive':
                game.is_win_active = False
            if scenario == 'state-change':
                machine.states[0] = 'trash'
            result = run_grid(True)
            ctx.run_context.is_context_running = True
            game.is_win_active = True
            if scenario == 'moved':
                assert result.is_fail and machine.actions == [(0, 'lock')] and '位置' in check.message, (
                    check.message
                )
            elif scenario in ('stop', 'inactive', 'reordered', 'state-change'):
                assert result.is_fail and not machine.actions, (scenario, check.message)
            elif scenario == 'failed-click':
                assert result.is_fail and machine.actions == [(0, 'lock')] and not check.confirmed
                assert run_grid(True).is_fail and len(machine.actions) == 1
            else:
                expected = [
                    (i, 'lock')
                    for i, key in enumerate(machine.keys)
                    if key in (0, 1)
                    and machine.keys.count(key) == 1
                    and not (scenario == 'worn' and key == 1)
                ]
                assert (
                    result.is_success
                    and machine.actions == expected
                    and len(check.confirmed) == len(expected)
                ), (check.message, machine.actions, expected)

    for mode in ('both', 'worn', 'moved', 'failed-click', 'reordered', 'stop', 'inactive', 'state-change'):
        multi([0, 2, 1], mode)
    multi([0, 0, 1], 'duplicate')
    print(
        'PASS file calibration, mixed-disc rejection, 3 cells, duplicate exclusion, order / state changes, no retry after failed readback'
    )
    print(
        'PASS host dispatch, native dialog, unique / duplicate, wrong flags, stale identity, F10, one-shot, lock and trash in single and full grid'
    )


if __name__ == '__main__':
    os.environ['QT_QPA_PLATFORM'] = 'offscreen'
    args = [Path(s).resolve() for s in sys.argv[1:]]
    with TemporaryDirectory() as temp, chdir(temp):
        try:
            run(*args)
        finally:
            logging.shutdown()
