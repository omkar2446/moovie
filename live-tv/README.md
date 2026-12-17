# SHRO Live TV

The SHRO Live TV page is India-only. Its bundled catalog includes open,
non-adult Indian channels with a matching secure stream URL from
`iptv-master/streams/in.m3u`, joined to metadata from
`iptv-master/database-master/data`. Channels without a listed stream are
omitted because the database does not provide playable URLs for them.

Regenerate the bundled catalog from the repository root with:

```powershell
python live-tv\build_india_catalog.py
```

The generated `live-tv/india-channels.json` is fetched locally by the page, so
the app does not depend on cross-origin playlist access to load its guide.

Live TV also loads the compressed local EPG data from `tv-guide/guide-data.json.gz`.
Current and next programmes, plus a channel-specific TV Guide link, are shown
only when an exact normalized channel-name match is available. The TV Guide link
opens the full schedule filtered to that channel. Regenerate the EPG data with
`python tv-guide\build_epg_data.py`.

## Run locally

From the project root, run `python server.py` and open
`http://localhost:3000/live-tv/`. The page fetches its channel list and cannot
load it when opened directly as a `file://` URL.

Playback uses HLS.js for HLS streams and native browser playback where
available. Streams are requested directly from their listed hosts; the site
does not proxy streams or bypass host restrictions. Streams may be offline,
region-restricted, or unsupported by a browser. Check local laws and the
broadcasters' viewing terms. Low bandwidth mode is enabled by default and
limits adaptive HLS playback to 360p or lower when that rendition is available.
Disable it to let HLS.js choose any quality. Fixed-quality and native-browser
streams cannot be reduced by this setting.

The app is adapted from Indian-IPTV-App-master and is distributed under the
included MIT license. Channel data and stream links come from IPTV-org.
