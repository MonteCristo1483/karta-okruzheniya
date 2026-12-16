"""Юнит-тесты логики импорта года постройки (без сети и БД)."""

from __future__ import annotations

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import import_build_year as iby  # noqa: E402


class TestYearFallback(unittest.TestCase):
    def test_building_year_wins(self):
        self.assertEqual(
            iby.resolve_year(1970, 1971),
            (1970, iby.SOURCE_BUILDING_YEAR),
        )

    def test_operation_year_is_marked_fallback(self):
        self.assertEqual(
            iby.resolve_year(None, 1831),
            (1831, iby.SOURCE_OPERATION_YEAR),
        )

    def test_no_years(self):
        self.assertEqual(iby.resolve_year(None, None), (None, None))
        self.assertEqual(iby.resolve_year(0, 0), (None, None))

    def test_string_years_normalized(self):
        self.assertEqual(iby.normalize_year("2015"), 2015)
        self.assertEqual(iby.normalize_year("abc"), None)
        self.assertEqual(iby.normalize_year(True), None)
        self.assertEqual(iby.normalize_year(99999), None)

    def test_passport_record_parses_both_years(self):
        rec = iby.passport_record(
            "fias-1",
            {
                "buildingYear": "1968",
                "operationYear": 1969,
                "planSeries": "II-49",
                "intWallMaterialList": [{"value": "панель"}],
            },
        )
        self.assertTrue(rec["found"])
        self.assertEqual(rec["building_year"], 1968)
        self.assertEqual(rec["operation_year"], 1969)
        self.assertEqual(rec["material"], "панель")

    def test_passport_record_missing_passport(self):
        self.assertEqual(
            iby.passport_record("fias-2", None),
            {"fias": "fias-2", "found": False},
        )


class TestOsmYearTags(unittest.TestCase):
    def test_source_constants(self):
        self.assertEqual(iby.SOURCE_OSM_START_DATE, "osm_start_date")
        self.assertEqual(iby.SOURCE_OSM_YEAR, "osm_year")
        self.assertEqual(
            [key for key, _source in iby.OSM_YEAR_KEYS],
            [
                "building:year_built",
                "year_of_construction",
                "construction_date",
                "start_date",
            ],
        )

    def test_value_parsing(self):
        self.assertEqual(iby.parse_osm_year_value("1970"), 1970)
        self.assertEqual(iby.parse_osm_year_value("1969-10-31"), 1969)
        self.assertEqual(iby.parse_osm_year_value("1980s"), 1980)
        self.assertEqual(iby.parse_osm_year_value(1974), 1974)
        self.assertIsNone(iby.parse_osm_year_value("19560"))
        self.assertIsNone(iby.parse_osm_year_value("XV-XVIII вв."))
        self.assertIsNone(iby.parse_osm_year_value("1600"))
        self.assertIsNone(iby.parse_osm_year_value("2101"))
        self.assertIsNone(iby.parse_osm_year_value(""))
        self.assertIsNone(iby.parse_osm_year_value(None))
        self.assertIsNone(iby.parse_osm_year_value(True))

    def test_priority_and_sources(self):
        self.assertEqual(
            iby.parse_osm_year(
                {
                    "building:year_built": "1990",
                    "start_date": "1950",
                }
            ),
            (1990, iby.SOURCE_OSM_YEAR),
        )
        self.assertEqual(
            iby.parse_osm_year(
                {
                    "year_of_construction": "1966",
                    "construction_date": "1960",
                    "start_date": "1950",
                }
            ),
            (1966, iby.SOURCE_OSM_YEAR),
        )
        self.assertEqual(
            iby.parse_osm_year(
                {
                    "construction_date": "1957",
                    "start_date": "1950",
                }
            ),
            (1957, iby.SOURCE_OSM_YEAR),
        )
        self.assertEqual(
            iby.parse_osm_year({"start_date": "2016-03-30"}),
            (2016, iby.SOURCE_OSM_START_DATE),
        )

    def test_invalid_higher_priority_falls_back(self):
        self.assertEqual(
            iby.parse_osm_year(
                {
                    "building:year_built": "XV-XVIII вв.",
                    "year_of_construction": "19560",
                    "construction_date": "C19",
                    "start_date": "1968",
                }
            ),
            (1968, iby.SOURCE_OSM_START_DATE),
        )
        self.assertEqual(iby.parse_osm_year({}), (None, None))
        self.assertEqual(iby.parse_osm_year(None), (None, None))
        self.assertEqual(iby.parse_osm_year(["start_date"]), (None, None))


