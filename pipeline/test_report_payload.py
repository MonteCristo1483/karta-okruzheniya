#!/usr/bin/env python3
"""Тесты компактного report-payload (R3-A1), только stdlib + unittest."""

from __future__ import annotations

import contextlib
import hashlib
import io
import json
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_report_payload as brp  # noqa: E402

RICH_BREAKDOWN = {
    "base": 5.0,
    "index": 6.2,
    "version": 2,
    "bonuses": {
        "parks": {
            "distance_m": 334.0,
            "minutes": 3.9,
            "multiplier": 1.0,
            "bonus": 1.0,
        },
        "schools": {
            "distance_m": 718.0,
            "minutes": 9.0,
            "multiplier": 0.667,
            "bonus": 0.667,
        },
    },
    "penalties": {
        "road": {
            "distance_m": 427.2,
            "class": "secondary",
            "weight": 0.55,
            "penalty": 0.0,
        },
        "construction": {
            "distance_m": 84.3,
            "class": "construction",
            "weight": 1.0,
            "penalty": -0.719,
        },
    },
    "v2": {
        "index": 6.2,
        "flags": ["industry:not_classified", "home:not_classified"],
        "factors": {
            "home": {
                "rule": "no_year",
                "sign": "bonus",
                "year": None,
                "value": 0.0,
                "status": "not_classified",
                "weight": 9.0,
                "contribution": 0.0,
                "material": "panel",
            },
            "wind": {
                "raw": 0.000619,
                "sign": "penalty",
                "value": 0.0066,
                "sector": "NNW",
                "status": "ok",
                "weight": 10.0,
                "sources": 1,
                "normalizer": 0.094001,
                "contribution": -0.007,
                "strongest": {
                    "id": "moslift",
                    "name": "Лифт",
                    "share": 0.059337,
                    "sector": "NNW",
                    "radius_m": 300.0,
                    "distance_m": 279.864,
                    "contribution": 0.000619,
                    "hazard_class": "III",
                    "wind_from_deg": 328.307,
                    "bearing_from_source_deg": 148.307,
                },
            },
            "green": {
                "sign": "bonus",
                "value": 0.0,
                "status": "known_zero",
                "weight": 13.5,
                "distance_m": None,
                "contribution": 0.0,
            },
            "access": {
                "sign": "bonus",
                "types": {
                    "metro": {
                        "weight": 0.3,
                        "radius_m": 1000.0,
                        "component": 0.3781,
                        "distance_m": 621.9,
                    },
                    "school": {
                        "weight": 0.2,
                        "radius_m": 500.0,
                        "component": 0.0,
                        "distance_m": 596.5,
                    },
                },
                "value": 0.5075,
                "status": "ok",
                "weight": 18.0,
                "missing": [],
                "contribution": 0.913,
            },
            "density": {
                "sign": "penalty",
                "value": 0.0,
                "status": "ok",
                "weight": 4.5,
                "contribution": 0.0,
                "density_m2_per_ha": 4881.0,
            },
            "industry": {
                "name": "ТЭЦ",
                "sign": "penalty",
                "value": 0.0104,
                "status": "ok",
                "weight": 18.0,
                "distance_m": 279.864,
                "contribution": -0.019,
                "hazard_class": "III",
                "id": "moslift",
                "radius_m": 300.0,
                "reason": "unclassified_polygon",
            },
            "transport": {
                "sign": "penalty",
                "class": "tertiary",
                "value": 0.42,
                "status": "ok",
                "weight": 27.0,
                "contribution": 0.5,
                "distance_m": 45.2,
                "radius_m": 60.0,
            },
        },
    },
}

LEGACY_BREAKDOWN = {
    "base": 5.0,
    "index": 5.4,
    "bonuses": {
        "parks": None,
        "shops": {
            "distance_m": 484.0,
            "minutes": 5.7,
            "multiplier": 0.667,
            "bonus": 0.3335,
        },
    },
    "penalties": {
        "industrial": None,
        "road": {
            "distance_m": 120.5,
            "class": "road",
            "weight": 1.0,
            "penalty": -0.45,
        },
    },
}

