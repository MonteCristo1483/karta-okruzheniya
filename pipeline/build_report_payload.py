#!/usr/bin/env python3
"""Компактный report-payload из districts/*/buildings.geojson (R3-A1).

Формат (версия 1):
  report/<district>/buildings.json.gz
    {"v": 1, "district": <id>, "buildings": [
      [id, address|null, year|null, year_source|null, height|null,
       is_home(0/1), index|null, [kind, coordinates]]
    ]}
    kind: 0 — Polygon, 1 — MultiPolygon. Порядок зданий как в geojson,
    координаты и числа сохраняются без округления.

  report/<district>/breakdown/<buildingId % 16>.json.gz
    {"v": 1, "rows": {"<buildingId>": <breakdown>}}
    Только жилые дома. Breakdown сохраняется без потерь: известные ключи
    сжимаются короткими алиасами (decode_breakdown возвращает исходный
    объект, включая v2-факторы, extras, legacy bonuses/penalties и пустой
    breakdown/None).

gzip детерминирован: compresslevel=9, mtime=0, UTF-8, без лишних пробелов.

CLI:
  python pipeline/build_report_payload.py [--data-dir web/public/data]
      [--only 380708,1275551] [--check] [--remove-geojson]
"""

from __future__ import annotations

import argparse
import gzip
import json
import os
import shutil
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_DATA_DIR = ROOT / "web" / "public" / "data"
SHARDS = 16
PAYLOAD_VERSION = 1

GEOMETRY_CODES = {"Polygon": 0, "MultiPolygon": 1}
GEOMETRY_TYPES = {0: "Polygon", 1: "MultiPolygon"}

BUILDING_KEYS = {
    "id",
    "address",
    "year",
    "year_source",
    "height",
    "is_home",
    "index",
    "breakdown",
}

# Короткие алиасы ключей breakdown. Все однозначны и не пересекаются с
# факторами/категориями/ключами access.types (transport, metro, ...).
KEY_ALIASES = {
    "base": "b",
    "index": "i",
    "version": "vr",
    "bonuses": "bn",
    "penalties": "pn",
    "flags": "fl",
    "factors": "f",
    "sign": "sg",
    "value": "v",
    "status": "st",
    "weight": "w",
    "contribution": "c",
    "distance_m": "d",
    "class": "cl",
    "radius_m": "r",
    "name": "n",
    "hazard_class": "hc",
    "year": "y",
    "rule": "rl",
    "material": "mt",
    "density_m2_per_ha": "dn",
    "sector": "se",
    "sources": "so",
    "normalizer": "nm",
    "types": "ty",
    "missing": "ms",
    "raw": "rw",
    "reason": "rs",
    "unknown_status": "us",
    "strongest": "sk",
    "bonus": "bo",
    "minutes": "mn",
    "multiplier": "ml",
    "penalty": "pe",
    "component": "cp",
    "share": "sh",
    "wind_from_deg": "wd",
    "bearing_from_source_deg": "bd",
}
REVERSE_ALIASES = {short: long for long, short in KEY_ALIASES.items()}


class PayloadError(Exception):
    """Ошибка формата/данных payload."""


def _json_bytes(value: Any) -> bytes:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode("utf-8")


def gzip_bytes(data: bytes) -> bytes:
    return gzip.compress(data, compresslevel=9, mtime=0)


