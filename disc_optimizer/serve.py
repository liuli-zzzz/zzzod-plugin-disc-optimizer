"""Loopback server for the packaged client. Python 3.10+, stdlib only."""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import secrets
import socket
import time
import sys
from socketserver import TCPServer
import threading
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path, PurePosixPath
from urllib.parse import unquote, urlsplit

HOST = '127.0.0.1'
BASE_PORT = 38460
# A packaged host may set sys.frozen too. Only our own standalone entry
# keeps its web assets next to the executable. Imported plugins use their directory.
STANDALONE_EXE = __name__ == '__main__' and getattr(sys, 'frozen', False)
ROOT = Path(sys.executable if STANDALONE_EXE else __file__).resolve().parent
MIME = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.webp': 'image/webp',
    '.woff2': 'font/woff2',
    '.woff': 'font/woff',
    '.ttf': 'font/ttf',
    '.eot': 'application/vnd.ms-fontobject',
}
POLICY = (
    "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
    "font-src 'self' data:; img-src 'self' blob: data:; worker-src 'self' blob:; "
    "connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
)


def port_for(instance: int | None) -> int:
    if instance is None:
        return BASE_PORT
    if type(instance) is not int or not 0 <= instance < 1000:
        raise ValueError('实例编号应为 0 到 999 的整数')
    return BASE_PORT + 1 + instance


def allowed(name: str) -> bool:
    if name in ('index.html', 'disc.svg'):
        return True
    parts = name.split('/')
    if '/' not in name or any(not re.fullmatch(r'[\w-][\w.&-]*', p) for p in parts):
        return False
    suffix = PurePosixPath(name).suffix
    if parts[0] == 'game-data':
        return suffix in {'.json', '.webp'}
    return parts[0] == 'assets' and suffix in MIME and suffix not in {'.json', '.html'}


class Site:
    """Serve only built-in files listed by the packager, even when a save is copied beside them."""

    def __init__(self, root: Path, space: str):
        self.root = root.resolve() / 'site'
        self.space = space
        self.files = json.loads((root / 'site-manifest.json').read_text(encoding='utf-8'))
        if not isinstance(self.files, dict) or 'index.html' not in self.files:
            raise ValueError('缺少页面清单，请重新解压完整本地包')
        for name, digest in self.files.items():
            if not allowed(name) or not re.fullmatch('[0-9a-f]{64}', digest):
                raise ValueError('页面清单无效')

    def read(self, name: str) -> bytes:
        if name not in self.files:
            raise FileNotFoundError()
        path = self.root / name
        if path.resolve(strict=True) != path:
            raise FileNotFoundError()
        data = path.read_bytes()
        if hashlib.sha256(data).hexdigest() != self.files[name]:
            raise ValueError('资源内容变化，请重建或重新解压本地包')
        if name == 'index.html':
            meta = f'<meta name="disc-space" content="{self.space}">'
            data = data.replace(b'</head>', meta.encode() + b'</head>', 1)
        return data

    def verify(self) -> int:
        for name in self.files:
            self.read(name)
        return len(self.files)


