#!/usr/bin/env python3
"""Tests for fetch_data.py against a local server that misbehaves on purpose."""

from __future__ import annotations

import hashlib
import http.server
import json
import os
import sys
import tempfile
import threading
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import fetch_data  # noqa: E402

PINS = fetch_data.PINNED


class Misbehaving(http.server.BaseHTTPRequestHandler):
    """Each path is one way for a download to go wrong."""

    protocol_version = "HTTP/1.1"
    body = b"DAF/SPK " + b"x" * 5_000

    def log_message(self, *args):
        pass

    def do_GET(self):
        if self.path == "/whole":
            self.send_response(200)
            self.send_header("Content-Length", str(len(self.body)))
            self.end_headers()
            self.wfile.write(self.body)
        elif self.path == "/short":
            self.send_response(200)
            self.send_header("Content-Length", str(len(self.body)))
            self.send_header("Connection", "close")
            self.end_headers()
            self.wfile.write(self.body[:1000])
            self.close_connection = True
        elif self.path == "/chunked-cut":
            self.send_response(200)
            self.send_header("Transfer-Encoding", "chunked")
            self.send_header("Connection", "close")
            self.end_headers()
            self.wfile.write(b"400\r\n" + self.body[:1024] + b"\r\n400\r\n" + self.body[:100])
            self.close_connection = True
        elif self.path == "/html":
            page = b"<html><body>Please sign in to this network</body></html>" * 10
            self.send_response(200)
            self.send_header("Content-Length", str(len(page)))
            self.end_headers()
            self.wfile.write(page)
        else:
            self.send_error(404)


