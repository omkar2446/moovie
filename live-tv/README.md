# SHRO Live TV

The SHRO Live TV page is integrated into the SHRO website and loads the
public India playlist published by IPTV-org:
`https://iptv-org.github.io/iptv/countries/in.m3u`.

## Run locally

From the project root, start the site's HTTP server and open
`http://localhost:8000/live-tv/`. The page fetches its channel list and cannot
load it when opened directly as a `file://` URL.

Playback uses HLS.js for HLS streams and native browser playback where
available. Streams are requested directly from their listed hosts; the site
does not proxy streams or bypass host restrictions. Streams may be offline,
region-restricted, or unsupported by a browser. Check local laws and the
broadcasters' viewing terms.

The app is adapted from Indian-IPTV-App-master and is distributed under the
included MIT license. Channel data and stream links come from IPTV-org.
