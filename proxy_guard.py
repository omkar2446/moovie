"""
Ad & Popup Blocking Proxy Module for Movie Streaming App.

Provides:
  1. EMBED_GUARD (/api/embed-proxy): Reverse-proxies third-party embed HTML
     and injects an inline guard script that blocks window.open pop-ups,
     cross-origin target="_blank" redirects, and ad/tracker requests.
  2. HLS_PROXY (/api/media-proxy): Streams raw .m3u8 / .mp4 media with
     Range/206 support and rewrites HLS manifests + key/map/media URIs.
"""

import base64
import ipaddress
import json
import re
import socket
import urllib.error
import urllib.parse
import urllib.request
from typing import Dict, Optional, Set

# ---------------------------------------------------------------------------
# Configuration: Add or remove allowed embed domains & header allowlists here
# ---------------------------------------------------------------------------

EMBED_ALLOWED_HOSTS: Set[str] = {
    "vidlink.pro",
    "vidsrc.to",
    "vidsrc.me",
    "vidsrc.xyz",
    "vidsrc.pro",
    "vidsrc.cc",
    "vidsrc.in",
    "2embed.cc",
    "2embed.to",
    "autoembed.co",
    "multiembed.mov",
    "vidrift.com",
    "vidrift.net",
    "vidrift.in",
    "moviesapi.club",
    "embed.su",
    "rive.stream",
    "rivestream.app",
}

ALLOWED_MEDIA_HEADERS: Set[str] = {"referer", "origin", "user-agent"}
MAX_MEDIA_BYTES = 256 * 1024 * 1024
MAX_MANIFEST_BYTES = 4 * 1024 * 1024

STRIPPED_RESPONSE_HEADERS: Set[str] = {
    "content-security-policy",
    "content-security-policy-report-only",
    "x-frame-options",
    "content-encoding",
    "content-length",
    "transfer-encoding",
}

DEFAULT_USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)

# Inline guard script injected at the top of <head> in /api/embed-proxy
EMBED_GUARD_SCRIPT = """<script data-embed-guard="1">
(function () {
  "use strict";
  // 1. Neutralize window.open with a harmless mock window object
  var mockWin = {
    closed: false,
    focus: function () {},
    blur: function () {},
    close: function () { this.closed = true; },
    postMessage: function () {},
    location: { href: "about:blank", assign: function () {}, replace: function () {} }
  };
  try {
    Object.defineProperty(window, "open", {
      value: function () { return mockWin; },
      writable: false,
      configurable: false
    });
  } catch (e) {
    window.open = function () { return mockWin; };
  }

  // 2. Block cross-origin target="_blank" and top-level hijacks on click
  document.addEventListener("click", function (ev) {
    var el = ev.target;
    while (el && el !== document) {
      if (el.tagName === "A" && el.href) {
        var isBlank = (el.target || "").toLowerCase() === "_blank";
        var isCrossOrigin = false;
        try {
          isCrossOrigin = new URL(el.href, location.href).origin !== location.origin;
        } catch (err) {}
        if (isBlank || isCrossOrigin) {
          ev.preventDefault();
          ev.stopPropagation();
          ev.stopImmediatePropagation();
          return false;
        }
      }
      el = el.parentElement;
    }
  }, true);

  // 3. Filter known ad/popup/tracker requests in fetch & XMLHttpRequest
  var AD_PATTERN = /(doubleclick\\.net|googlesyndication|adservice|popads|popcash|propellerads|adsterra|juicyads|exoclick|trafficjunky|onclickalgo|acscdn|monetag|hilltopads|clickadu|realsrv|track\\.ad|\\/ads\\/|\\/popup)/i;

  if (window.fetch) {
    var origFetch = window.fetch;
    window.fetch = function (input, init) {
      var url = typeof input === "string" ? input : (input && input.url) || "";
      if (AD_PATTERN.test(url)) {
        return Promise.reject(new Error("Blocked by embed guard"));
      }
      return origFetch.apply(this, arguments);
    };
  }

  if (window.XMLHttpRequest) {
    var origOpen = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (method, url) {
      if (typeof url === "string" && AD_PATTERN.test(url)) {
        this._blockedByGuard = true;
      }
      return origOpen.apply(this, arguments);
    };
    var origSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.send = function () {
      if (this._blockedByGuard) {
        try { this.abort(); } catch (e) {}
        return;
      }
      return origSend.apply(this, arguments);
    };
  }
})();
</script>"""


