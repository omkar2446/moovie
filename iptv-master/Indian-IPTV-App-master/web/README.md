# Indian TV channel browser

This static site loads the public India playlist from
`https://iptv-org.github.io/iptv/countries/in.m3u` and lets visitors browse
channels and try supported streams in the page's video player.

## Run locally

Serve this directory over HTTP (the page fetches the playlist and cannot be
opened directly as a `file://` URL):

```sh
python -m http.server 8000 --directory web
```

Then open `http://localhost:8000`.

Playback uses HLS.js for HLS streams and falls back to native browser playback
where available. Streams are requested directly from their listed hosts.
Some may be offline, region-restricted, or blocked from browser playback by
their hosts' policies. This site does not proxy streams or work around those
restrictions. Check local laws and broadcasters' viewing terms.

Sony SAB is provided as an official SonyLIV link rather than an embedded
third-party stream. Select it in the guide, then use the SonyLIV link in the
player panel; the official service may require sign-in.
