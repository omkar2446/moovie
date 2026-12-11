"""
Test all 13 streaming server endpoints to verify they respond.
Uses TMDB ID 693134 (Dune: Part Two) and IMDb ID tt15239678 as test targets.
"""
import urllib.request
import urllib.error
import ssl
import json
import time

# Disable SSL verification for testing
ctx = ssl.create_default_context()
ctx.check_hostname = False
ctx.verify_mode = ssl.CERT_NONE

TEST_TMDB_ID = "693134"
TEST_IMDB_ID = "tt15239678"

servers = [
    {
        "name": "vidlink",
        "label": "Vidlink Pro",
        "url": f"https://vidlink.pro/movie/{TEST_TMDB_ID}?primaryColor=e63946&autoplay=true"
    },
    {
        "name": "rive",
        "label": "Rive Stream",
        "url": f"https://watch.rivestream.app/embed?tmdb={TEST_TMDB_ID}"
    },
    {
        "name": "vidsrc-pro",
        "label": "VidSrc Pro",
        "url": f"https://vidsrc.pro/embed/movie/{TEST_TMDB_ID}"
    },
    {
        "name": "vidsrc-icu",
        "label": "VidSrc ICU",
        "url": f"https://vidsrc.icu/embed/movie/{TEST_TMDB_ID}"
    },
    {
        "name": "vidsrc-cc",
        "label": "VidSrc v2",
        "url": f"https://vidsrc.cc/v2/embed/movie/{TEST_IMDB_ID}?autoPlay=true"
    },
    {
        "name": "vidsrc-xyz",
        "label": "VidSrc XYZ",
        "url": f"https://vidsrc.xyz/embed/movie?imdb={TEST_IMDB_ID}"
    },
    {
        "name": "screenscape",
        "label": "Scape (Nxsha)",
        "url": f"https://nxsha.screenscape.me/embed/movie/{TEST_TMDB_ID}"
    },
    {
        "name": "smashystream",
        "label": "SmashyStream",
        "url": f"https://player.smashy.stream/movie/{TEST_TMDB_ID}"
    },
    {
        "name": "autoembed",
        "label": "AutoEmbed",
        "url": f"https://player.autoembed.cc/embed/movie/{TEST_TMDB_ID}"
    },
    {
        "name": "multiembed",
        "label": "MultiEmbed",
        "url": f"https://multiembed.mov/?video_id={TEST_TMDB_ID}&tmdb=1"
    },
    {
        "name": "embedsu",
        "label": "Embed.su",
        "url": f"https://embed.su/embed/movie/{TEST_TMDB_ID}"
    },
    {
        "name": "2embed",
        "label": "2Embed",
        "url": f"https://www.2embed.cc/embed/{TEST_TMDB_ID}"
    },
    {
        "name": "moviesapi",
        "label": "MoviesAPI",
        "url": f"https://moviesapi.club/movie/{TEST_TMDB_ID}"
    },
]

results = []

print("=" * 70)
print(f"  STREAMING SERVER HEALTH CHECK")
print(f"  Test Movie: Dune Part Two (TMDB: {TEST_TMDB_ID} / IMDb: {TEST_IMDB_ID})")
print("=" * 70)

for srv in servers:
    name = srv["name"]
    label = srv["label"]
    url = srv["url"]
    
    print(f"\nTesting [{name}] {label}...")
    print(f"  URL: {url}")
    
    start = time.time()
    try:
        req = urllib.request.Request(
            url,
            headers={
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
                "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                "Accept-Language": "en-US,en;q=0.5",
                "Referer": "https://oxidelicstream.com/"
            }
        )
        resp = urllib.request.urlopen(req, timeout=12, context=ctx)
        elapsed = time.time() - start
        status = resp.getcode()
        body = resp.read(8000).decode("utf-8", errors="replace")
        content_len = len(body)
        
        # Check if it's a real player page (has iframe, video, script, or player-related content)
        has_player_content = any(kw in body.lower() for kw in [
            "<iframe", "<video", "player", "stream", "embed", "source", 
            "hls", "m3u8", "mediasource", "jwplayer", "plyr", "vidstack",
            "react", "vue", "angular", "script", "<html", "<!doctype"
        ])
        
        # Check for error/block pages
        is_blocked = any(kw in body.lower() for kw in [
            "403 forbidden", "404 not found", "access denied", "blocked",
            "cloudflare", "just a moment", "checking your browser",
            "attention required", "sorry, you have been blocked"
        ])
        
        if status == 200 and has_player_content and not is_blocked:
            result = "WORKING"
            emoji = "✅"
        elif status == 200 and is_blocked:
            result = "BLOCKED (Cloudflare/WAF)"
            emoji = "🛡️"
        elif status == 200:
            result = "RESPONDED (but unclear content)"
            emoji = "⚠️"
        else:
            result = f"HTTP {status}"
            emoji = "❌"
            
        print(f"  {emoji} Status: {status} | {result} | {elapsed:.2f}s | Body: {content_len} chars")
        
        # Show a snippet of key content
        if "cloudflare" in body.lower() or "just a moment" in body.lower():
            print(f"  ⚠️  Cloudflare challenge page detected")
        
        results.append({
            "name": name,
            "label": label,
            "status": status,
            "result": result,
            "working": result == "WORKING",
            "time_ms": round(elapsed * 1000),
            "url": url
        })
        
    except urllib.error.HTTPError as e:
        elapsed = time.time() - start
        print(f"  ❌ HTTP Error: {e.code} {e.reason} | {elapsed:.2f}s")
        results.append({
            "name": name,
            "label": label,
            "status": e.code,
            "result": f"HTTP {e.code} {e.reason}",
            "working": False,
            "time_ms": round(elapsed * 1000),
            "url": url
        })
    except urllib.error.URLError as e:
        elapsed = time.time() - start
        print(f"  ❌ URL Error: {e.reason} | {elapsed:.2f}s")
        results.append({
            "name": name,
            "label": label,
            "status": 0,
            "result": f"Connection Error: {e.reason}",
            "working": False,
            "time_ms": round(elapsed * 1000),
            "url": url
        })
    except Exception as e:
        elapsed = time.time() - start
        print(f"  ❌ Error: {str(e)} | {elapsed:.2f}s")
        results.append({
            "name": name,
            "label": label,
            "status": 0,
            "result": f"Error: {str(e)}",
            "working": False,
            "time_ms": round(elapsed * 1000),
            "url": url
        })

print("\n" + "=" * 70)
print("  RESULTS SUMMARY")
print("=" * 70)

working = [r for r in results if r["working"]]
failed = [r for r in results if not r["working"]]

print(f"\n  ✅ WORKING ({len(working)}):")
for r in working:
    print(f"     {r['name']:16} | {r['label']:16} | {r['time_ms']}ms")

print(f"\n  ❌ FAILED ({len(failed)}):")
for r in failed:
    print(f"     {r['name']:16} | {r['label']:16} | {r['result']}")

# Save results to JSON
with open("server_test_results.json", "w", encoding="utf-8") as f:
    json.dump(results, f, indent=2)
    
print(f"\nResults saved to server_test_results.json")
print("=" * 70)