def is_allowed_embed_url(raw_url: str) -> bool:
    """Validate that the URL is http(s) and its host is in EMBED_ALLOWED_HOSTS."""
    try:
        parsed = urllib.parse.urlparse(raw_url)
    except Exception:
        return False
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        return False
    host = parsed.hostname.lower()
    return any(host == allowed or host.endswith("." + allowed) for allowed in EMBED_ALLOWED_HOSTS)


def is_public_url(raw_url: str) -> bool:
    """Require HTTPS/HTTP and reject local, private, link-local, and non-IP targets."""
    try:
        parsed = urllib.parse.urlparse(raw_url)
        if parsed.scheme not in ("http", "https") or not parsed.hostname:
            return False
        for info in socket.getaddrinfo(parsed.hostname, parsed.port or (443 if parsed.scheme == "https" else 80), type=socket.SOCK_STREAM):
            address = ipaddress.ip_address(info[4][0].split("%", 1)[0])
            if address.is_private or address.is_loopback or address.is_link_local or address.is_reserved or address.is_multicast:
                return False
        return True
    except (OSError, TypeError, ValueError):
        return False


def _decode_media_headers(encoded: Optional[str]) -> Dict[str, str]:
    """Decode base64url-encoded JSON headers through ALLOWED_MEDIA_HEADERS."""
    if not encoded:
        return {}
    try:
        padded = encoded + "=" * (-len(encoded) % 4)
        raw = base64.urlsafe_b64decode(padded.encode("ascii")).decode("utf-8")
        data = json.loads(raw)
        if not isinstance(data, dict):
            return {}
        return {
            k.lower(): str(v)
            for k, v in data.items()
            if isinstance(k, str) and k.lower() in ALLOWED_MEDIA_HEADERS and v is not None
        }
    except Exception:
        return {}


def _inject_guard_script(html: str, base_url: str) -> str:
    """Inject <base> (if missing) and EMBED_GUARD_SCRIPT at the top of <head>."""
    base_tag = f'<base href="{base_url}">' if "<base " not in html.lower() else ""
    injection = f"{base_tag}{EMBED_GUARD_SCRIPT}"
    head_match = re.search(r"<head[^>]*>", html, flags=re.IGNORECASE)
    if head_match:
        idx = head_match.end()
        return html[:idx] + "\n" + injection + "\n" + html[idx:]
    return injection + "\n" + html


def handle_embed_proxy(handler, query_string: str) -> None:
    """Handle GET /api/embed-proxy?url=<encoded_url>."""
    query = urllib.parse.parse_qs(query_string)
    target_url = query.get("url", [None])[0]
    if not target_url or not is_allowed_embed_url(target_url):
        handler._send_json({"error": "Invalid or disallowed embed URL"}, status=400)
        return

    parsed = urllib.parse.urlparse(target_url)
    referer = f"{parsed.scheme}://{parsed.netloc}/"
    req = urllib.request.Request(
        target_url,
        headers={
            "User-Agent": DEFAULT_USER_AGENT,
            "Referer": referer,
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        },
    )

    try:
        with urllib.request.urlopen(req, timeout=12) as resp:
            status = getattr(resp, "status", 200)
            content_type = resp.headers.get("Content-Type", "text/html; charset=utf-8")
            raw_bytes = resp.read()
            if "html" in content_type.lower():
                html = raw_bytes.decode("utf-8", errors="replace")
                html = _inject_guard_script(html, target_url)
                out_bytes = html.encode("utf-8")
            else:
                out_bytes = raw_bytes

            handler.send_response(status)
            handler.send_header("Content-Type", content_type)
            handler.end_headers()
            handler.wfile.write(out_bytes)
    except urllib.error.HTTPError as e:
        handler.send_response(e.code)
        handler.send_header("Content-Type", "application/json")
        handler.end_headers()
        handler.wfile.write(json.dumps({"error": f"Upstream HTTP {e.code}"}).encode("utf-8"))
    except Exception as e:
        handler._send_json({"error": str(e)}, status=502)


