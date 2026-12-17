import argparse
import csv
import json
import re
from pathlib import Path
from urllib.parse import urlparse


ROOT = Path(__file__).resolve().parents[1]
DEFAULT_DATA_DIR = ROOT / "iptv-master" / "database-master" / "data"
DEFAULT_PLAYLIST = ROOT / "iptv-master" / "streams" / "in.m3u"
DEFAULT_OUTPUT = Path(__file__).with_name("india-channels.json")
ATTRIBUTES = re.compile(r'([\w-]+)="([^"]*)"')
QUALITY = re.compile(r"(\d{3,4})[pi]", re.IGNORECASE)


def read_csv(path):
    with path.open(encoding="utf-8-sig", newline="") as source:
        return list(csv.DictReader(source))


def first_comma_outside_quotes(line):
    in_quotes = False
    for index, character in enumerate(line):
        if character == '"':
            in_quotes = not in_quotes
        elif character == "," and not in_quotes:
            return index
    return -1


def category_label(value):
    labels = {
        "auto": "Auto",
        "documentary": "Documentary",
        "education": "Education",
        "entertainment": "Entertainment",
        "family": "Family",
        "kids": "Kids",
        "legislative": "Legislative",
        "lifestyle": "Lifestyle",
        "movies": "Movies",
        "music": "Music",
        "news": "News",
        "religious": "Religious",
        "science": "Science",
        "series": "Series",
        "sports": "Sports",
        "travel": "Travel",
        "weather": "Weather",
    }
    return " / ".join(
        labels.get(item.strip().lower(), item.strip().replace("_", " ").title())
        for item in value.split(";")
        if item.strip()
    ) or "Other"


def secure_url(value):
    parsed = urlparse(value)
    return value if parsed.scheme == "https" and parsed.netloc else ""


def build_catalog(data_dir, playlist_path):
    channel_rows = read_csv(data_dir / "channels.csv")
    channels = {
        row["id"]: row
        for row in channel_rows
        if row["country"] == "IN" and not row["closed"] and row["is_nsfw"] != "TRUE"
    }
    feeds = {
        (row["channel"], row["id"]): row
        for row in read_csv(data_dir / "feeds.csv")
    }

    logos = {}
    for row in read_csv(data_dir / "logos.csv"):
        if (
            row["channel"] in channels
            and row["in_use"] == "TRUE"
            and secure_url(row["url"])
        ):
            logos.setdefault(row["channel"], row["url"])

    candidates = {}
    pending = None
    with playlist_path.open(encoding="utf-8-sig") as source:
        for raw_line in source:
            line = raw_line.strip()
            if line.startswith("#EXTINF:"):
                separator = first_comma_outside_quotes(line)
                if separator < 0:
                    pending = None
                    continue
                metadata = line[line.index(":") + 1 : separator]
                attributes = dict(ATTRIBUTES.findall(metadata))
                pending = (attributes, line[separator + 1 :].strip())
                continue

            if not pending or not line or line.startswith("#"):
                continue

            attributes, title = pending
            pending = None
            stream_url = urlparse(line)
            channel_id, separator, feed_id = attributes.get("tvg-id", "").partition("@")
            channel = channels.get(channel_id)
            feed = feeds.get((channel_id, feed_id)) if separator else None
            if (
                not channel
                or not feed
                or stream_url.scheme != "https"
                or not stream_url.netloc
                or not title
            ):
                continue

            candidates.setdefault(channel_id, []).append(
                {
                    "logo": secure_url(attributes.get("tvg-logo", "")) or logos.get(channel_id, ""),
                    "url": line,
                    "format": feed["format"],
                    "languages": feed["languages"],
                    "isMain": feed["is_main"] == "TRUE",
                    "quality": max(
                        (int(value) for value in QUALITY.findall(title + " " + feed["format"])),
                        default=0,
                    ),
                }
            )

    catalog = []
    for channel_id, entries in candidates.items():
        entries.sort(key=lambda entry: (entry["isMain"], entry["quality"]), reverse=True)
        best = entries[0]
        channel = channels[channel_id]
        catalog.append(
            {
                "id": channel_id,
                "title": channel["name"],
                "country": "IN",
                "category": category_label(channel["categories"]),
                "logo": best["logo"] or logos.get(channel_id, ""),
                "url": best["url"],
                "format": best["format"],
                "languages": best["languages"],
            }
        )
    return sorted(catalog, key=lambda channel: channel["title"].casefold())


def main():
    parser = argparse.ArgumentParser(description="Build SHRO's India-only TV catalog.")
    parser.add_argument("--data-dir", type=Path, default=DEFAULT_DATA_DIR)
    parser.add_argument("--playlist", type=Path, default=DEFAULT_PLAYLIST)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    args = parser.parse_args()

    catalog = build_catalog(args.data_dir, args.playlist)
    if not catalog:
        parser.error("No playable Indian channels matched the database and India playlist.")

    args.output.write_text(
        json.dumps({"country": "IN", "channels": catalog}, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"Wrote {len(catalog)} Indian channels to {args.output}")


if __name__ == "__main__":
    main()
