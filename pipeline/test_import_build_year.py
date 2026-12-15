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


if __name__ == "__main__":
    unittest.main()