class _FakeCursor:
    def __init__(self, rows):
        self.rows = rows
        self.executed = []
        self.inserted = []

    def execute(self, sql, params=None):
        self.executed.append((sql, params))

    def fetchall(self):
        return self.rows

    def executemany(self, sql, rows):
        self.inserted.extend(rows)


class TestApplyOsmYears(unittest.TestCase):
    def test_inserts_only_valid_homes(self):
        cur = _FakeCursor(
            [
                (101, {"start_date": "1968"}),
                (102, {"building:year_built": "1990", "start_date": "1950"}),
                (103, {"start_date": "XV в."}),
                (104, None),
                (105, {"year_of_construction": "19560"}),
            ]
        )
        stats = iby.apply_osm_years(cur)
        self.assertEqual(stats["matched"], 2)
        self.assertEqual(stats[iby.SOURCE_OSM_START_DATE], 1)
        self.assertEqual(stats[iby.SOURCE_OSM_YEAR], 1)
        self.assertEqual(
            cur.inserted,
            [
                (101, 1968, iby.SOURCE_OSM_START_DATE),
                (102, 1990, iby.SOURCE_OSM_YEAR),
            ],
        )
        self.assertTrue(any("DELETE FROM building_year_match" in sql for sql, _ in cur.executed))
        self.assertTrue(
            any("LEFT JOIN building_year_match" in sql for sql, _ in cur.executed)
        )


class TestHousesSelection(unittest.TestCase):
    def test_all_registry_houses_including_type2(self):
        registry = [
            {"fias": "a", "unom": 1},
            {"fias": "b", "unom": 2},
            {"fias": "c", "unom": 3},
            {"fias": "d", "unom": 4},
        ]
        houses = {
            "a": {"guid": "g-a", "type_code": "1"},
            "b": {"guid": "g-b", "type_code": "2"},
            "c": {"guid": None, "type_code": "2"},
            "e": {"guid": "g-e", "type_code": "1"},
        }
        got = iby.houses_for_passports(registry, houses)
        self.assertEqual(set(got), {"a", "b"})


class TestSqlSchema(unittest.TestCase):
    def test_match_uses_fallback_and_polygon(self):
        sql = iby.CREATE_MATCH
        self.assertIn("COALESCE(y.building_year, y.operation_year)", sql)
        self.assertIn("year_source", sql)
        self.assertIn(iby.SOURCE_BUILDING_YEAR, sql)
        self.assertIn(iby.SOURCE_OPERATION_YEAR, sql)
        self.assertIn("ST_Intersects(b.geometry, y.geom)", sql)
        self.assertIn("y.building_year IS NOT NULL OR y.operation_year IS NOT NULL", sql)

    def test_years_table_has_source(self):
        self.assertIn("year_source", iby.CREATE_YEARS)

    def test_osm_sources_do_not_overwrite_gis(self):
        self.assertNotIn(iby.SOURCE_OSM_YEAR, iby.CREATE_MATCH)
        self.assertNotIn(iby.SOURCE_OSM_START_DATE, iby.CREATE_MATCH)
        self.assertIn("LEFT JOIN building_year_match", iby.APPLY_OSM_QUERY)
        self.assertIn("b.is_home", iby.APPLY_OSM_QUERY)
        self.assertIn("y.osm_id IS NULL", iby.APPLY_OSM_QUERY)


if __name__ == "__main__":
    unittest.main()
