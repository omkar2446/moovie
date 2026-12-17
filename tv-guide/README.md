# SHRO TV Guide

This page reads the aggregate XMLTV schedule in `iptv-master/tvepg-main/epg.xml.gz`.
The generated browser data is compressed JSON so the page can load it without parsing
the full XML document in the browser. Times are displayed in India Standard Time.

Regenerate the page data from the repository root with:

```powershell
python tv-guide\build_epg_data.py
```

The generator optionally enriches matching JioTV channel entries with metadata from
`iptv-master/tvepg-main/jiotv/jiodata.json`. It does not create stream URLs or imply
that a schedule entry can be watched live. Channels without programme records are
not included. The source data is licensed under GPL-3.0; see [LICENSE](./LICENSE).

Live TV links to this page with `?channel=<xmltv-id>` so a matching channel's
schedule opens prefiltered.