class LocalHandler(BaseHTTPRequestHandler):
    server: LocalServer

    def log_message(self, *_):
        # No visit log or file names go to the host.
        pass

    def send_error(self, code, message=None, explain=None):
        self.send_response(code)
        self.send_header('Content-Length', '0')
        self.send_header('Connection', 'close')
        self.end_headers()
        self.close_connection = True

    def do_POST(self):
        # Only open a native dialog. The browser cannot start an operation.
        marking = self.path == '/mark-dialog' and self.server.offer_marks is not None
        calibration = self.path == '/mark-calibration' and self.server.show_calibration is not None
        if not marking and not calibration and (self.path != '/scan-dialog' or self.server.show_dialog is None):
            return self.send_error(501)
        if (
            self.headers.get_all('Host') != [self.server.authority]
            or self.headers.get_all('Origin') != [self.server.url]
            or self.headers.get_all('Sec-Fetch-Site') != ['same-origin']
            or self.headers.get_all('X-Disc-Dialog') != [self.server.dialog_token]
            or (not marking and self.headers.get_all('Content-Length') != ['0'])
            or 'Transfer-Encoding' in self.headers
        ):
            return self.send_error(403)
        if marking:
            from .mark_plan import Plan

            sizes = self.headers.get_all('Content-Length') or []
            if (
                len(sizes) != 1
                or not re.fullmatch('[1-9][0-9]{0,6}', sizes[0])
                or int(sizes[0]) > 1024 * 1024
                or self.headers.get_all('Content-Type') != ['application/json']
            ):
                return self.send_error(400)
            try:
                self.connection.settimeout(5)
                data = self.rfile.read(int(sizes[0]))
                if len(data) != int(sizes[0]):
                    return self.send_error(400)
                plan = Plan.parse(data)
            except (ValueError, RecursionError, OSError):
                return self.send_error(400)
            if not self.server.offer_marks(plan):
                return self.send_error(409)
        elif calibration:
            if not self.server.show_calibration():
                return self.send_error(409)
        else:
            self.server.show_dialog()
        self.send_content(b'', 'text/plain')

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        host = self.server.authority
        if (self.headers.get_all('Host') != [host]
                or self.headers.get('Origin', self.server.url) != self.server.url
                or self.headers.get('Sec-Fetch-Site', 'none') not in ('same-origin', 'none')):
            return self.send_error(403)
        if self.path == '/scan-preview':
            # 只接受齿轮本次打开的同源页面。路径和查询串都不接收文件名。
            headers = self.headers.get_all('X-Disc-Preview') or []
            if (self.command != 'GET' or self.headers.get('Sec-Fetch-Site') != 'same-origin'
                    or len(headers) != 1):
                return self.send_error(404)
            snapshot = self.server.take_preview(headers[0])
            if snapshot is None:
                return self.send_error(404)
            filename, data, sync = snapshot
            return self.send_content(data, MIME['.json'], filename, sync)
        try:
            parsed = urlsplit(self.path)
            if parsed.netloc or parsed.scheme or not parsed.path.startswith('/'):
                return self.send_error(400)
            name = unquote(parsed.path[1:], errors='strict') or 'index.html'
            data = self.server.site.read(name)
            # 只向实际浏览器页面提供入口，桌面启动器仍可按原始 HTML 核验端口。
            if (name == 'index.html' and self.server.show_dialog is not None
                    and self.headers.get('Sec-Fetch-Dest') == 'document'):
                meta = f'<meta name="disc-scan-dialog" content="{self.server.dialog_token}">'
                data = data.replace(b'</head>', meta.encode() + b'</head>', 1)
        except (OSError, UnicodeError):
            return self.send_error(404)
        except ValueError:
            return self.send_error(409)
        self.send_content(data, MIME[PurePosixPath(name).suffix])

    def send_content(self, data: bytes, mime: str, filename: str | None = None, sync: bool = False):
        self.send_response(200)
        self.send_header('Content-Type', mime)
        if filename:
            self.send_header('X-Disc-Filename', filename)
            if sync:
                self.send_header('X-Disc-Sync', '1')
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('X-Frame-Options', 'DENY')
        self.send_header('Cross-Origin-Resource-Policy', 'same-origin')
        self.send_header('Referrer-Policy', 'no-referrer')
        self.send_header('Content-Security-Policy', POLICY)
        self.end_headers()
        if self.command == 'GET':
            self.wfile.write(data)


