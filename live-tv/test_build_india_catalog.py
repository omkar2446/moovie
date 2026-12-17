import csv
import tempfile
import unittest
from pathlib import Path

from build_india_catalog import build_catalog


class IndiaCatalogTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.root = Path(self.temp_dir.name)
        self.data_dir = self.root / "data"
        self.data_dir.mkdir()
        self.write_csv(
            "channels.csv",
            ["id", "name", "country", "categories", "closed", "is_nsfw", "website"],
            [
                ["IndiaTV.in", "India TV", "IN", "news;entertainment", "", "FALSE", ""],
                ["SonySAB.in", "Sony SAB", "IN", "entertainment", "", "FALSE", "https://www.sabtv.com/en_in/"],
                ["Offline.in", "Offline Channel", "IN", "news", "", "FALSE", ""],
                ["Closed.in", "Closed India", "IN", "news", "2020-01-01", "FALSE", ""],
                ["Adult.in", "Adult India", "IN", "entertainment", "", "TRUE", ""],
                ["Foreign.tv", "Foreign TV", "US", "sports", "", "FALSE", ""],
            ],
        )
        self.write_csv(
            "feeds.csv",
            ["channel", "id", "is_main", "format", "languages"],
            [
                ["IndiaTV.in", "SD", "TRUE", "576p", "hin"],
                ["IndiaTV.in", "HD", "FALSE", "1080p", "eng"],
                ["SonySAB.in", "SD", "TRUE", "576i", "hin"],
                ["Closed.in", "SD", "TRUE", "576p", "hin"],
                ["Adult.in", "SD", "TRUE", "576p", "hin"],
                ["Foreign.tv", "SD", "TRUE", "576p", "eng"],
            ],
        )
        self.write_csv(
            "logos.csv",
            ["channel", "in_use", "url"],
            [
                ["IndiaTV.in", "TRUE", "https://example.com/india.png"],
                ["IndiaTV.in", "TRUE", "http://example.com/insecure.png"],
                ["SonySAB.in", "TRUE", "https://example.com/sony-sab.png"],
                ["Foreign.tv", "TRUE", "https://example.com/foreign.png"],
            ],
        )
        self.playlist = self.root / "in.m3u"
        self.playlist.write_text(
            "\n".join(
                [
                    "#EXTM3U",
                    '#EXTINF:-1 tvg-id="IndiaTV.in@SD" group-title="News",India TV (576p)',
                    "https://streams.example.com/india-sd.m3u8",
                    '#EXTINF:-1 tvg-id="IndiaTV.in@HD" group-title="News",India TV (1080p)',
                    "https://streams.example.com/india-hd.m3u8",
                    '#EXTINF:-1 tvg-id="Closed.in@SD",Closed India',
                    "https://streams.example.com/closed.m3u8",
                    '#EXTINF:-1 tvg-id="Adult.in@SD",Adult India',
                    "https://streams.example.com/adult.m3u8",
                    '#EXTINF:-1 tvg-id="Foreign.tv@SD",Foreign TV',
                    "https://streams.example.com/foreign.m3u8",
                    '#EXTINF:-1 tvg-id="IndiaTV.in@SD",Insecure stream',
                    "http://streams.example.com/insecure.m3u8",
                ]
            ),
            encoding="utf-8",
        )

    def tearDown(self):
        self.temp_dir.cleanup()

    def write_csv(self, filename, fields, rows):
        with (self.data_dir / filename).open("w", encoding="utf-8", newline="") as target:
            writer = csv.DictWriter(target, fieldnames=fields)
            writer.writeheader()
            writer.writerows(dict(zip(fields, row)) for row in rows)

    def test_includes_only_active_india_channels_with_secure_streams(self):
        catalog = build_catalog(self.data_dir, self.playlist)

        self.assertEqual(len(catalog), 1)
        india_tv = catalog[0]
        self.assertEqual(india_tv["id"], "IndiaTV.in")
        self.assertEqual(india_tv["country"], "IN")
        self.assertEqual(india_tv["category"], "News / Entertainment")
        self.assertEqual(india_tv["url"], "https://streams.example.com/india-sd.m3u8")
        self.assertEqual(india_tv["logo"], "https://example.com/india.png")
        self.assertNotIn("SonySAB.in", {channel["id"] for channel in catalog})
        self.assertNotIn("Offline.in", {channel["id"] for channel in catalog})


if __name__ == "__main__":
    unittest.main()
