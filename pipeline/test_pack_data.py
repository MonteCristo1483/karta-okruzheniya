#!/usr/bin/env python3
"""Гигиена data.zip: *_fix/*_check и мусор не попадают в архив."""

from __future__ import annotations

import json
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import pack_data  # noqa: E402


class PackDataTest(unittest.TestCase):
    def make_sample(self, root: Path) -> None:
        district = root / "districts" / "123"
        district.mkdir(parents=True)
        (district / "buildings.geojson").write_text("{}", encoding="utf-8")
        (district / "summary.json").write_text("{}", encoding="utf-8")
        (root / "districts" / "123_fix").mkdir()
        (root / "districts" / "123_fix" / "buildings.geojson").write_text(
            "{}", encoding="utf-8"
        )
        (root / "districts" / "123_check").mkdir()
        (root / "districts" / "123_check" / "poi.geojson").write_text(
            "{}", encoding="utf-8"
        )
        (root / "districts" / "manifest.json").write_text(
            json.dumps(
                {
                    "v": 1,
                    "index": {"role": "index", "path": "data/index.json.gz"},
                    "districts": [
                        {
                            "id": 123,
                            "files": [
                                {
                                    "role": "buildings_geojson",
                                    "path": "data/districts/123/buildings.geojson",
                                }
                            ],
                        }
                    ],
                }
            ),
            encoding="utf-8",
        )
        (root / "index.json.gz").write_bytes(b"gz")
        (district / ".DS_Store").write_text("junk", encoding="utf-8")
        (root / "Thumbs.db").write_text("junk", encoding="utf-8")

    def test_excludes_scratch_and_junk(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "data"
            root.mkdir()
            self.make_sample(root)
            out = Path(tmp) / "data.zip"
            stats = pack_data.build_zip(root, out)

            with zipfile.ZipFile(out) as archive:
                names = set(archive.namelist())

            self.assertIn("districts/123/buildings.geojson", names)
            self.assertIn("districts/123/summary.json", names)
            self.assertIn("districts/manifest.json", names)
            self.assertIn("districts/manifest.json.gz", names)
            self.assertIn("index.json.gz", names)
            for name in names:
                self.assertNotIn("_fix", name)
                self.assertNotIn("_check", name)
                self.assertNotEqual(Path(name).name, ".DS_Store")
                self.assertNotEqual(Path(name).name, "Thumbs.db")
            self.assertEqual(stats["excluded"], 4)
            self.assertEqual(stats["manifest_checked"], 2)
            self.assertTrue(stats["manifest_gz"])

    def test_missing_manifest_file_fails(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "data"
            root.mkdir()
            self.make_sample(root)
            (root / "index.json.gz").unlink()
            with self.assertRaises(SystemExit):
                pack_data.build_zip(root, Path(tmp) / "data.zip")

    def test_is_excluded_rules(self) -> None:
        self.assertTrue(pack_data.is_excluded(Path("districts/380708_fix/a.json")))
        self.assertTrue(pack_data.is_excluded(Path("districts/380708_check/a.json")))
        self.assertTrue(pack_data.is_excluded(Path("districts/custom/a.json")))
        self.assertTrue(pack_data.is_excluded(Path("__MACOSX/._x")))
        self.assertTrue(pack_data.is_excluded(Path("districts/123/x.tmp")))
        self.assertFalse(pack_data.is_excluded(Path("districts/manifest.json")))
        self.assertFalse(pack_data.is_excluded(Path("districts/123/summary.json")))


if __name__ == "__main__":
    unittest.main()