def _rewrite_m3u8(manifest: str, base_url: str, headers_param: Optional[str]) -> str:
    """Rewrite HLS segment/playlist lines and URI="..." attributes to /api/media-proxy."""
    def make_proxy_url(raw_uri: str) -> str:
        abs_url = urllib.parse.urljoin(base_url, raw_uri.strip())
        qs = urllib.parse.urlencode({"url": abs_url})
        if headers_param:
            qs += "&" + urllib.parse.urlencode({"headers": headers_param})
        return f"/api/media-proxy?{qs}"

    uri_attr_re = re.compile(r'URI="([^"]+)"', flags=re.IGNORECASE)
    out_lines = []
    for line in manifest.splitlines():
        stripped = line.strip()
        if not stripped:
            out_lines.append(line)
        elif stripped.startswith("#"):
            if stripped.upper().startswith(("#EXT-X-KEY", "#EXT-X-MAP", "#EXT-X-MEDIA")):
                line = uri_attr_re.sub(lambda m: f'URI="{make_proxy_url(m.group(1))}"', line)
            out_lines.append(line)
        else:
            out_lines.append(make_proxy_url(stripped))
    return "\n".join(out_lines)


def handle_media_proxy(handler, query_string: str) -> None:
    """Handle GET /api/media-proxy?url=<encoded_url>&headers=<base64url>."""
    query = urllib.parse.parse_qs(query_string)
    target_url = query.get("url", [None])[0]
    headers_param = query.get("headers", [None])[0]

    if not target_url:
        handler._send_json({"error": "Missing url parameter"}, status=400)
        return
    parsed = urllib.parse.urlparse(target_url)
    if not is_public_url(target_url):
        handler._send_json({"error": "Invalid media URL"}, status=400)
        return

    req_headers: Dict[str, str] = {"User-Agent": DEFAULT_USER_AGENT}
    req_headers.update(_decode_media_headers(headers_param))

    client_range = handler.headers.get("Range")
    if client_range:
        req_headers["Range"] = client_range

    req = urllib.request.Request(target_url, headers=req_headers)

    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            status = getattr(resp, "status", 200)
            content_type = resp.headers.get("Content-Type", "application/octet-stream")
            is_m3u8 = (
                ".m3u8" in parsed.path.lower()
                or "mpegurl" in content_type.lower()
            )

            if is_m3u8:
                manifest = resp.read().decode("utf-8", errors="replace")
                rewritten = _rewrite_m3u8(manifest, target_url, headers_param).encode("utf-8")
                handler.send_response(200)
                handler.send_header("Content-Type", "application/vnd.apple.mpegurl")
                handler.end_headers()
                handler.wfile.write(rewritten)
                return

            handler.send_response(status)
            handler.send_header("Content-Type", content_type)
            for passthrough in ("Content-Range", "Accept-Ranges"):
                val = resp.headers.get(passthrough)
                if val:
                    handler.send_header(passthrough, val)
            handler.end_headers()

            while True:
                chunk = resp.read(65536)
                if not chunk:
                    break
                handler.wfile.write(chunk)
    except urllib.error.HTTPError as e:
        handler.send_response(e.code)
        handler.send_header("Content-Type", "application/json")
        handler.end_headers()
        handler.wfile.write(json.dumps({"error": f"Upstream HTTP {e.code}"}).encode("utf-8"))
    except Exception as e:
        handler._send_json({"error": str(e)}, status=502)
