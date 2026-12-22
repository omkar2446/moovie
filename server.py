"""
ScreenScape Web Server
Serves the ScreenScape streaming web application and JSON provider configurations.
"""

import atexit
import os
import sys
import json
import mimetypes
import re
import shutil
import socket
import subprocess
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import urllib.parse
import urllib.request
import ipaddress

HOST = os.environ.get("HOST", "0.0.0.0")
PORT = int(os.environ.get("PORT", "3000"))
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
JSON_DIR = os.path.join(BASE_DIR, "json")
CINEPRO_DIR = os.path.join(BASE_DIR, "core-main")
CINEPRO_ENTRY = os.path.join(CINEPRO_DIR, "dist", "server.js")
CINEPRO_PORT = int(os.environ.get("CINEPRO_PORT", "3001") or "3001")
TRUSTED_TMDB_HOSTS = {"api.themoviedb.org", "api.tmdb.org"}
PRIVATE_NETWORKS = (
    ipaddress.ip_network("127.0.0.0/8"),
    ipaddress.ip_network("10.0.0.0/8"),
    ipaddress.ip_network("172.16.0.0/12"),
    ipaddress.ip_network("192.168.0.0/16"),
    ipaddress.ip_network("169.254.0.0/16"),
    ipaddress.ip_network("::1/128"),
    ipaddress.ip_network("fc00::/7"),
    ipaddress.ip_network("fe80::/10"),
)
PARTY_ROOM_ID = re.compile(r"^[a-f0-9]{32}$")
PARTY_SERVERS = {
    'vidrift', 'vidlink', 'rive', 'vidsrc-pro', 'vidsrc-icu', 'vidsrc-cc', 'vidsrc-xyz',
    'screenscape', 'smashystream', 'autoembed', 'multiembed', 'embedsu',
    '2embed', 'moviesapi', 'hls', 'cinepro'
}
PARTY_ROOM_TTL = 8 * 60 * 60
PARTY_MAX_EVENTS = 200
PRIVATE_STATIC_DIRS = {
    ".git",
    ".venv",
    "__pycache__",
    "core-main",
    "iptv-master",
    "iptv-player-master",
    "macattack-main",
    "sportlink-tv-app-main",
    "json",
}
PRIVATE_STATIC_EXTENSIONS = {
    ".bat", ".cfg", ".cmd", ".conf", ".cpp", ".cs", ".dart", ".db",
    ".gradle", ".h", ".ini", ".java", ".kt", ".kts", ".log", ".map",
    ".md", ".py", ".pyc", ".pyd", ".pyo", ".rs", ".sh", ".sql",
    ".sqlite", ".toml", ".txt", ".yaml", ".yml",
}
_party_rooms = {}
_party_rooms_lock = threading.Lock()
_cinepro_process = None
_cinepro_lock = threading.Lock()
_cinepro_managed = False


def _load_local_env():
    env_path = os.path.join(CINEPRO_DIR, '.env')
    if not os.path.isfile(env_path):
        return
    try:
        with open(env_path, 'r', encoding='utf-8') as env_file:
            for raw_line in env_file:
                line = raw_line.strip()
                if not line or line.startswith('#') or '=' not in line:
                    continue
                name, value = line.split('=', 1)
                name = name.strip()
                value = value.strip()
                if len(value) >= 2 and value[0] == value[-1] and value[0] in ('"', "'"):
                    value = value[1:-1]
                if name and name not in os.environ:
                    os.environ[name] = value
    except OSError:
        pass


_load_local_env()


def _get_tmdb_api_key():
    return os.environ.get('TMDB_API_KEY', '').strip()


def _is_port_open(host, port, timeout=0.25):
    try:
        with socket.create_connection((host, port), timeout=timeout):
            return True
    except OSError:
        return False


def stop_cinepro_backend():
    global _cinepro_process, _cinepro_managed
    with _cinepro_lock:
        proc = _cinepro_process
        _cinepro_process = None
        _cinepro_managed = False
    if proc is None or proc.poll() is not None:
        return
    try:
        proc.terminate()
        proc.wait(timeout=3)
    except Exception:
        try:
            proc.kill()
        except Exception:
            pass