class LocalServer(ThreadingHTTPServer):
    allow_reuse_address = False
    request_queue_size = 64

    def __init__(self, site: Site, port: int):
        self.site = site
        self.show_dialog = None
        self.offer_marks = None
        self.show_calibration = None
        self.dialog_token = secrets.token_hex(24)
        self._preview_lock = threading.Lock()
        self._preview: tuple[str, float, str, bytes, bool] | None = None
        super().__init__((HOST, port), LocalHandler)
        self.authority = f'{HOST}:{self.server_port}'
        self.url = 'http://' + self.authority

    def preview_url(self, name: str, data: bytes, *, sync: bool = False) -> str:
        """每个实例同时只保留一个待预览文件。凭证放在片段中，不写入请求 URL。"""
        if not re.fullmatch(r'inventory_(?:partial_)?(?:[0-9]{10}|[0-9]{13})\.json', name):
            raise ValueError('导出文件名不符合扫描器约定。')
        token = secrets.token_hex(32)
        with self._preview_lock:
            self._preview = (token, time.monotonic() + 90, name, data, sync)
        return self.url + '/?preview#scan=' + token

    def take_preview(self, token: str) -> tuple[str, bytes, bool] | None:
        with self._preview_lock:
            pending = self._preview
            if (not pending or not token.isascii() or not secrets.compare_digest(pending[0], token)
                    or time.monotonic() >= pending[1]):
                return None
            self._preview = None
            return pending[2], pending[3], pending[4]

    def discard_preview(self):
        with self._preview_lock:
            self._preview = None

    def service_actions(self):
        # serve_forever 在空闲时也定期调用，浏览器未成功接收时及时释放快照。
        with self._preview_lock:
            if self._preview is not None and time.monotonic() >= self._preview[1]:
                self._preview = None

    def server_bind(self):
        if sys.platform == 'win32':
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        # Binding the numeric address directly also avoids an unnecessary reverse lookup.
        TCPServer.server_bind(self)
        self.server_name, self.server_port = self.server_address[:2]

    def get_request(self):
        client, addr = super().get_request()
        client.settimeout(12)
        return client, addr

    def handle_error(self, request, client_address):
        if not isinstance(sys.exc_info()[1], (ConnectionError, TimeoutError)):
            super().handle_error(request, client_address)


class Session:
    def __init__(self, instance: int | None = None, *, root: Path = ROOT, port: int | None = None):
        stable = port_for(instance)
        label = '独立版' if instance is None else f'实例 {instance}'
        site = Site(root, label)
        site.read('index.html')
        try:
            self.server = LocalServer(site, stable if port is None else port)
        except OSError as error:
            raise OSError(f'本机端口 {stable if port is None else port} 不可用。请确认没有重复启动，关闭旧的选盘服务后重试。') from error
        self.url = self.server.url
        self.thread = threading.Thread(target=self.server.serve_forever, args=(0.1,),
                                       name='disc-optimizer', daemon=True)
        self.thread.start()

    def close(self):
        self.server.discard_preview()
        self.server.shutdown()
        self.server.server_close()
        self.thread.join()


def main() -> int:
    parser = argparse.ArgumentParser(description='本地驱动盘优化器')
    parser.add_argument('--no-open', action='store_true', help='不自动打开浏览器')
    parser.add_argument('--instance', type=int, help='使用指定一条龙实例的独立空间')
    parser.add_argument('--check', action='store_true', help='核对离线资源后退出')
    args = parser.parse_args()
    if args.check:
        print('Verified', Site(ROOT, '检查').verify(), 'local assets')
        return 0
    session = Session(args.instance)
    try:
        print(session.url, flush=True)
        print('本机选盘已启动。请保留这个窗口，用同一浏览器和地址重开存档。')
        if not args.no_open:
            webbrowser.open(session.url)
        input('保存后在此按回车停止服务。')
    except (KeyboardInterrupt, EOFError):
        pass
    finally:
        session.close()
    return 0


if __name__ == '__main__':
    try:
        sys.exit(main())
    except (OSError, ValueError, TypeError) as exc:
        print('无法启动本地优化器。', exc, flush=True)
        if sys.stdin.isatty() and '--check' not in sys.argv:
            input('按回车退出。')
        sys.exit(1)