MINIMAL_V2_BREAKDOWN = {
    "base": 5.0,
    "index": 5.0,
    "version": 2,
    "bonuses": {},
    "penalties": {},
    "v2": {
        "index": 5.0,
        "flags": ["transport:outside", "industry:unknown_status"],
        "factors": {
            "transport": {
                "sign": "penalty",
                "class": None,
                "value": 0.0,
                "status": "outside",
                "weight": 27.0,
                "contribution": 0.0,
            },
            "industry": {
                "name": None,
                "sign": "penalty",
                "value": 0.0,
                "status": "unknown_status",
                "weight": 18.0,
                "distance_m": None,
                "contribution": 0.0,
                "hazard_class": None,
                "unknown_status": True,
            },
            "home": {
                "rule": "ok",
                "sign": "bonus",
                "year": 1974,
                "value": 0.4,
                "status": "ok",
                "weight": 9.0,
                "contribution": 0.1,
            },
        },
    },
}


def make_feature(
    building_id: int,
    geometry: dict,
    *,
    is_home: bool,
    breakdown: object,
    address: str | None = None,
    year: int | None = None,
    year_source: str | None = None,
    height: float | None = None,
    index: float | None = None,
) -> dict:
    return {
        "type": "Feature",
        "properties": {
            "id": building_id,
            "index": index,
            "height": height,
            "breakdown": breakdown,
            "address": address,
            "year": year,
            "is_home": is_home,
            "year_source": year_source,
        },
        "geometry": geometry,
    }


def multipolygon(coords: list) -> dict:
    return {"type": "MultiPolygon", "coordinates": coords}


def make_fixture(root: Path) -> None:
    districts = root / "districts"
    districts.mkdir(parents=True)

    high_precision = [
        [
            [
                [37.661446512345678, 55.82635711234567],
                [37.661552500000004, 55.82633410000001],
                [37.66181730000001, 55.82671880000002],
                [37.661446512345678, 55.82635711234567],
            ],
            [
                [37.66150000000001, 55.82640000000002],
                [37.66152000000001, 55.82640000000002],
                [37.66152000000001, 55.82642000000002],
                [37.66150000000001, 55.82640000000002],
            ],
        ]
    ]
    multipart = [
        [[[37.65, 55.81], [37.66, 55.81], [37.66, 55.82], [37.65, 55.81]]],
        [[[37.67, 55.83], [37.68, 55.83], [37.68, 55.84], [37.67, 55.83]]],
    ]
    polygon = {
        "type": "Polygon",
        "coordinates": [
            [
                [37.60, 55.70],
                [37.61, 55.70],
                [37.61, 55.71],
                [37.60, 55.70],
            ],
            [
                [37.603, 55.701],
                [37.605, 55.701],
                [37.605, 55.703],
                [37.603, 55.701],
            ],
        ],
    }

    # Порядок намеренно не по возрастанию id — проверяем сохранение порядка.
    features_101 = [
        make_feature(
            16005,
            polygon,
            is_home=False,
            breakdown=None,
            address=None,
            index=None,
        ),
        make_feature(
            16001,
            multipolygon(high_precision),
            is_home=True,
            breakdown=RICH_BREAKDOWN,
            address="улица Пресненская, 13 к17",
            year=1974,
            year_source="gis_building_year",
            height=24.5,
            index=6.2,
        ),
        make_feature(
            16006,
            multipolygon(multipart),
            is_home=True,
            breakdown=MINIMAL_V2_BREAKDOWN,
            address="Тестовый проезд, 1",
            year=1998,
            year_source="gis_operation_year",
            height=None,
            index=5.0,
        ),
        make_feature(
            16002,
            multipolygon(multipart),
            is_home=True,
            breakdown=LEGACY_BREAKDOWN,
            address="Старый переулок, 2",
            year=None,
            year_source=None,
            height=12.0,
            index=5.4,
        ),
        make_feature(
            16003,
            multipolygon(high_precision),
            is_home=True,
            breakdown=None,
            address=None,
            year=None,
            year_source=None,
            height=None,
            index=None,
        ),
        make_feature(
            16004,
            polygon,
            is_home=True,
            breakdown={},
            address="Пустая разбивка, 3",
            year=2001,
            year_source="osm_start_date",
            height=30.0,
            index=None,
        ),
    ]
    square = [
        [[[37.62, 55.72], [37.63, 55.72], [37.63, 55.73], [37.62, 55.72]]]
    ]
    features_202 = [
        make_feature(
            20201,
            multipolygon(square),
            is_home=True,
            breakdown=RICH_BREAKDOWN,
            address="Район 202, 1",
            year=1980,
            year_source="gis_building_year",
            height=18.0,
            index=6.2,
        ),
        make_feature(
            20202,
            multipolygon(square),
            is_home=False,
            breakdown=None,
            address="Район 202, 2",
        ),
    ]
    features_303 = [
        make_feature(
            30301,
            polygon,
            is_home=False,
            breakdown=None,
            address="Без жилых, 1",
        )
    ]

    for district_id, features in (
        (101, features_101),
        (202, features_202),
        (303, features_303),
    ):
        district_dir = districts / str(district_id)
        district_dir.mkdir()
        (district_dir / "buildings.geojson").write_text(
            json.dumps(
                {"type": "FeatureCollection", "features": features},
                ensure_ascii=False,
            ),
            encoding="utf-8",
        )

    # Черновой каталог *_fix не входит в манифест и не должен попадать в payload.
    scratch = districts / "101_fix"
    scratch.mkdir()
    (scratch / "buildings.geojson").write_text(
        json.dumps(
            {
                "type": "FeatureCollection",
                "features": [
                    make_feature(
                        99999,
                        multipolygon(multipart),
                        is_home=False,
                        breakdown=None,
                    )
                ],
            }
        ),
        encoding="utf-8",
    )

    manifest = {
        "v": 1,
        "index": {"role": "index", "path": "data/index.json.gz"},
        "districts": [
            {"id": 101, "name": "Тестовый 1", "bbox": [37.5, 55.6, 37.7, 55.9]},
            {"id": 202, "name": "Тестовый 2", "bbox": [37.5, 55.6, 37.7, 55.9]},
            {"id": 303, "name": "Тестовый 3", "bbox": [37.5, 55.6, 37.7, 55.9]},
        ],
    }
    (districts / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False), encoding="utf-8"
    )


