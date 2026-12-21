import json
import threading
import unittest
import urllib.error
import urllib.parse
import urllib.request

import server as app_server


class WatchPartyApiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.httpd = app_server.ThreadingHTTPServer(("127.0.0.1", 0), app_server.ScreenScapeHandler)
        cls.base_url = f"http://127.0.0.1:{cls.httpd.server_port}"
        cls.thread = threading.Thread(target=cls.httpd.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.httpd.shutdown()
        cls.httpd.server_close()
        cls.thread.join()

    def setUp(self):
        with app_server._party_rooms_lock:
            app_server._party_rooms.clear()
        self.room_id = "a" * 32

    def test_content_security_policy_allows_hls_workers(self):
        with urllib.request.urlopen(f"{self.base_url}/live-tv/") as response:
            policy = response.headers.get("Content-Security-Policy", "")
        self.assertIn("worker-src 'self' blob:", policy)

    def test_backend_and_project_sources_are_not_served(self):
        for path in ("/server.py", "/proxy_guard.py", "/requirements.txt", "/core-main/package.json"):
            with self.subTest(path=path):
                with self.assertRaises(urllib.error.HTTPError) as response:
                    urllib.request.urlopen(f"{self.base_url}{path}")
                response.exception.close()
                self.assertEqual(response.exception.code, 404)

    def test_homepage_remains_available(self):
        with urllib.request.urlopen(f"{self.base_url}/") as response:
            self.assertEqual(response.status, 200)
            self.assertIn("text/html", response.headers.get("Content-Type", ""))

    def test_directory_listing_is_disabled(self):
        with self.assertRaises(urllib.error.HTTPError) as response:
            urllib.request.urlopen(f"{self.base_url}/icons/")
        response.exception.close()
        self.assertEqual(response.exception.code, 404)

    def test_cinepro_status_does_not_return_internal_url(self):
        with urllib.request.urlopen(f"{self.base_url}/api/cinepro-status") as response:
            status = json.loads(response.read())
        self.assertNotIn("url", status)

    def get_events(self, since=0):
        query = urllib.parse.urlencode({"room": self.room_id, "since": since})
        with urllib.request.urlopen(f"{self.base_url}/api/party/events?{query}") as response:
            return json.loads(response.read())

    def post_event(self, payload):
        request = urllib.request.Request(
            f"{self.base_url}/api/party/events",
            data=json.dumps(payload).encode(),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        return urllib.request.urlopen(request)

    def test_chat_event_is_ephemeral_and_cursor_based(self):
        response = self.post_event({
            "room": self.room_id,
            "type": "chat",
            "name": "  Alex  ",
            "text": "  Hello everyone  ",
        })
        self.assertEqual(response.status, 201)
        self.assertEqual(self.get_events()["events"], [
            {"id": 1, "type": "chat", "name": "Alex", "text": "Hello everyone"}
        ])
        self.assertEqual(self.get_events(since=1)["events"], [])

    def test_playback_updates_latest_room_state(self):
        self.post_event({
            "room": self.room_id,
            "type": "playback",
            "action": "seek",
            "position": 42.5,
            "sender": "viewer-1",
        })
        result = self.get_events()
        self.assertEqual(result["playback"]["action"], "seek")
        self.assertEqual(result["playback"]["position"], 42.5)
        self.assertEqual(result["playback"]["sender"], "viewer-1")

    def test_selection_accepts_vidrift_and_hindi_language(self):
        response = self.post_event({
            "room": self.room_id,
            "type": "selection",
            "server": "vidrift",
            "season": 1,
            "episode": 1,
            "language": "hi",
            "sender": "viewer-1",
        })
        self.assertEqual(response.status, 201)
        events = self.get_events()["events"]
        self.assertEqual(events[0]["server"], "vidrift")
        self.assertEqual(events[0]["language"], "hi")

    def test_invalid_room_and_event_are_rejected(self):
        with self.assertRaises(urllib.error.HTTPError) as invalid_room:
            self.post_event({"room": "bad", "type": "chat", "name": "Guest", "text": "Hi"})
        self.assertEqual(invalid_room.exception.code, 400)

        with self.assertRaises(urllib.error.HTTPError) as invalid_event:
            self.post_event({
                "room": self.room_id,
                "type": "playback",
                "action": "play",
                "position": 50000,
            })
        self.assertEqual(invalid_event.exception.code, 400)


if __name__ == "__main__":
    unittest.main()