def start_cinepro_backend():
    global _cinepro_process, _cinepro_managed
    if '--no-cinepro' in sys.argv or os.environ.get('DISABLE_CINEPRO') == '1':
        return False
    if _is_port_open('127.0.0.1', CINEPRO_PORT):
        _cinepro_managed = False
        return True
    node_bin = shutil.which('node')
    if not node_bin or not os.path.isfile(CINEPRO_ENTRY):
        return False
    with _cinepro_lock:
        if _cinepro_process is not None and _cinepro_process.poll() is None:
            return True
        env = os.environ.copy()
        env["HOST"] = "127.0.0.1"
        env["PORT"] = str(CINEPRO_PORT)
        if _get_tmdb_api_key():
            env["TMDB_API_KEY"] = _get_tmdb_api_key()
        _cinepro_process = subprocess.Popen(
            [node_bin, CINEPRO_ENTRY],
            cwd=CINEPRO_DIR,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            env=env,
        )
        _cinepro_managed = True
    atexit.register(stop_cinepro_backend)
    return True

class ScreenScapeHandler(SimpleHTTPRequestHandler):
    server_version = "Shro"
    sys_version = ""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=BASE_DIR, **kwargs)

    def end_headers(self):
        origin = self.headers.get('Origin')
        if origin and self._origin_is_same_origin(origin):
            self.send_header('Access-Control-Allow-Origin', origin)
            self.send_header('Vary', 'Origin')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Referrer-Policy', 'strict-origin-when-cross-origin')
        self.send_header('X-Frame-Options', 'DENY')
        self.send_header('Content-Security-Policy', "default-src 'self'; img-src 'self' data: https:; media-src 'self' https: blob:; connect-src 'self' https:; script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; worker-src 'self' blob:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; frame-src 'self' https://*.themoviedb.org https://*.youtube-nocookie.com https://vidlink.pro https://*.vidsrc.to https://*.vidsrc.me https://*.vidsrc.xyz https://*.vidsrc.pro https://*.vidsrc.cc https://*.vidsrc.in https://*.2embed.cc https://*.2embed.to https://player.autoembed.cc https://*.multiembed.mov https://embed.su https://*.rivestream.app https://*.rive.stream https://*.vidrift.com https://*.vidrift.net https://*.vidrift.in https://*.moviesapi.club; frame-ancestors 'none'; base-uri 'self'; object-src 'none'")
        if self.path.endswith('.json'):
            self.send_header('Cache-Control', 'no-cache, no-store, must-revalidate')
        super().end_headers()

    def _origin_is_same_origin(self, origin):
        try:
            parsed_origin = urllib.parse.urlparse(origin)
            parsed_host = urllib.parse.urlparse(f"{'https' if self.headers.get('X-Forwarded-Proto') == 'https' else 'http'}://{self.headers.get('Host', '')}")
            return (
                parsed_origin.scheme in ('http', 'https')
                and parsed_origin.hostname == parsed_host.hostname
                and parsed_origin.port == parsed_host.port
            )
        except (TypeError, ValueError):
            return False

    def _reject_cross_origin_request(self):
        origin = self.headers.get('Origin')
        if origin and not self._origin_is_same_origin(origin):
            self._send_json({'error': 'Cross-origin requests are not allowed'}, status=403)
            return True
        return False

    def do_OPTIONS(self):
        if self._reject_cross_origin_request():
            return
        self.send_response(200)
        self.end_headers()

    def do_HEAD(self):
        if urllib.parse.urlparse(self.path).path in ('', '/'):
            self.path = '/index.html'
        super().do_HEAD()

    def do_GET(self):
        if self._reject_cross_origin_request():
            return
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        lowered_path = path.lower()
        if lowered_path.startswith('/json/') or lowered_path.startswith('/.git') or lowered_path in ('/.env', '/package.json'):
            self._send_json({'error': 'Not found'}, status=404)
            return

        # Handle API routes
        if path == '/api/image-proxy':
            raw_url = urllib.parse.parse_qs(parsed.query).get('url', [None])[0]
            if not raw_url:
                self._send_json({'error': 'Missing image URL'}, status=400)
                return
            try:
                parsed_url = urllib.parse.urlparse(raw_url)
                if parsed_url.scheme not in ('http', 'https') or parsed_url.hostname not in ('image.tmdb.org', 'www.themoviedb.org'):
                    self._send_json({'error': 'Invalid image URL'}, status=400)
                    return
                from proxy_guard import is_public_url
                if not is_public_url(raw_url):
                    self._send_json({'error': 'Invalid image URL'}, status=400)
                    return
                req = urllib.request.Request(raw_url, headers={
                    'User-Agent': 'Mozilla/5.0',
                    'Accept': 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8'
                })
                with urllib.request.urlopen(req, timeout=15) as resp:
                    image_data = resp.read()
                    if len(image_data) > 20 * 1024 * 1024:
                        self._send_json({'error': 'Image response too large'}, status=413)
                        return
                    content_type = resp.headers.get('Content-Type', 'application/octet-stream')
                    if not content_type.startswith('image/'):
                        self._send_json({'error': 'Upstream did not return an image'}, status=502)
                        return
                    self.send_response(200)
                    self.send_header('Content-Type', content_type)
                    self.send_header('Cache-Control', 'public, max-age=86400')
                    self.send_header('Content-Length', str(len(image_data)))
                    self.end_headers()
                    self.wfile.write(image_data)
                    return
            except urllib.error.HTTPError as error:
                self._send_json({'error': f'Upstream image HTTP {error.code}'}, status=error.code)
                return
            except Exception as error:
                self._send_json({'error': str(error)}, status=502)
                return

        if path == '/favicon.ico':
            favicon_path = os.path.join(BASE_DIR, 'icons', 'shro-192.png')
            if os.path.exists(favicon_path):
                with open(favicon_path, 'rb') as f:
                    data = f.read()
                self.send_response(200)
                self.send_header('Content-Type', 'image/png')
                self.send_header('Cache-Control', 'public, max-age=86400')
                self.send_header('Content-Length', str(len(data)))
                self.end_headers()
                self.wfile.write(data)
            else:
                self._send_json({'error': 'Favicon not found'}, status=404)
            return

        if path == '/api/cinepro-status':
            ready = _is_port_open('127.0.0.1', CINEPRO_PORT, timeout=0.25)
            with _cinepro_lock:
                running = _cinepro_process is not None and _cinepro_process.poll() is None
            self._send_json({
                'ready': ready,
                'starting': bool(_cinepro_managed and running and not ready),
                'managed': _cinepro_managed,
            })
            return

        if path == '/api/tmdb':
            tmdb_endpoint = urllib.parse.parse_qs(parsed.query).get('endpoint', [None])[0]
            api_key = _get_tmdb_api_key()
            if not tmdb_endpoint or not re.fullmatch(r'/(?:movie|tv|search|trending|genre|discover|person|find|configuration|multi)/?[A-Za-z0-9_/?=&.%~-]*', tmdb_endpoint):
                self._send_json({'error': 'Invalid TMDB endpoint'}, status=400)
                return
            if not api_key:
                self._send_json({'error': 'TMDB_API_KEY is not configured'}, status=503)
                return
            try:
                base = 'https://api.themoviedb.org/3'
                separator = '&' if '?' in tmdb_endpoint else '?'
                upstream_url = f"{base}{tmdb_endpoint}"
                if not api_key.startswith('eyJ') or api_key.count('.') != 2:
                    upstream_url = f"{upstream_url}{separator}api_key={urllib.parse.quote(api_key, safe='')}"
                req_headers = {
                    'User-Agent': 'OxidelicStream/1.0',
                    'Accept': 'application/json'
                }
                if api_key.startswith('eyJ') and api_key.count('.') == 2:
                    req_headers['Authorization'] = f'Bearer {api_key}'
                req = urllib.request.Request(upstream_url, headers=req_headers)
                with urllib.request.urlopen(req, timeout=15) as resp:
                    data = resp.read(5 * 1024 * 1024)
                    if len(data) >= 5 * 1024 * 1024:
                        self._send_json({'error': 'TMDB response too large'}, status=413)
                        return
                    self.send_response(getattr(resp, 'status', 200))
                    self.send_header('Content-Type', 'application/json; charset=utf-8')
                    self.send_header('Cache-Control', 'private, max-age=300')
                    self.end_headers()
                    self.wfile.write(data)
                    return
            except urllib.error.HTTPError as error:
                self._send_json({'error': f'Upstream TMDB HTTP {error.code}'}, status=502)
                return
            except Exception:
                self._send_json({'error': 'TMDB upstream unavailable'}, status=502)
                return

        if path == '/api/party/events':
            self._get_party_events(parsed.query)
            return

        if path == '/api/status':
            self._serve_json_file(os.path.join(JSON_DIR, 'app.json'))
            return

        if path == '/api/providers':
            self._serve_json_file(os.path.join(JSON_DIR, 'providers.json'))
            return

        if path == '/api/servers':
            self._serve_json_file(os.path.join(JSON_DIR, 'servers.json'))
            return

        if path == '/api/cookies':
            self._send_json({'error': 'Not found'}, status=404)
            return

        # Embed guard reverse-proxy & HLS/MP4 media proxy
        if path == '/api/embed-proxy':
            from proxy_guard import handle_embed_proxy
            handle_embed_proxy(self, parsed.query)
            return

        if path == '/api/media-proxy':
            from proxy_guard import handle_media_proxy
            handle_media_proxy(self, parsed.query)
            return

        # Simple proxy for CORS-blocked endpoints if needed
        if path.startswith('/api/proxy'):
            self._send_json({'error': 'Not found'}, status=404)
            return

        if path.startswith('/api/'):
            self._send_json({'error': 'Not found'}, status=404)
            return

        # Root defaults to index.html
        if path == '/' or path == '':
            self.path = '/index.html'

        super().do_GET()

    def do_POST(self):
        if self._reject_cross_origin_request():
            return
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == '/api/party/events':
            self._post_party_event()
            return
        self._send_json({'error': 'Not found'}, status=404)

    def _get_party_events(self, query_string):
        query = urllib.parse.parse_qs(query_string)
        room_id = query.get('room', [''])[0]
        try:
            since = int(query.get('since', ['0'])[0])
        except ValueError:
            self._send_json({'error': 'Invalid event cursor'}, status=400)
            return
        if not PARTY_ROOM_ID.fullmatch(room_id) or since < 0:
            self._send_json({'error': 'Invalid room or event cursor'}, status=400)
            return

        with _party_rooms_lock:
            self._expire_party_rooms()
            room = _party_rooms.get(room_id)
            if room is None:
                self._send_json({'events': [], 'playback': None})
                return
            room['updated_at'] = time.time()
            events = [event for event in room['events'] if event['id'] > since]
            playback = room['playback']

        self._send_json({'events': events, 'playback': playback})

    def _post_party_event(self):
        try:
            content_length = int(self.headers.get('Content-Length', '0'))
        except ValueError:
            self._send_json({'error': 'Invalid content length'}, status=400)
            return
        if content_length <= 0 or content_length > 8192:
            self._send_json({'error': 'Event payload must be between 1 and 8192 bytes'}, status=413)
            return
        try:
            payload = json.loads(self.rfile.read(content_length).decode('utf-8'))
        except (UnicodeDecodeError, json.JSONDecodeError):
            self._send_json({'error': 'Invalid JSON payload'}, status=400)
            return
        if not isinstance(payload, dict):
            self._send_json({'error': 'Invalid event payload'}, status=400)
            return

        room_id = payload.get('room')
        event_type = payload.get('type')
        if not isinstance(room_id, str) or not PARTY_ROOM_ID.fullmatch(room_id):
            self._send_json({'error': 'Invalid room ID'}, status=400)
            return

        event = {'type': event_type}
        if event_type == 'chat':
            name = payload.get('name')
            text = payload.get('text')
            if not isinstance(name, str) or not isinstance(text, str):
                self._send_json({'error': 'Chat name and message are required'}, status=400)
                return
            name, text = name.strip()[:32], text.strip()[:500]
            if not name or not text:
                self._send_json({'error': 'Chat name and message cannot be empty'}, status=400)
                return
            event.update({'name': name, 'text': text})
        elif event_type == 'playback':
            action = payload.get('action')
            position = payload.get('position')
            if (action not in ('play', 'pause', 'seek')
                    or isinstance(position, bool) or not isinstance(position, (int, float))):
                self._send_json({'error': 'Invalid playback event'}, status=400)
                return
            if not 0 <= position <= 43200:
                self._send_json({'error': 'Playback position is out of range'}, status=400)
                return
            event.update({'action': action, 'position': position})
            event['sender'] = str(payload.get('sender', ''))[:64]
        elif event_type == 'selection':
            server = payload.get('server')
            season = payload.get('season', 1)
            episode = payload.get('episode', 1)
            language = payload.get('language', 'auto')
            if (not isinstance(server, str) or server not in PARTY_SERVERS
                    or not isinstance(language, str) or len(language) > 12
                    or isinstance(season, bool) or isinstance(episode, bool)
                    or not isinstance(season, int) or not isinstance(episode, int)
                    or not 1 <= season <= 1000 or not 1 <= episode <= 1000):
                self._send_json({'error': 'Invalid player selection'}, status=400)
                return
            event.update({'server': server, 'season': season, 'episode': episode, 'language': language})
            event['sender'] = str(payload.get('sender', ''))[:64]
        else:
            self._send_json({'error': 'Unsupported event type'}, status=400)
            return

        with _party_rooms_lock:
            self._expire_party_rooms()
            room = _party_rooms.setdefault(room_id, {'events': [], 'next_id': 1, 'playback': None, 'updated_at': 0})
            event['id'] = room['next_id']
            room['next_id'] += 1
            room['events'].append(event)
            if event_type == 'playback':
                room['playback'] = event
            if len(room['events']) > PARTY_MAX_EVENTS:
                del room['events'][:-PARTY_MAX_EVENTS]
            room['updated_at'] = time.time()

        self._send_json({'ok': True, 'id': event['id']}, status=201)

    @staticmethod
    def _expire_party_rooms():
        cutoff = time.time() - PARTY_ROOM_TTL
        expired = [room_id for room_id, room in _party_rooms.items() if room['updated_at'] < cutoff]
        for room_id in expired:
            del _party_rooms[room_id]

    def _serve_json_file(self, file_path):
        if not os.path.exists(file_path):
            self._send_json({'error': f'File not found: {os.path.basename(file_path)}'}, status=404)
            return
        try:
            with open(file_path, 'r', encoding='utf-8') as f:
                data = json.load(f)
            self._send_json(data)
        except Exception as e:
            self._send_json({'error': str(e)}, status=500)

    def send_head(self):
        requested_path = os.path.realpath(super().translate_path(self.path))
        root_path = os.path.realpath(BASE_DIR)
        try:
            if os.path.commonpath((root_path, requested_path)) != root_path:
                self.send_error(404, "File not found")
                return None
        except ValueError:
            self.send_error(404, "File not found")
            return None

        relative_path = os.path.relpath(requested_path, root_path)
        path_parts = relative_path.split(os.sep)
        if (
            any(part.startswith(".") or part.lower() in PRIVATE_STATIC_DIRS for part in path_parts)
            or os.path.splitext(requested_path)[1].lower() in PRIVATE_STATIC_EXTENSIONS
        ):
            self.send_error(404, "File not found")
            return None
        return super().send_head()

    def list_directory(self, path):
        self.send_error(404, "Directory listing is disabled")
        return None

    def _send_json(self, payload, status=200):
        body = json.dumps(payload, indent=2).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

def run(port=PORT):
    cinepro_started = start_cinepro_backend()
    server_address = (HOST, port)
    httpd = ThreadingHTTPServer(server_address, ScreenScapeHandler)
    print("==================================================")
    print("OxidelicStream Web Player is running!")
    print(f"Listening on:     http://{HOST}:{port}")
    if cinepro_started:
        print("CinePro Core API: available locally")
    print("==================================================")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping OxidelicStream server...")
    finally:
        httpd.server_close()
        stop_cinepro_backend()

if __name__ == '__main__':
    port = PORT
    if len(sys.argv) > 1:
        try:
            port = int(sys.argv[1])
        except ValueError:
            pass
    run(port)