def write_gzip_json(path: Path, value: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(gzip_bytes(_json_bytes(value)))


def read_gzip_json(path: Path) -> Any:
    try:
        raw = gzip.decompress(path.read_bytes())
    except OSError as exc:
        raise PayloadError(f"{path}: не читается gzip ({exc})") from exc
    try:
        return json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise PayloadError(f"{path}: некорректный JSON ({exc})") from exc


def strict_equal(a: Any, b: Any) -> bool:
    """Равенство JSON-значений с сохранением типа чисел (int/float/bool)."""
    if isinstance(a, bool) or isinstance(b, bool):
        return type(a) is type(b) and a == b
    if isinstance(a, (int, float)) or isinstance(b, (int, float)):
        if not isinstance(a, (int, float)) or not isinstance(b, (int, float)):
            return False
        return type(a) is type(b) and a == b
    if type(a) is not type(b):
        return False
    if isinstance(a, dict):
        if a.keys() != b.keys():
            return False
        return all(strict_equal(a[key], b[key]) for key in a)
    if isinstance(a, list):
        return len(a) == len(b) and all(
            strict_equal(x, y) for x, y in zip(a, b)
        )
    return a == b


def normalize_is_home(value: Any) -> bool:
    if isinstance(value, bool):
        return value
    if value in (0, 1) and not isinstance(value, str):
        return bool(value)
    raise PayloadError(f"is_home должен быть bool/0/1, получено {value!r}")


def encode_breakdown(value: Any) -> Any:
    """Сжимает ключи breakdown; значения и структура сохраняются полностью."""
    if isinstance(value, dict):
        encoded: dict[str, Any] = {}
        for key, item in value.items():
            if key in KEY_ALIASES:
                short = KEY_ALIASES[key]
            else:
                if key in REVERSE_ALIASES:
                    raise PayloadError(f"ключ breakdown конфликтует с алиасом: {key!r}")
                short = key
            encoded[short] = encode_breakdown(item)
        return encoded
    if isinstance(value, list):
        return [encode_breakdown(item) for item in value]
    return value


def decode_breakdown(value: Any) -> Any:
    if isinstance(value, dict):
        decoded: dict[str, Any] = {}
        for key, item in value.items():
            long = REVERSE_ALIASES.get(key, key)
            decoded[long] = decode_breakdown(item)
        return decoded
    if isinstance(value, list):
        return [decode_breakdown(item) for item in value]
    return value


def encode_building(feature: dict[str, Any], district_id: int, position: int) -> list[Any]:
    props = feature.get("properties")
    if not isinstance(props, dict):
        raise PayloadError(f"{district_id}#{position}: нет properties")
    extra = set(props) - BUILDING_KEYS
    if extra:
        raise PayloadError(
            f"{district_id}#{position}: неизвестные свойства {sorted(extra)}"
        )
    building_id = props.get("id")
    if not isinstance(building_id, int) or isinstance(building_id, bool):
        raise PayloadError(f"{district_id}#{position}: id должен быть int")
    geometry = feature.get("geometry")
    if not isinstance(geometry, dict):
        raise PayloadError(f"{district_id}#{building_id}: нет geometry")
    kind = GEOMETRY_CODES.get(geometry.get("type"))
    if kind is None:
        raise PayloadError(
            f"{district_id}#{building_id}: тип geometry {geometry.get('type')!r} не поддерживается"
        )
    coordinates = geometry.get("coordinates")
    if not isinstance(coordinates, list):
        raise PayloadError(f"{district_id}#{building_id}: нет coordinates")
    home = normalize_is_home(props.get("is_home"))
    return [
        building_id,
        props.get("address"),
        props.get("year"),
        props.get("year_source"),
        props.get("height"),
        1 if home else 0,
        props.get("index"),
        [kind, coordinates],
    ]


def decode_building(row: Any) -> dict[str, Any]:
    if not isinstance(row, list) or len(row) != 8:
        raise PayloadError("запись здания должна быть массивом из 8 полей")
    (
        building_id,
        address,
        year,
        year_source,
        height,
        home_flag,
        index,
        geometry,
    ) = row
    if not isinstance(building_id, int) or isinstance(building_id, bool):
        raise PayloadError("id здания должен быть int")
    if home_flag not in (0, 1):
        raise PayloadError("is_home должен быть 0/1")
    if not isinstance(geometry, list) or len(geometry) != 2:
        raise PayloadError("geometry должна быть [kind, coordinates]")
    kind, coordinates = geometry
    geom_type = GEOMETRY_TYPES.get(kind)
    if geom_type is None:
        raise PayloadError(f"неизвестный kind geometry: {kind!r}")
    if not isinstance(coordinates, list):
        raise PayloadError("coordinates должны быть массивом")
    return {
        "properties": {
            "id": building_id,
            "index": index,
            "address": address,
            "year": year,
            "year_source": year_source,
            "height": height,
            "is_home": bool(home_flag),
        },
        "geometry": {"type": geom_type, "coordinates": coordinates},
    }


def split_source_feature(
    feature: dict[str, Any], district_id: int, position: int
) -> tuple[dict[str, Any], Any]:
    """Разделяет исходный feature на компактную часть здания и breakdown."""
    props = feature.get("properties")
    if not isinstance(props, dict):
        raise PayloadError(f"{district_id}#{position}: нет properties")
    extra = set(props) - BUILDING_KEYS
    if extra:
        raise PayloadError(
            f"{district_id}#{position}: неизвестные свойства {sorted(extra)}"
        )
    building = {
        "properties": {
            "id": props.get("id"),
            "index": props.get("index"),
            "address": props.get("address"),
            "year": props.get("year"),
            "year_source": props.get("year_source"),
            "height": props.get("height"),
            "is_home": normalize_is_home(props.get("is_home")),
        },
        "geometry": feature.get("geometry"),
    }
    return building, props.get("breakdown")


def build_district_payload(
    district_id: int, geojson: Any
) -> tuple[dict[str, Any], list[dict[str, Any]] | None, dict[str, int]]:
    if not isinstance(geojson, dict):
        raise PayloadError(f"{district_id}: geojson должен быть объектом")
    features = geojson.get("features")
    if not isinstance(features, list):
        raise PayloadError(f"{district_id}: нет features")
    buildings: list[list[Any]] = []
    shards: list[dict[str, Any]] = [{} for _ in range(SHARDS)]
    seen_ids: set[int] = set()
    homes = 0
    for position, feature in enumerate(features):
        if not isinstance(feature, dict):
            raise PayloadError(f"{district_id}#{position}: feature не объект")
        props = feature.get("properties") or {}
        building_id = props.get("id")
        if building_id in seen_ids:
            raise PayloadError(f"{district_id}: дублирующийся id {building_id}")
        if isinstance(building_id, int) and not isinstance(building_id, bool):
            seen_ids.add(building_id)
        row = encode_building(feature, district_id, position)
        buildings.append(row)
        home = normalize_is_home(props.get("is_home"))
        breakdown = props.get("breakdown")
        if home:
            homes += 1
            shards[building_id % SHARDS][str(building_id)] = encode_breakdown(
                breakdown
            )
        elif breakdown is not None:
            raise PayloadError(
                f"{district_id}#{building_id}: breakdown у не-жилого здания"
            )
    payload = {
        "v": PAYLOAD_VERSION,
        "district": district_id,
        "buildings": buildings,
    }
    shard_payloads = (
        [{"v": PAYLOAD_VERSION, "rows": rows} for rows in shards]
        if homes
        else None
    )
    stats = {
        "buildings": len(buildings),
        "homes": homes,
    }
    return payload, shard_payloads, stats


def decode_buildings_payload(payload: Any, district_id: int) -> list[dict[str, Any]]:
    if not isinstance(payload, dict):
        raise PayloadError(f"{district_id}: buildings.json.gz должен быть объектом")
    if payload.get("v") != PAYLOAD_VERSION:
        raise PayloadError(f"{district_id}: неверная версия payload")
    if payload.get("district") != district_id:
        raise PayloadError(f"{district_id}: district в payload не совпадает")
    rows = payload.get("buildings")
    if not isinstance(rows, list):
        raise PayloadError(f"{district_id}: нет массива buildings")
    return [decode_building(row) for row in rows]


def _remove_path(path: Path) -> None:
    if path.is_dir():
        shutil.rmtree(path)
    elif path.exists():
        path.unlink()


def write_district_payload(
    report_root: Path,
    district_id: int,
    buildings_payload: dict[str, Any],
    shard_payloads: list[dict[str, Any]] | None,
) -> None:
    report_root.mkdir(parents=True, exist_ok=True)
    target = report_root / str(district_id)
    tmp_dir = report_root / f".tmp-{district_id}-{os.getpid()}"
    backup = report_root / f".old-{district_id}-{os.getpid()}"
    _remove_path(tmp_dir)
    _remove_path(backup)
    tmp_dir.mkdir(parents=True)
    try:
        write_gzip_json(tmp_dir / "buildings.json.gz", buildings_payload)
        if shard_payloads is not None:
            breakdown_dir = tmp_dir / "breakdown"
            breakdown_dir.mkdir()
            for shard, payload in enumerate(shard_payloads):
                write_gzip_json(breakdown_dir / f"{shard}.json.gz", payload)
        had_old = target.exists()
        if had_old:
            os.replace(target, backup)
        try:
            os.replace(tmp_dir, target)
        except BaseException:
            if had_old and backup.exists() and not target.exists():
                os.replace(backup, target)
            raise
        _remove_path(backup)
    except BaseException:
        _remove_path(tmp_dir)
        raise


def load_manifest_districts(data_dir: Path) -> list[int]:
    manifest_path = data_dir / "districts" / "manifest.json"
    if not manifest_path.is_file():
        raise PayloadError(f"Не найден манифест районов: {manifest_path}")
    try:
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise PayloadError(f"{manifest_path}: не читается ({exc})") from exc
    districts = manifest.get("districts") if isinstance(manifest, dict) else None
    if not isinstance(districts, list) or not districts:
        raise PayloadError(f"{manifest_path}: пустой список districts")
    ids: list[int] = []
    for item in districts:
        district_id = item.get("id") if isinstance(item, dict) else None
        if not isinstance(district_id, int) or isinstance(district_id, bool):
            raise PayloadError(f"{manifest_path}: некорректный id района {district_id!r}")
        if district_id in ids:
            raise PayloadError(f"{manifest_path}: дублирующийся район {district_id}")
        ids.append(district_id)
    return ids


def load_source_geojson(data_dir: Path, district_id: int) -> tuple[Path, Any]:
    path = data_dir / "districts" / str(district_id) / "buildings.geojson"
    if not path.is_file():
        raise PayloadError(f"Нет исходного geojson: {path}")
    try:
        with path.open("r", encoding="utf-8") as fh:
            return path, json.load(fh)
    except (OSError, json.JSONDecodeError) as exc:
        raise PayloadError(f"{path}: не читается ({exc})") from exc


def check_district(
    data_dir: Path, district_id: int
) -> dict[str, int]:
    """Сверяет report-payload района с исходным geojson без потерь."""
    source_path, geojson = load_source_geojson(data_dir, district_id)
    report_dir = data_dir / "report" / str(district_id)
    if not report_dir.is_dir():
        raise PayloadError(f"{district_id}: нет каталога report/{district_id}")

    features = geojson.get("features") if isinstance(geojson, dict) else None
    if not isinstance(features, list):
        raise PayloadError(f"{district_id}: в geojson нет features")

    homes_expected = 0
    for feature in features:
        props = feature.get("properties") if isinstance(feature, dict) else None
        if not isinstance(props, dict):
            raise PayloadError(f"{district_id}: feature без properties")
        if normalize_is_home(props.get("is_home")):
            homes_expected += 1

    expected_entries = {"buildings.json.gz"}
    if homes_expected:
        expected_entries.add("breakdown")
    entries = {entry.name for entry in report_dir.iterdir()}
    if entries != expected_entries:
        raise PayloadError(
            f"{district_id}: состав report/{district_id} не совпадает: "
            f"лишние={sorted(entries - expected_entries)}, "
            f"нет={sorted(expected_entries - entries)}"
        )

    buildings_payload = read_gzip_json(report_dir / "buildings.json.gz")
    decoded_buildings = decode_buildings_payload(buildings_payload, district_id)
    if len(decoded_buildings) != len(features):
        raise PayloadError(
            f"{district_id}: зданий в payload {len(decoded_buildings)}, "
            f"в geojson {len(features)}"
        )

    expected_breakdowns: dict[str, Any] = {}
    for position, (feature, decoded) in enumerate(zip(features, decoded_buildings)):
        source_building, breakdown = split_source_feature(
            feature, district_id, position
        )
        if not strict_equal(decoded, source_building):
            raise PayloadError(
                f"{district_id}#{position} (id={source_building['properties']['id']}): "
                "здание в payload не совпадает с geojson"
            )
        if source_building["properties"]["is_home"]:
            building_id = str(source_building["properties"]["id"])
            expected_breakdowns[building_id] = breakdown
        elif breakdown is not None:
            raise PayloadError(
                f"{district_id}#{source_building['properties']['id']}: "
                "breakdown у не-жилого здания"
            )

    breakdown_gz_bytes = 0
    shards_checked = 0
    if homes_expected:
        breakdown_dir = report_dir / "breakdown"
        if not breakdown_dir.is_dir():
            raise PayloadError(f"{district_id}: нет каталога breakdown")
        actual_files = sorted(entry.name for entry in breakdown_dir.iterdir())
        expected_files = sorted(f"{shard}.json.gz" for shard in range(SHARDS))
        if actual_files != expected_files:
            raise PayloadError(
                f"{district_id}: breakdown должен содержать ровно {SHARDS} шардов; "
                f"получено {actual_files[:5]}... ({len(actual_files)})"
            )
        seen: set[str] = set()
        for shard in range(SHARDS):
            shard_path = breakdown_dir / f"{shard}.json.gz"
            breakdown_gz_bytes += shard_path.stat().st_size
            payload = read_gzip_json(shard_path)
            if not isinstance(payload, dict) or payload.get("v") != PAYLOAD_VERSION:
                raise PayloadError(f"{district_id}: шард {shard}: неверный формат")
            rows = payload.get("rows")
            if not isinstance(rows, dict):
                raise PayloadError(f"{district_id}: шард {shard}: нет rows")
            shards_checked += 1
            for building_id_str, encoded in rows.items():
                if not isinstance(building_id_str, str) or not building_id_str.isdigit():
                    raise PayloadError(
                        f"{district_id}: шард {shard}: некорректный id {building_id_str!r}"
                    )
                building_id = int(building_id_str)
                if building_id % SHARDS != shard:
                    raise PayloadError(
                        f"{district_id}: id {building_id} лежит не в своём шарде {shard}"
                    )
                if building_id_str in seen:
                    raise PayloadError(
                        f"{district_id}: id {building_id} встречается в шардах дважды"
                    )
                seen.add(building_id_str)
                if building_id_str not in expected_breakdowns:
                    raise PayloadError(
                        f"{district_id}: в breakdown лишний id {building_id}"
                    )
                decoded_breakdown = decode_breakdown(encoded)
                if not strict_equal(
                    decoded_breakdown, expected_breakdowns[building_id_str]
                ):
                    raise PayloadError(
                        f"{district_id}: breakdown дома {building_id} не совпадает"
                    )
        missing = set(expected_breakdowns) - seen
        if missing:
            raise PayloadError(
                f"{district_id}: breakdown не покрывает жилые дома: {sorted(missing)[:5]}"
            )

    buildings_gz_bytes = (report_dir / "buildings.json.gz").stat().st_size
    return {
        "buildings": len(features),
        "homes": homes_expected,
        "source_bytes": source_path.stat().st_size,
        "buildings_gz_bytes": buildings_gz_bytes,
        "breakdown_gz_bytes": breakdown_gz_bytes,
        "shards": shards_checked,
    }


def _format_mb(value: int) -> str:
    return f"{value / (1024 * 1024):.1f} МБ"


def _print_stats(prefix: str, stats: dict[str, int], extra: str = "") -> None:
    source = stats.get("source_bytes", 0)
    buildings_gz = stats.get("buildings_gz_bytes", 0)
    breakdown_gz = stats.get("breakdown_gz_bytes", 0)
    payload = buildings_gz + breakdown_gz
    suffix = f" {extra}" if extra else ""
    print(
        f"{prefix}: районов={stats['districts']} зданий={stats['buildings']} "
        f"жилых={stats['homes']} исходник={_format_mb(source)} "
        f"payload={_format_mb(payload)} "
        f"(buildings={_format_mb(buildings_gz)}, breakdown={_format_mb(breakdown_gz)}) "
        f"шардов={stats.get('shards', 0)}{suffix}"
    )


def generate(
    data_dir: Path,
    district_ids: list[int],
    all_manifest_ids: list[int],
    full_run: bool,
    remove_geojson: bool,
) -> dict[str, int]:
    report_root = data_dir / "report"
    totals = {
        "districts": 0,
        "buildings": 0,
        "homes": 0,
        "source_bytes": 0,
        "buildings_gz_bytes": 0,
        "breakdown_gz_bytes": 0,
        "shards": 0,
        "removed_geojson": 0,
    }
    for district_id in district_ids:
        source_path, geojson = load_source_geojson(data_dir, district_id)
        buildings_payload, shard_payloads, district_stats = build_district_payload(
            district_id, geojson
        )
        write_district_payload(
            report_root, district_id, buildings_payload, shard_payloads
        )
        if remove_geojson:
            # Удаляем исходник только после полной сверки записанного payload.
            check_district(data_dir, district_id)
            source_path.unlink()
            totals["removed_geojson"] += 1
        district_report = report_root / str(district_id)
        totals["districts"] += 1
        totals["buildings"] += district_stats["buildings"]
        totals["homes"] += district_stats["homes"]
        totals["source_bytes"] += source_path.stat().st_size if source_path.exists() else 0
        totals["buildings_gz_bytes"] += (
            district_report / "buildings.json.gz"
        ).stat().st_size
        breakdown_dir = district_report / "breakdown"
        if breakdown_dir.is_dir():
            shard_files = list(breakdown_dir.glob("*.json.gz"))
            totals["breakdown_gz_bytes"] += sum(
                item.stat().st_size for item in shard_files
            )
            totals["shards"] += len(shard_files)
    if full_run:
        valid_names = {str(district_id) for district_id in all_manifest_ids}
        if report_root.is_dir():
            for entry in list(report_root.iterdir()):
                if entry.name.startswith((".tmp-", ".old-")):
                    _remove_path(entry)
                elif entry.name not in valid_names:
                    _remove_path(entry)
    return totals


def check(
    data_dir: Path, district_ids: list[int]
) -> dict[str, int]:
    totals = {
        "districts": 0,
        "buildings": 0,
        "homes": 0,
        "source_bytes": 0,
        "buildings_gz_bytes": 0,
        "breakdown_gz_bytes": 0,
        "shards": 0,
    }
    for district_id in district_ids:
        try:
            stats = check_district(data_dir, district_id)
        except PayloadError as exc:
            raise PayloadError(f"район {district_id}: {exc}") from exc
        totals["districts"] += 1
        for key in totals:
            if key != "districts":
                totals[key] += stats[key]
    return totals


def parse_only(value: str | None) -> list[int]:
    if not value:
        return []
    result: list[int] = []
    for chunk in value.split(","):
        chunk = chunk.strip()
        if not chunk:
            continue
        if not chunk.isdigit():
            raise PayloadError(f"--only: ожидаются числовые id, получено {chunk!r}")
        district_id = int(chunk)
        if district_id not in result:
            result.append(district_id)
    return result


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Компактный report-payload из districts/*/buildings.geojson"
    )
    parser.add_argument(
        "--data-dir",
        default=str(DEFAULT_DATA_DIR),
        help="каталог web/public/data (по умолчанию)",
    )
    parser.add_argument(
        "--only",
        action="append",
        default=[],
        help="id районов через запятую (можно повторять)",
    )
    parser.add_argument(
        "--check",
        action="store_true",
        help="сверить payload с исходным geojson, ничего не записывая",
    )
    parser.add_argument(
        "--remove-geojson",
        action="store_true",
        help="удалить districts/<id>/buildings.geojson после записи и проверки",
    )
    args = parser.parse_args(argv)

    if args.check and args.remove_geojson:
        parser.error("--remove-geojson несовместим с --check")

    data_dir = Path(args.data_dir).resolve()
    try:
        all_ids = load_manifest_districts(data_dir)
        only_args = args.only
        if only_args:
            requested: list[int] = []
            for item in only_args:
                for district_id in parse_only(item):
                    if district_id not in requested:
                        requested.append(district_id)
            unknown = [item for item in requested if item not in all_ids]
            if unknown:
                raise PayloadError(f"--only: нет районов в манифесте: {unknown}")
            selected = [item for item in all_ids if item in set(requested)]
        else:
            selected = all_ids
        if args.check:
            stats = check(data_dir, selected)
            _print_stats("check OK", stats)
            return 0
        totals = generate(
            data_dir,
            selected,
            all_ids,
            full_run=not only_args,
            remove_geojson=args.remove_geojson,
        )
        extra = (
            f"удалено geojson={totals['removed_geojson']}"
            if args.remove_geojson
            else ""
        )
        _print_stats("готово", totals, extra)
        return 0
    except PayloadError as exc:
        print(f"ОШИБКА: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
