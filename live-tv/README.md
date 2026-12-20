# SHRO Live TV

The SHRO Live TV page is India-only. Its bundled catalog includes open,
non-adult Indian channels with a matching secure stream URL from
`iptv-master/streams/in.m3u`, joined to metadata from
`iptv-master/database-master/data`. Channels without a listed stream are
omitted because the database does not provide playable URLs for them.

The page loads this bundled catalog first, avoiding a dependency on a remote
playlist request to display channels. If the local catalog cannot be loaded,
it falls back to the public India playlist. Regenerate the bundled catalog
from the repository root with:

```powershell
python live-tv\build_india_catalog.py
```

The generated `live-tv/india-channels.json` is fetched locally by the page, so
normal channel browsing does not depend on cross-origin playlist access.

Live TV loads the compressed local EPG data from `tv-guide/guide-data.json.gz`
and joins schedules to playable channels by normalized channel name (the two
source catalogs use different IDs). The integrated 30-minute grid supports
date selection, time-window navigation, channel/programme search, favorites,
recent channels, programme details, and local reminders. Current/next details
are shown when the EPG contains a listing for the selected channel. If the
latest bundled schedule is older than today, the guide labels it as out of date
and opens on its latest available date instead of presenting it as live.
Regenerate the EPG data with `python tv-guide\build_epg_data.py`.

## Run locally

From the project root, run `python server.py` and open
`http://localhost:3000/live-tv/`. The page fetches its channel list and cannot
load it when opened directly as a `file://` URL.

Playback uses HLS.js for HLS streams and native browser playback where
available. HTTP streams use the same-origin `/api/media-proxy` route so browser
CSP and mixed-content rules do not block playback; HTTPS streams continue to
load directly. The proxy does not bypass host access restrictions. HTTP stream
playback therefore requires the project server (`python server.py`) or another
host that implements the same API route. Streams may be offline,
region-restricted, or unsupported by a browser. Check local laws and the
broadcasters' viewing terms. Low bandwidth mode is enabled by default and
limits adaptive HLS playback to 360p or lower when that rendition is available.
Disable it to let HLS.js choose any quality. Fixed-quality and native-browser
streams cannot be reduced by this setting.

The app is adapted from Indian-IPTV-App-master and is distributed under the
included MIT license. Channel data and stream links come from IPTV-org.
