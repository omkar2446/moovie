#!/usr/bin/env python3
"""Convert the local XMLTV schedule into a compact browser-ready gzip JSON file."""

from __future__ import annotations

import argparse
import gzip
import html
import json
import sys
import xml.etree.ElementTree as ET
from datetime import datetime
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit


ROOT = Path(__file__).resolve().parents[1]
DEFAULT_SOURCE = ROOT / "iptv-master" / "tvepg-main" / "epg.xml.gz"
DEFAULT_JIO_DATA = ROOT / "iptv-master" / "tvepg-main" / "jiotv" / "jiodata.json"
DEFAULT_OUTPUT = Path(__file__).resolve().parent / "guide-data.json.gz"


def clean_text(value: str | None) -> str:
    return " ".join(html.unescape(value or "").split())


def parse_timestamp(value: str | None) -> int | None:
    if not value:
        return None
    try:
        return int(datetime.strptime(value.strip(), "%Y%m%d%H%M%S %z").timestamp())
    except ValueError:
        try:
            return int(datetime.strptime(value.strip(), "%Y%m%d%H%M%S%z").timestamp())
        except ValueError:
            return None


def is_http_url(value: str | None) -> bool:
    return urlsplit(value or "").scheme.lower() in {"http", "https"}


def load_jio_metadata(path: Path | None) -> dict[str, dict[str, Any]]:
    if path is None or not path.is_file():
        return {}
    records = json.loads(path.read_text(encoding="utf-8"))
    return {
        str(record["channel_id"]): record
        for record in records
        if isinstance(record, dict) and record.get("channel_id") is not None
    }


def parse_xmltv(
    source: Path,
    jio_metadata_path: Path | None = None,
) -> tuple[dict[str, Any], int]:
    channels: dict[str, dict[str, Any]] = {}
    programmes: dict[str, list[dict[str, Any]]] = {}
    skipped_programmes = 0
    jio_metadata = load_jio_metadata(jio_metadata_path)
    stack: list[ET.Element] = []

    with gzip.open(source, "rb") as xml_file:
        for event, element in ET.iterparse(xml_file, events=("start", "end")):
            if event == "start":
                stack.append(element)
                continue

            if element.tag == "channel":
                channel_id = element.get("id", "").strip()
                name = clean_text(element.findtext("display-name"))
                icon_node = element.find("icon")
                icon = icon_node.get("src", "").strip() if icon_node is not None else ""
                channel = {
                    "id": channel_id,
                    "name": name or channel_id,
                    "icon": icon if is_http_url(icon) else "",
                    "category": "",
                    "language": "",
                }

                metadata = jio_metadata.get(channel_id)
                if metadata and clean_text(metadata.get("channel_name")) == channel["name"]:
                    if not channel["icon"] and is_http_url(metadata.get("logoUrl")):
                        channel["icon"] = metadata["logoUrl"]
                    channel["category"] = clean_text(metadata.get("channelCategoryId"))
                    channel["language"] = clean_text(metadata.get("channelLanguageId"))
                channels[channel_id] = channel
                programmes.setdefault(channel_id, [])
                if len(stack) > 1:
                    stack[-2].remove(element)
                element.clear()

            elif element.tag == "programme":
                channel_id = element.get("channel", "").strip()
                title = clean_text(element.findtext("title"))
                start = parse_timestamp(element.get("start"))
                stop = parse_timestamp(element.get("stop"))
                if channel_id and title and start is not None and stop is not None and stop > start:
                    categories = [
                        clean_text(node.text)
                        for node in element.findall("category")
                        if clean_text(node.text)
                    ]
                    programmes.setdefault(channel_id, []).append(
                        {
                            "start": start,
                            "stop": stop,
                            "title": title,
                            "description": clean_text(element.findtext("desc")),
                            "category": " · ".join(categories),
                        }
                    )
                else:
                    skipped_programmes += 1
                if len(stack) > 1:
                    stack[-2].remove(element)
                element.clear()

            stack.pop()

    output_channels = []
    for channel_id, channel in channels.items():
        schedule = programmes.get(channel_id, [])
        if not schedule:
            continue
        schedule.sort(key=lambda item: (item["start"], item["stop"]))
        channel["programmes"] = schedule
        output_channels.append(channel)

    output_channels.sort(key=lambda item: (item["name"].casefold(), item["id"]))
    programme_count = sum(len(channel["programmes"]) for channel in output_channels)
    return {
        "timezone": "Asia/Kolkata",
        "channels": output_channels,
        "programmeCount": programme_count,
    }, skipped_programmes


def write_catalog(catalog: dict[str, Any], output: Path) -> None:
    output.parent.mkdir(parents=True, exist_ok=True)
    with output.open("wb") as raw_file:
        with gzip.GzipFile(fileobj=raw_file, mode="wb", mtime=0, compresslevel=9) as zipped:
            zipped.write(
                json.dumps(catalog, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
            )


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=DEFAULT_SOURCE)
    parser.add_argument("--jio-data", type=Path, default=DEFAULT_JIO_DATA)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    args = parser.parse_args()

    if not args.source.is_file():
        parser.error("XMLTV source file was not found: {}".format(args.source))

    catalog, skipped = parse_xmltv(args.source, args.jio_data)
    if not catalog["channels"]:
        print("No channels with usable programme data were found.", file=sys.stderr)
        return 1

    write_catalog(catalog, args.output)
    print(
        "Wrote {} channels and {} programmes to {}{}".format(
            len(catalog["channels"]),
            catalog["programmeCount"],
            args.output,
            " (skipped {} invalid programme records)".format(skipped) if skipped else "",
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