class Fetch(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Misbehaving)
        cls.base = f"http://127.0.0.1:{cls.server.server_address[1]}"
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()

    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        self.data = Path(self.dir.name)
        self.dest = self.data / "spice" / "kernel.bsp"
        self.pin = len(Misbehaving.body), hashlib.sha256(Misbehaving.body).hexdigest()
        self.addCleanup(setattr, fetch_data, "PINNED", fetch_data.PINNED)
        fetch_data.PINNED = {"spice/kernel.bsp": self.pin}

    def get(self, path, rel="spice/kernel.bsp", expect=fetch_data.KERNEL):
        return fetch_data.download(self.base + path, self.dest, rel, expect)

    def leftovers(self):
        return [p.name for p in self.dest.parent.iterdir() if p.name.endswith(".part")]

    def test_a_whole_file_lands(self):
        ok, detail = self.get("/whole")
        self.assertTrue(ok, detail)
        self.assertEqual(self.dest.read_bytes(), Misbehaving.body)
        self.assertEqual(self.leftovers(), [])

    def test_a_short_file_is_a_failure_and_not_promoted(self):
        ok, detail = self.get("/short", rel="unpinned.bsp")
        self.assertFalse(ok)
        self.assertIn("1,000 of 5,008 bytes", detail)
        self.assertFalse(self.dest.exists())
        self.assertEqual(self.leftovers(), [])

    def test_a_chunked_reply_cut_off_is_a_failure_and_not_a_crash(self):
        ok, detail = self.get("/chunked-cut", rel="unpinned.bsp")
        self.assertFalse(ok)
        self.assertIn("IncompleteRead", detail)
        self.assertFalse(self.dest.exists())
        self.assertEqual(self.leftovers(), [])

    def test_an_html_page_is_not_saved_as_a_map(self):
        ok, detail = self.get("/html", rel="textures/map.jpg", expect=fetch_data.JPEG)
        self.assertFalse(ok)
        self.assertIn("marker", detail)
        self.assertFalse(self.dest.exists())

    def test_a_404_is_a_failure(self):
        ok, _detail = self.get("/nope")
        self.assertFalse(ok)
        self.assertFalse(self.dest.exists())

    def test_the_wrong_size_is_not_promoted(self):
        fetch_data.PINNED = {"spice/kernel.bsp": (self.pin[0] + 1, self.pin[1])}
        ok, detail = self.get("/whole")
        self.assertFalse(ok)
        self.assertIn("expected", detail)
        self.assertFalse(self.dest.exists())

    def test_same_size_damage_is_detected_and_repaired(self):
        self.dest.parent.mkdir()
        self.dest.write_bytes(Misbehaving.body[:-1] + b"!")
        self.assertIn("SHA-256", fetch_data.defect(self.dest, "spice/kernel.bsp", fetch_data.KERNEL))
        ok, detail = self.get("/whole")
        self.assertTrue(ok, detail)
        self.assertEqual(self.dest.read_bytes(), Misbehaving.body)

    def test_wrong_digest_preserves_existing_copy_and_other_downloads(self):
        self.dest.parent.mkdir()
        previous = Misbehaving.body[:-1] + b"!"
        self.dest.write_bytes(previous)
        fetch_data.PINNED = {"spice/kernel.bsp": (len(previous), hashlib.sha256(previous).hexdigest())}
        other = self.dest.with_name(self.dest.name + ".part")
        other.write_bytes(b"another download")
        ok, detail = self.get("/whole")
        self.assertFalse(ok)
        self.assertIn("SHA-256", detail)
        self.assertEqual(self.dest.read_bytes(), previous)
        self.assertEqual(other.read_bytes(), b"another download")
        self.assertEqual(self.leftovers(), [other.name])

    def test_an_oversized_file_is_not_promoted(self):
        fetch_data.PINNED = {"spice/kernel.bsp": (self.pin[0] - 1, self.pin[1])}
        ok, detail = self.get("/whole")
        self.assertFalse(ok)
        self.assertIn("exceeds", detail)
        self.assertFalse(self.dest.exists())
        self.assertEqual(self.leftovers(), [])

    def test_a_truncated_file_is_found_and_repaired(self):
        self.dest.parent.mkdir(parents=True)
        self.dest.write_bytes(Misbehaving.body[:1000])
        rel = "spice/kernel.bsp"
        self.assertIn("1,000 bytes", fetch_data.defect(self.dest, rel, fetch_data.KERNEL))
        ok, detail = self.get("/whole")
        self.assertTrue(ok, detail)
        self.assertIsNone(fetch_data.defect(self.dest, rel, fetch_data.KERNEL))

    def test_a_failed_repair_keeps_what_was_there(self):
        self.dest.parent.mkdir(parents=True)
        self.dest.write_bytes(Misbehaving.body[:1000])
        ok, _detail = self.get("/short")
        self.assertFalse(ok)
        self.assertEqual(self.dest.read_bytes(), Misbehaving.body[:1000])

    def test_a_horizons_table_without_its_end_is_a_defect(self):
        path = self.data / "track.txt"
        path.write_bytes(b"$$SOE\n1,2,3\n")
        self.assertIsNotNone(fetch_data.defect(path, "spacecraft/x.txt", b"$$EOE"))
        path.write_bytes(b"$$SOE\n1,2,3\n$$EOE\n")
        self.assertIsNone(fetch_data.defect(path, "spacecraft/x.txt", b"$$EOE"))

    def test_a_missing_file_is_a_defect(self):
        self.assertEqual(fetch_data.defect(self.data / "nope", "nope", None), "missing")

    def run_main(self, *items, args=()):
        self.addCleanup(setattr, fetch_data, "manifest", fetch_data.manifest)
        fetch_data.manifest = lambda: list(items)
        argv = ["fetch_data.py", "--dest", str(self.data), *args]
        self.addCleanup(setattr, sys, "argv", sys.argv)
        sys.argv = argv
        return fetch_data.main()

    def test_dates_change_only_for_files_really_fetched(self):
        fetch_data.PINNED = {"spice/good.bsp": self.pin, "spice/bad.bsp": self.pin}
        good = ("kernels", "spice/good.bsp", self.base + "/whole", 0.01, fetch_data.KERNEL)
        bad = ("kernels", "spice/bad.bsp", self.base + "/short", 0.01, fetch_data.KERNEL)
        kept = {"textures/old.jpg": "2026-07-11", "spice/good.bsp": "2020-01-01"}
        (self.data / "fetched.json").write_text(json.dumps(kept))
        provenance = self.data / "provenance.json"
        provenance.write_text('{"retrieved": {"gaia_nearby.csv": "2026-07-11"}}')
        before = provenance.read_bytes()

        self.assertEqual(self.run_main(good, bad), 1)

        dates = json.loads((self.data / "fetched.json").read_text())
        self.assertEqual(dates["textures/old.jpg"], "2026-07-11", "a file not fetched kept its date")
        self.assertNotEqual(dates["spice/good.bsp"], "2020-01-01", "the fetched file got today")
        self.assertNotIn("spice/bad.bsp", dates, "a failed file has no date")
        self.assertEqual(provenance.read_bytes(), before, "provenance.json is never written")

    def test_a_run_that_fetches_nothing_new_dates_nothing(self):
        fetch_data.PINNED = {"spice/bad.bsp": self.pin}
        bad = ("kernels", "spice/bad.bsp", self.base + "/short", 0.01, fetch_data.KERNEL)
        self.assertEqual(self.run_main(bad), 1)
        self.assertFalse((self.data / "fetched.json").exists())

    def with_env(self, **values):
        for key, value in values.items():
            if key in os.environ:
                self.addCleanup(os.environ.__setitem__, key, os.environ[key])
            else:
                self.addCleanup(os.environ.pop, key, None)
            os.environ[key] = value

    def script_in(self, root):
        self.addCleanup(setattr, fetch_data, "__file__", fetch_data.__file__)
        fetch_data.__file__ = str(root / "tools" / "fetch_data.py")

    def test_a_checkout_fetches_beside_the_script(self):
        root = Path(fetch_data.__file__).resolve().parent.parent
        self.assertTrue((root / "Cargo.toml").exists())
        self.assertEqual(fetch_data.default_dest(), (root / "assets" / "data", None))

    def test_an_unpacked_archive_fetches_beside_the_script(self):
        for binary in ("pantheon", "pantheon.exe"):
            root = self.data / binary.replace(".", "-")
            root.mkdir()
            (root / binary).write_bytes(b"")
            self.script_in(root)
            self.assertEqual(fetch_data.default_dest(), (root / "assets" / "data", None))

    def test_an_installed_package_fetches_into_the_users_data_folder(self):
        share = self.data / "share" / "pantheon"
        self.script_in(share)
        self.with_env(XDG_DATA_HOME="", HOME=str(self.data / "home"))
        self.assertEqual(
            fetch_data.default_dest(),
            (self.data / "home/.local/share/pantheon/assets/data", share / "assets/data"),
        )
        self.with_env(XDG_DATA_HOME=str(self.data / "xdg"))
        self.assertEqual(fetch_data.default_dest()[0], self.data / "xdg/pantheon/assets/data")

    def test_an_installed_package_never_writes_beside_the_script(self):
        self.script_in(self.data / "share" / "pantheon")
        self.with_env(XDG_DATA_HOME="", HOME="")
        with self.assertRaises(SystemExit):
            fetch_data.default_dest()

    def test_a_folder_that_cant_be_made_is_a_failure_and_not_a_crash(self):
        blocker = self.data / "spice"
        blocker.write_bytes(b"a file where the folder should be")
        ok, detail = self.get("/whole")
        self.assertFalse(ok)
        self.assertIn("Error", detail)

    def test_a_package_keeps_its_own_catalogs_and_fetches_the_rest(self):
        user, shipped = self.data / "user", self.data / "shipped"
        (shipped / "spice").mkdir(parents=True)
        user.mkdir()
        (shipped / "stars.csv").write_bytes(b"source_id,ra\n1,2\n")
        (shipped / "exo.csv").write_bytes(Misbehaving.body)
        (user / "exo.csv").write_bytes(b"cut off")
        (shipped / "spice" / "kernel.bsp").write_bytes(Misbehaving.body)
        self.addCleanup(setattr, fetch_data, "default_dest", fetch_data.default_dest)
        fetch_data.default_dest = lambda: (user, shipped)
        catalog = ("catalogs", "stars.csv", self.base + "/nope", 0.01, b"source_id")
        damaged = ("catalogs", "exo.csv", self.base + "/whole", 0.01, fetch_data.KERNEL)
        kernel = ("kernels", "spice/kernel.bsp", self.base + "/whole", 0.01, fetch_data.KERNEL)
        self.addCleanup(setattr, fetch_data, "manifest", fetch_data.manifest)
        fetch_data.manifest = lambda: [catalog, damaged, kernel]
        self.addCleanup(setattr, sys, "argv", sys.argv)
        sys.argv = ["fetch_data.py"]

        self.assertEqual(fetch_data.main(), 0)

        self.assertEqual((user / "spice" / "kernel.bsp").read_bytes(), Misbehaving.body)
        self.assertFalse((user / "stars.csv").exists(), "the package's catalog was enough")
        self.assertEqual((user / "exo.csv").read_bytes(), Misbehaving.body, "the user's damaged copy was replaced")
        self.assertEqual(json.loads((user / "fetched.json").read_text()).keys(), {"spice/kernel.bsp", "exo.csv"})

    def test_the_moon_track_is_around_today(self):
        url = next(item[2] for item in fetch_data.manifest() if item[1] == "spacecraft/moon_geo.txt")
        today = fetch_data.dt.date.today()
        start = (today - fetch_data.dt.timedelta(days=46)).isoformat()
        self.assertIn(start, url)

    def test_shipped_files_match_pins(self):
        data = Path(__file__).resolve().parent.parent / "assets" / "data"
        fetch_data.PINNED = PINS
        for rel in ("ne_110m_coastline.geojson", "ne_110m_land.geojson", "spice/naif0012.tls"):
            with self.subTest(rel=rel):
                self.assertIsNone(fetch_data.defect(data / rel, rel, None))

    def test_damage_after_the_header_is_detected(self):
        self.dest.parent.mkdir()
        data = Misbehaving.body + bytes(1 << 22)
        fetch_data.PINNED = {"spice/kernel.bsp": (len(data), hashlib.sha256(data).hexdigest())}
        self.dest.write_bytes(data)
        self.assertIsNone(fetch_data.defect(self.dest, "spice/kernel.bsp", fetch_data.KERNEL))
        with self.dest.open("r+b") as f:
            f.seek(-1, os.SEEK_END)
            f.write(b"!")
        self.assertIn("SHA-256", fetch_data.defect(self.dest, "spice/kernel.bsp", fetch_data.KERNEL))

    def test_all_fixed_assets_are_pinned(self):
        fixed = {rel for group, rel, *_ in fetch_data.manifest()
                 if group in ("maps", "kernels") or rel.startswith("ne_110m_")}
        self.assertEqual(set(PINS), fixed)
        for size, digest in PINS.values():
            self.assertGreater(size, 0)
            self.assertRegex(digest, r"^[0-9a-f]{64}$")


if __name__ == "__main__":
    unittest.main()