def file_hashes(root: Path) -> dict[str, str]:
    result: dict[str, str] = {}
    for path in sorted(root.rglob("*")):
        if path.is_file():
            rel = path.relative_to(root).as_posix()
            result[rel] = hashlib.sha256(path.read_bytes()).hexdigest()
    return result


class ReportPayloadTest(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.data_dir = Path(self._tmp.name) / "data"
        make_fixture(self.data_dir)

    def run_cli(self, *args: str) -> tuple[int, str, str]:
        stdout = io.StringIO()
        stderr = io.StringIO()
        with contextlib.redirect_stdout(stdout), contextlib.redirect_stderr(stderr):
            code = brp.main(["--data-dir", str(self.data_dir), *args])
        return code, stdout.getvalue(), stderr.getvalue()

    def read_gz(self, rel: str) -> dict:
        return brp.read_gzip_json(self.data_dir / "report" / rel)

    def test_breakdown_roundtrip_all_fields(self) -> None:
        for case in (
            RICH_BREAKDOWN,
            LEGACY_BREAKDOWN,
            MINIMAL_V2_BREAKDOWN,
            {},
            None,
        ):
            with self.subTest(case=type(case).__name__):
                encoded = brp.encode_breakdown(case)
                decoded = brp.decode_breakdown(encoded)
                self.assertTrue(brp.strict_equal(decoded, case))
        # Алиасы действительно сжимают ключи, структура факторов сохранена.
        encoded = brp.encode_breakdown(RICH_BREAKDOWN)
        self.assertIn("bn", encoded)
        self.assertIn("pn", encoded)
        self.assertIn("f", encoded["v2"])
        self.assertIn("transport", encoded["v2"]["f"])
        transport = encoded["v2"]["f"]["transport"]
        self.assertIn("c", transport)
        self.assertNotIn("contribution", transport)
        self.assertIn("ty", encoded["v2"]["f"]["access"])
        self.assertNotIn("types", encoded["v2"]["f"]["access"])

    def test_gzip_is_deterministic(self) -> None:
        first = brp.gzip_bytes(b'{"a":1}')
        second = brp.gzip_bytes(b'{"a":1}')
        self.assertEqual(first, second)
        self.assertEqual(first[4:8], b"\x00\x00\x00\x00")

    def test_generate_and_shards(self) -> None:
        code, out, err = self.run_cli()
        self.assertEqual(code, 0, err)
        self.assertIn("готово", out)
        report = self.data_dir / "report"

        # Черновой каталог и чужие районы не появляются.
        self.assertEqual(
            sorted(p.name for p in report.iterdir()), ["101", "202", "303"]
        )

        # 101: здания в исходном порядке, геометрия и точность координат целы.
        payload_101 = self.read_gz("101/buildings.json.gz")
        decoded_101 = brp.decode_buildings_payload(payload_101, 101)
        self.assertEqual([item["properties"]["id"] for item in decoded_101], [16005, 16001, 16006, 16002, 16003, 16004])
        self.assertEqual(decoded_101[0]["geometry"]["type"], "Polygon")
        self.assertEqual(
            decoded_101[1]["geometry"]["type"], "MultiPolygon"
        )
        self.assertEqual(
            decoded_101[1]["geometry"]["coordinates"][0][0][0],
            [37.661446512345678, 55.82635711234567],
        )
        source = json.loads(
            (self.data_dir / "districts" / "101" / "buildings.geojson").read_text(
                encoding="utf-8"
            )
        )
        for source_feature, decoded in zip(source["features"], decoded_101):
            self.assertTrue(
                brp.strict_equal(source_feature["geometry"], decoded["geometry"])
            )
            self.assertEqual(
                source_feature["properties"]["is_home"], decoded["properties"]["is_home"]
            )
            for key in ("id", "address", "year", "year_source", "height", "index"):
                self.assertTrue(
                    brp.strict_equal(
                        source_feature["properties"].get(key),
                        decoded["properties"][key],
                    )
                )

        # 101: все 16 шардов, id только в своём шарде, не-жилых нет.
        breakdown_dir = report / "101" / "breakdown"
        self.assertEqual(
            sorted(p.name for p in breakdown_dir.iterdir()),
            sorted(f"{shard}.json.gz" for shard in range(16)),
        )
        shard_rows = {}
        for shard in range(16):
            payload = self.read_gz(f"101/breakdown/{shard}.json.gz")
            self.assertEqual(payload["v"], 1)
            for building_id, encoded in payload["rows"].items():
                self.assertEqual(int(building_id) % 16, shard)
                shard_rows[int(building_id)] = encoded
        self.assertEqual(set(shard_rows), {16001, 16002, 16003, 16004, 16006})
        self.assertNotIn(16005, shard_rows)
        self.assertTrue(
            brp.strict_equal(
                brp.decode_breakdown(shard_rows[16006]), MINIMAL_V2_BREAKDOWN
            )
        )
        self.assertEqual(shard_rows[16001], brp.encode_breakdown(RICH_BREAKDOWN))
        self.assertTrue(
            brp.strict_equal(
                brp.decode_breakdown(shard_rows[16001]), RICH_BREAKDOWN
            )
        )
        self.assertTrue(
            brp.strict_equal(
                brp.decode_breakdown(shard_rows[16002]), LEGACY_BREAKDOWN
            )
        )
        self.assertEqual(shard_rows[16003], None)
        self.assertEqual(shard_rows[16004], {})

        # 202: id 20201 попадает в шард 9.
        shard_9 = self.read_gz("202/breakdown/9.json.gz")
        self.assertEqual(set(shard_9["rows"]), {"20201"})

        # 303: жилых нет — breakdown не создаётся.
        self.assertFalse((report / "303" / "breakdown").exists())
        self.assertTrue((report / "303" / "buildings.json.gz").is_file())

        # gzip без mtime.
        header = (report / "101" / "buildings.json.gz").read_bytes()[:8]
        self.assertEqual(header[4:8], b"\x00\x00\x00\x00")

    def test_idempotent_and_full_run_cleanup(self) -> None:
        code, _, err = self.run_cli()
        self.assertEqual(code, 0, err)
        first = file_hashes(self.data_dir / "report")
        code, _, err = self.run_cli()
        self.assertEqual(code, 0, err)
        self.assertEqual(first, file_hashes(self.data_dir / "report"))

        report = self.data_dir / "report"
        (report / "101" / "stale.txt").write_text("old", encoding="utf-8")
        stale_district = report / "999"
        stale_district.mkdir()
        (stale_district / "buildings.json.gz").write_text("old", encoding="utf-8")
        (report / ".tmp-stale-1").mkdir()
        code, _, err = self.run_cli()
        self.assertEqual(code, 0, err)
        self.assertEqual(first, file_hashes(report))

    def test_only_updates_selected_without_touching_others(self) -> None:
        code, _, err = self.run_cli()
        self.assertEqual(code, 0, err)
        report = self.data_dir / "report"
        sentinel = report / "202" / "sentinel.txt"
        sentinel.write_text("keep", encoding="utf-8")
        shutil.rmtree(report / "101")
        code, _, err = self.run_cli("--only", "101")
        self.assertEqual(code, 0, err)
        self.assertTrue((report / "101" / "buildings.json.gz").is_file())
        self.assertEqual(sentinel.read_text(encoding="utf-8"), "keep")
        code, _, err = self.run_cli("--only", "999")
        self.assertEqual(code, 1)
        self.assertIn("999", err)

    def test_check_ok_and_detects_corruption(self) -> None:
        code, _, err = self.run_cli()
        self.assertEqual(code, 0, err)
        code, out, err = self.run_cli("--check")
        self.assertEqual(code, 0, err)
        self.assertIn("check OK", out)

        # Порча здания: меняем координату.
        payload_path = self.data_dir / "report" / "101" / "buildings.json.gz"
        payload = brp.read_gzip_json(payload_path)
        payload["buildings"][1][7][1][0][0][0][0] = 37.6614465
        brp.write_gzip_json(payload_path, payload)
        code, _, err = self.run_cli("--check")
        self.assertEqual(code, 1)
        self.assertIn("101", err)

        # Пересобираем и портим breakdown: убираем contribution.
        code, _, err = self.run_cli()
        self.assertEqual(code, 0, err)
        shard_path = self.data_dir / "report" / "101" / "breakdown" / "1.json.gz"
        shard = brp.read_gzip_json(shard_path)
        del shard["rows"]["16001"]["v2"]["f"]["transport"]["c"]
        brp.write_gzip_json(shard_path, shard)
        code, _, err = self.run_cli("--check", "--only", "101")
        self.assertEqual(code, 1)
        self.assertIn("16001", err)

        # Пересобираем и удаляем шард у района с жилыми.
        code, _, err = self.run_cli()
        self.assertEqual(code, 0, err)
        (self.data_dir / "report" / "202" / "breakdown" / "9.json.gz").unlink()
        code, _, err = self.run_cli("--check", "--only", "202")
        self.assertEqual(code, 1)
        self.assertIn("шард", err)

        # Потерян жилой дом в breakdown.
        code, _, err = self.run_cli()
        self.assertEqual(code, 0, err)
        shard_path = self.data_dir / "report" / "101" / "breakdown" / "3.json.gz"
        shard = brp.read_gzip_json(shard_path)
        shard["rows"].clear()
        brp.write_gzip_json(shard_path, shard)
        code, _, err = self.run_cli("--check", "--only", "101")
        self.assertEqual(code, 1)
        self.assertIn("не покрывает", err)

    def test_remove_geojson_only_selected(self) -> None:
        code, _, err = self.run_cli("--only", "101", "--remove-geojson")
        self.assertEqual(code, 0, err)
        self.assertFalse(
            (self.data_dir / "districts" / "101" / "buildings.geojson").exists()
        )
        self.assertTrue(
            (self.data_dir / "districts" / "202" / "buildings.geojson").exists()
        )
        self.assertTrue(
            (self.data_dir / "districts" / "303" / "buildings.geojson").exists()
        )
        self.assertTrue(
            (self.data_dir / "report" / "101" / "buildings.json.gz").is_file()
        )
        # Без исходника check честно падает.
        code, _, err = self.run_cli("--check", "--only", "101")
        self.assertEqual(code, 1)
        self.assertIn("geojson", err)

    def test_rejects_unsupported_data(self) -> None:
        feature = make_feature(
            1,
            multipolygon([[[[37.6, 55.7], [37.61, 55.7], [37.6, 55.7]]]]),
            is_home=False,
            breakdown=None,
        )
        feature["properties"]["extra"] = 1
        with self.assertRaises(brp.PayloadError):
            brp.build_district_payload(1, {"features": [feature]})

        feature = make_feature(
            1,
            multipolygon([[[[37.6, 55.7], [37.61, 55.7], [37.6, 55.7]]]]),
            is_home=False,
            breakdown={"base": 5.0},
        )
        with self.assertRaises(brp.PayloadError):
            brp.build_district_payload(1, {"features": [feature]})

    def test_check_cli_rejects_conflicting_flags(self) -> None:
        with self.assertRaises(SystemExit):
            self.run_cli("--check", "--remove-geojson")


if __name__ == "__main__":
    unittest.main()
