import gzip
import json
import tempfile
import unittest
from datetime import datetime
from pathlib import Path

from build_epg_data import parse_xmltv, write_catalog


class BuildEpgDataTests(unittest.TestCase):
    def test_parses_schedule_and_uses_matching_jio_logo(self):
        xml = """<?xml version="1.0" encoding="UTF-8"?>
        <tv>
          <channel id="42">
            <display-name>Sample Channel</display-name>
            <icon src="sample.png" />
          </channel>
          <programme start="20261217010000 +0530" stop="20261217020000 +0530" channel="42">
            <title>News &amp; More</title>
            <desc>Latest &amp; local stories</desc>
            <category>News</category>
          </programme>
          <programme start="bad" stop="bad" channel="42">
            <title>Invalid slot</title>
          </programme>
        </tv>
        """
        with tempfile.TemporaryDirectory() as temp_dir:
            temp = Path(temp_dir)
            source = temp / "schedule.xml.gz"
            with gzip.open(source, "wt", encoding="utf-8") as xml_file:
                xml_file.write(xml)
            metadata = temp / "jio.json"
            metadata.write_text(
                json.dumps(
                    [
                        {
                            "channel_id": 42,
                            "channel_name": "Sample Channel",
                            "logoUrl": "https://example.test/channel.png",
                            "channelCategoryId": "News",
                            "channelLanguageId": "English",
                        }
                    ]
                ),
                encoding="utf-8",
            )

            catalog, skipped = parse_xmltv(source, metadata)

        self.assertEqual(skipped, 1)
        self.assertEqual(catalog["programmeCount"], 1)
        channel = catalog["channels"][0]
        self.assertEqual(channel["name"], "Sample Channel")
        self.assertEqual(channel["icon"], "https://example.test/channel.png")
        self.assertEqual(channel["category"], "News")
        self.assertEqual(channel["language"], "English")
        programme = channel["programmes"][0]
        self.assertEqual(programme["title"], "News & More")
        self.assertIn("Latest", programme["description"])
        self.assertEqual(programme["category"], "News")
        self.assertEqual(
            programme["start"],
            int(datetime.fromisoformat("2026-12-17T01:00:00+05:30").timestamp()),
        )
        self.assertGreater(programme["stop"], programme["start"])

    def test_compressed_catalog_can_be_read_back(self):
        catalog = {
            "timezone": "Asia/Kolkata",
            "channels": [{"id": "1", "name": "चैनल", "programmes": []}],
            "programmeCount": 0,
        }
        with tempfile.TemporaryDirectory() as temp_dir:
            output = Path(temp_dir) / "catalog.json.gz"
            write_catalog(catalog, output)
            with gzip.open(output, "rt", encoding="utf-8") as json_file:
                loaded = json.load(json_file)

        self.assertEqual(loaded, catalog)


if __name__ == "__main__":
    unittest.main()
