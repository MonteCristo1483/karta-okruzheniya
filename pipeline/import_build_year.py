#!/usr/bin/env python3
"""M8: год постройки зданий — ГИС ЖКХ (dom.gosuslugi.ru) + адресный реестр data.mos.ru.

Источники (публичные API, без ключей; проверено живыми запросами 13.11.2026):
  1. Адресный реестр data.mos.ru (набор 60562, data/raw/mos_areestr_full.zip):
     фильтр по DISTRICT (подстрока) и типу объекта «здание» ->
     UNOM, N_FIAS (house-GUID ФИАС), Centroid (lon/lat).
  2. Пакетный обмен FIAS -> внутренний GUID дома ГИС ЖКХ:
     GET /homemanagement/.../houses/searchByFiasHouseCodeList/{fias1,fias2,...}
     (больше ~200 кодов в URI -> HTTP 414; берём пачки по 100).
  3. Паспорт дома: GET /homemanagement/.../houses/public/{typeCode}/{guid}
     -> buildingYear, operationYear, planSeries, intWallMaterialList.
     Покрывает только дома с паспортами (МКД/частные); офиски и прочие
     нежилые здания в ГИС ЖКХ отсутствуют — для Пресни это ~40% реестра.
  4. PostGIS: таблица building_years (точки реестра + год) и spatial join
     к buildings_presnya -> building_year_match (osm_id, year, distance_m),
     ближайший объект в пределах 50 м или точка реестра внутри полигона.
     Если buildingYear пуст, берётся operationYear как fallback с пометкой
     year_source = 'gis_operation_year' (в UI/экспорте источник сохраняется).
  5. OSM-теги (фаза osm / конец load): для жилых домов без года ГИС ЖКХ
     (нет строки в building_year_match) год берётся из tags с приоритетом
     building:year_built -> year_of_construction -> construction_date ->
     start_date. Берётся ведущий 4-значный год 1700..2100 (в т.ч. из
     YYYY-MM-DD / «1980s»; 5+ цифр подряд отвергаются). Источник:
     'osm_start_date' для start_date, 'osm_year' для остальных ключей.
     ГИС ЖКХ никогда не перезаписывается; distance_m = NULL (пространственной
     привязки нет, в promotion reclassify_homes такие строки не участвуют).

Фазы (по одной или все разом): registry -> exchange -> passports -> load -> osm.
Кэш паспортов: data/processed/build_year_cache.ndjson — прерывание
и повторный запуск passports докачивают только недостающее.

Требования: PostGIS из docker compose (как у остальных импортов).
"""

from __future__ import annotations

import json
import re
import sys
import threading
import time
import zipfile
import csv
import io
from pathlib import Path

import psycopg
import requests

ROOT = Path(__file__).resolve().parent.parent
REGISTRY_ZIP = ROOT / "data" / "raw" / "mos_areestr_full.zip"
PROC = ROOT / "data" / "processed"
REGISTRY_JSON = PROC / "moscow_registry.json"
HOUSES_JSON = PROC / "moscow_houses.json"
PASSPORT_CACHE = PROC / "build_year_cache.ndjson"
from db import DB_DSN

GIS_ZHKH = "https://dom.gosuslugi.ru"
BATCH_URL = (
    GIS_ZHKH
    + "/homemanagement/api/rest/services/houses/public/houses"
    + "/searchByFiasHouseCodeList/{}?useReadOnlyDataSource=true"
)
PASSPORT_URL = (
    GIS_ZHKH
    + "/homemanagement/api/rest/services/houses/public/{type}/{guid}"
    + "?useReadOnlyDataSource=true"
)
BATCH_SIZE = 100  # 300 кодов -> HTTP 414 Request-URI Too Large
BATCH_PAUSE = 0.2  # сек между пачками
PASSPORT_THREADS = 10
PASSPORT_PAUSE = 0.15  # сек между запросами в потоке
PASSPORT_RETRIES = 3
MATCH_RADIUS_M = 50
MIN_YEAR = 1700
MAX_YEAR = 2100
SOURCE_BUILDING_YEAR = "gis_building_year"
SOURCE_OPERATION_YEAR = "gis_operation_year"
SOURCE_OSM_START_DATE = "osm_start_date"
SOURCE_OSM_YEAR = "osm_year"
OSM_SOURCES = (SOURCE_OSM_START_DATE, SOURCE_OSM_YEAR)
# Приоритет ключей OSM: более специфичные теги года раньше start_date.
OSM_YEAR_KEYS = (
    ("building:year_built", SOURCE_OSM_YEAR),
    ("year_of_construction", SOURCE_OSM_YEAR),
    ("construction_date", SOURCE_OSM_YEAR),
    ("start_date", SOURCE_OSM_START_DATE),
)
YEAR_PREFIX_RE = re.compile(r"^(\d{4})(?!\d)")

HEADERS = {"Accept": "application/json", "User-Agent": "Mozilla/5.0"}

CENTROID_RE = re.compile(r"coordinates=\[([\d.]+),\s*([\d.]+)\]")

# ---------------------------------------------------------------------------
# Фаза 1: адресный реестр -> точки с FIAS
# ---------------------------------------------------------------------------


def read_registry(district_substr: str) -> list[dict]:
    """Фильтр реестра по DISTRICT и типу «здание».

    Возвращает список {unom, fias, lon, lat, address}, уникальный по fias.
    """
    rows: list[dict] = []
    seen: set[str] = set()
    with zipfile.ZipFile(REGISTRY_ZIP) as z:
        with z.open(z.namelist()[0]) as f:
            reader = csv.reader(
                io.TextIOWrapper(f, encoding="utf-8-sig", errors="replace"),
                delimiter=";",
            )
            header = [h.strip('"') for h in next(reader)]
            i_dist = header.index("DISTRICT")
            i_type = header.index("Object type")
            i_unom = header.index("UNOM")
            i_addr = header.index("ADDRESS")
            i_fias = header.index("N_FIAS")
            i_cen = header.index("Centroid")
            for row in reader:
                if len(row) <= i_cen:
                    continue
                if district_substr not in row[i_dist] or row[i_type] != "здание":
                    continue
                fias = row[i_fias].strip().lower()
                m = CENTROID_RE.search(row[i_cen])
                if not fias or fias in seen or not m:
                    continue
                seen.add(fias)
                rows.append(
                    {
                        "unom": int(row[i_unom]),
                        "fias": fias,
                        "lon": float(m.group(1)),
                        "lat": float(m.group(2)),
                        "address": row[i_addr],
                    }
                )
    return rows


# ---------------------------------------------------------------------------
# Фаза 2: пакетный обмен FIAS -> GUID дома
# ---------------------------------------------------------------------------


def exchange_batch(codes: list[str]) -> dict:
    url = BATCH_URL.format(",".join(codes))
    for attempt in range(PASSPORT_RETRIES):
        try:
            r = requests.get(url, headers=HEADERS, timeout=60)
            if r.status_code == 200:
                return r.json()
            time.sleep(1.5 * (attempt + 1))
        except requests.RequestException:
            time.sleep(1.5 * (attempt + 1))
    print(f"WARN: пачка из {len(codes)} кодов не ответила, пропуск", file=sys.stderr)
    return {}


def exchange(fias_list: list[str]) -> dict:
    """{fias_lower: {guid, type_code, address, cadastre}} для найденных домов."""
    found: dict[str, dict] = {}
    for prev in (PROC / "presnya_houses.json", HOUSES_JSON):
        if prev.exists():
            try:
                found.update(json.loads(prev.read_text(encoding="utf-8")))
            except Exception:
                pass
    todo = [f for f in fias_list if f not in found]
    batches = [todo[i : i + BATCH_SIZE] for i in range(0, len(todo), BATCH_SIZE)]
    print(f"  exchange: уже известно {len(found)}, к обмену {len(todo)} кодов ({len(batches)} пачек)")
    if not batches:
        return found
    lock = threading.Lock()
    idx = {"i": 0, "done_batches": 0}

    def ex_worker() -> None:
        while True:
            with lock:
                bi = idx["i"]
                if bi >= len(batches):
                    return
                idx["i"] += 1
                batch = batches[bi]
            url = BATCH_URL.format(",".join(batch))
            data = {}
            for attempt in range(PASSPORT_RETRIES):
                try:
                    r = session().get(url, headers=HEADERS, timeout=60)
                    if r.status_code == 200:
                        data = r.json()
                        break
                    time.sleep(1.5 * (attempt + 1))
                except requests.RequestException:
                    time.sleep(1.5 * (attempt + 1))
            parsed: dict[str, dict] = {}
            for h in data.get("houseList") or []:
                house = h.get("house") or {}
                fias = (house.get("code") or "").lower()
                if fias:
                    parsed[fias] = {
                        "guid": h.get("guid"),
                        "type_code": (h.get("houseType") or {}).get("code"),
                        "address": h.get("formattedAddress"),
                        "cadastre": h.get("cadastreNumber"),
                    }
            with lock:
                found.update(parsed)
                idx["done_batches"] += 1
                db = idx["done_batches"]
                if db % 25 == 0 or db == len(batches):
                    print(f"  exchange: пачек {db}/{len(batches)}, найдено домов {len(found)}")
            time.sleep(BATCH_PAUSE)

    threads = [threading.Thread(target=ex_worker) for _ in range(4)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    return found


# ---------------------------------------------------------------------------
# Фаза 3: паспорта домов (кэшируемо, многопоточно)
# ---------------------------------------------------------------------------

_tls = threading.local()


def session() -> requests.Session:
    """keep-alive-сессия на поток (WinError 10048 при пуле по умолчанию)."""
    s = getattr(_tls, "s", None)
    if s is None:
        s = requests.Session()
        _tls.s = s
    return s


def normalize_year(value) -> int | None:
    """Год из паспорта/кэша -> int в допустимом диапазоне, иначе None."""
    if value is None or isinstance(value, bool):
        return None
    try:
        year = int(value)
    except (TypeError, ValueError):
        return None
    if year < MIN_YEAR or year > MAX_YEAR:
        return None
    return year


def parse_osm_year_value(value) -> int | None:
    """Ведущий 4-значный год из значения OSM-тега в диапазоне 1700..2100.

    Принимает число или строку «1970», «1970-01-01», «1980s»; 5+ цифр
    подряд («19560») и нечисловые значения («XV-XVIII вв.») отвергаются.
    """
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, int):
        return normalize_year(value)
    if not isinstance(value, str):
        return None
    match = YEAR_PREFIX_RE.match(value.strip())
    if not match:
        return None
    return normalize_year(int(match.group(1)))


def parse_osm_year(tags) -> tuple[int | None, str | None]:
    """(год, year_source) из OSM tags по приоритету ключей."""
    if not isinstance(tags, dict):
        return None, None
    for key, source in OSM_YEAR_KEYS:
        year = parse_osm_year_value(tags.get(key))
        if year is not None:
            return year, source
    return None, None


def resolve_year(
    building_year, operation_year
) -> tuple[int | None, str | None]:
    """Год постройки; operation_year — только fallback, с источником.

    Возвращает (год, year_source). operation_year никогда не отдаётся как
    gis_building_year — потребители видят источник и могут пометить его.
    """
    by = normalize_year(building_year)
    if by is not None:
        return by, SOURCE_BUILDING_YEAR
    op = normalize_year(operation_year)
    if op is not None:
        return op, SOURCE_OPERATION_YEAR
    return None, None


def passport_record(fias: str, passport: dict | None) -> dict:
    """Нормализует ответ паспорта ГИС ЖКХ в запись кэша."""
    rec: dict = {"fias": fias, "found": passport is not None}
    if passport is not None:
        rec["building_year"] = normalize_year(passport.get("buildingYear"))
        rec["operation_year"] = normalize_year(passport.get("operationYear"))
        rec["series"] = passport.get("planSeries")
        rec["material"] = material_str(passport.get("intWallMaterialList"))
    return rec


def houses_for_passports(
    registry: list[dict], houses: dict[str, dict]
) -> dict[str, dict]:
    """Все дома ГИС ЖКХ из реестра (без сужения до ближайшего DISTINCT ON)."""
    registry_fias = {r["fias"] for r in registry}
    return {
        fias: house
        for fias, house in houses.items()
        if fias in registry_fias and house.get("guid")
    }


def material_str(value) -> str | None:
    if not value:
        return None
    if isinstance(value, list):
        parts = []
        for m in value:
            if isinstance(m, dict):
                parts.append(str(m.get("value") or m.get("name") or ""))
            else:
                parts.append(str(m))
        return ", ".join(p for p in parts if p) or None
    return str(value)


def fetch_passport(type_code: str, guid: str) -> dict | None:
    url = PASSPORT_URL.format(type=type_code, guid=guid)
    for attempt in range(PASSPORT_RETRIES):
        try:
            r = session().get(url, headers=HEADERS, timeout=60)
            if r.status_code == 200:
                return r.json()
            if r.status_code in (404, 400):
                return None
            time.sleep(1.5 * (attempt + 1))
        except requests.RequestException:
            time.sleep(1.5 * (attempt + 1))
    return None


def passports(houses: dict[str, dict]) -> dict[str, dict]:
    """{fias: паспорт-поля}. Докачивает недостающее из PASSPORT_CACHE."""
    cache: dict[str, dict] = {}
    if PASSPORT_CACHE.exists():
        for line in PASSPORT_CACHE.read_text(encoding="utf-8").splitlines():
            if line.strip():
                rec = json.loads(line)
                cache[rec["fias"]] = rec
    todo = [f for f, h in houses.items() if h.get("guid") and f not in cache]
    print(f"passports: в кэше {len(cache)}, к загрузке {len(todo)}")

    lock = threading.Lock()
    counter = {"done": 0}
    todo_iter = iter(todo)

    def worker() -> None:
        while True:
            with lock:
                fias = next(todo_iter, None)
            if fias is None:
                return
            h = houses[fias]
            p = fetch_passport(h["type_code"], h["guid"])
            rec = passport_record(fias, p)
            with lock:
                cache[fias] = rec
                with PASSPORT_CACHE.open("a", encoding="utf-8") as fh:
                    fh.write(json.dumps(rec, ensure_ascii=False) + "\n")
                counter["done"] += 1
                if counter["done"] % 100 == 0:
                    print(f"  passports: {counter['done']}/{len(todo)}")
            time.sleep(PASSPORT_PAUSE)

    threads = [threading.Thread(target=worker) for _ in range(PASSPORT_THREADS)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    return cache


# ---------------------------------------------------------------------------
# Фаза 4: PostGIS — building_years + spatial join к buildings_presnya
# ---------------------------------------------------------------------------

def filter_registry_near_homes(rows: list[dict]) -> list[dict]:
    """Оставляет точки реестра в 50 м от любых зданий Москвы или внутри них.

    Префильтр не зависит от старого is_home: дома, которые станут жилыми
    после переклассификации по паспорту, тоже получают шанс на паспорт.
    """
    if not rows:
        return []
    with psycopg.connect(DB_DSN) as conn, conn.cursor() as cur:
        cur.execute(
            "CREATE TEMP TABLE tmp_reg (fias TEXT, lon DOUBLE PRECISION, lat DOUBLE PRECISION, geom GEOMETRY(Point, 4326))"
        )
        with cur.copy("COPY tmp_reg (fias, lon, lat) FROM STDIN") as copy:
            for r in rows:
                copy.write_row((r["fias"], r["lon"], r["lat"]))
        cur.execute("UPDATE tmp_reg SET geom = ST_SetSRID(ST_MakePoint(lon, lat), 4326)")
        cur.execute("CREATE INDEX ON tmp_reg USING GIST (geom)")
        cur.execute(
            f"""
            SELECT DISTINCT r.fias
            FROM tmp_reg r
            JOIN moscow m ON ST_Intersects(r.geom, m.geometry)
            JOIN buildings b
              ON b.geometry && ST_Expand(r.geom, 0.0009)
             AND (ST_Intersects(r.geom, b.geometry)
                  OR ST_DWithin(
                        ST_PointOnSurface(b.geometry)::geography,
                        r.geom::geography,
                        {MATCH_RADIUS_M}
                     ))
            """
        )
        keep = {row[0] for row in cur.fetchall()}
    return [r for r in rows if r["fias"] in keep]


CREATE_YEARS = """
CREATE TABLE building_years (
    fias_guid      TEXT PRIMARY KEY,
    unom           BIGINT,
    address        TEXT,
    building_year  SMALLINT,
    operation_year SMALLINT,
    year_source    TEXT,
    series         TEXT,
    material       TEXT,
    geom           GEOMETRY(POINT, 4326) NOT NULL
)
"""

CREATE_MATCH = f"""
CREATE TABLE building_year_match AS
SELECT DISTINCT ON (b.osm_id)
       b.osm_id,
       COALESCE(y.building_year, y.operation_year) AS building_year,
       CASE WHEN y.building_year IS NOT NULL
            THEN '{SOURCE_BUILDING_YEAR}'
            ELSE '{SOURCE_OPERATION_YEAR}' END AS year_source,
       CASE WHEN ST_Intersects(b.geometry, y.geom) THEN 0
            ELSE round(ST_DistanceSphere(ST_PointOnSurface(b.geometry), y.geom))
       END AS distance_m
FROM buildings b
JOIN moscow m ON ST_Intersects(b.geometry, m.geometry)
JOIN building_years y
  ON (y.building_year IS NOT NULL OR y.operation_year IS NOT NULL)
 AND y.geom && ST_Expand(b.geometry, 0.0009)
 AND (
       ST_Intersects(b.geometry, y.geom)
       OR ST_DWithin(
            ST_PointOnSurface(b.geometry)::geography,
            y.geom::geography,
            {MATCH_RADIUS_M}
          )
     )
ORDER BY b.osm_id,
         CASE WHEN y.building_year IS NOT NULL THEN 0 ELSE 1 END,
         ST_DistanceSphere(ST_PointOnSurface(b.geometry), y.geom)
"""

APPLY_OSM_QUERY = """
SELECT b.osm_id, b.tags
FROM buildings b
JOIN moscow m ON ST_Intersects(b.geometry, m.geometry)
LEFT JOIN building_year_match y ON y.osm_id = b.osm_id
WHERE b.is_home
  AND y.osm_id IS NULL
  AND b.tags IS NOT NULL
"""


def apply_osm_years(cur) -> dict:
    """Добавить OSM-год жилым домам без года ГИС ЖКХ (идемпотентно).

    Старые osm-* строки пересоздаются; строки gis_* не трогаются, так как
    кандидаты выбираются только без строки в building_year_match.
    """
    cur.execute(
        "DELETE FROM building_year_match WHERE year_source = ANY(%s)",
        (list(OSM_SOURCES),),
    )
    cur.execute(APPLY_OSM_QUERY)
    rows: list[tuple[int, int, str]] = []
    by_source = {source: 0 for source in OSM_SOURCES}
    for osm_id, tags in cur.fetchall():
        year, source = parse_osm_year(tags)
        if year is None or source is None:
            continue
        rows.append((int(osm_id), year, source))
        by_source[source] += 1
    if rows:
        cur.executemany(
            """
            INSERT INTO building_year_match
                (osm_id, building_year, year_source, distance_m)
            VALUES (%s, %s, %s, NULL)
            """,
            rows,
        )
    return {
        "matched": len(rows),
        SOURCE_OSM_START_DATE: by_source[SOURCE_OSM_START_DATE],
        SOURCE_OSM_YEAR: by_source[SOURCE_OSM_YEAR],
    }


def load_db(registry: list[dict], houses: dict, cache: dict) -> None:
    with psycopg.connect(DB_DSN) as conn, conn.cursor() as cur:
        cur.execute("DROP TABLE IF EXISTS building_year_match")
        cur.execute("DROP TABLE IF EXISTS building_years")
        cur.execute(CREATE_YEARS)
        for r in registry:
            h = houses.get(r["fias"])
            rec = cache.get(r["fias"])
            if not h or not rec or not rec.get("found"):
                continue
            building_year = normalize_year(rec.get("building_year"))
            operation_year = normalize_year(rec.get("operation_year"))
            _year, year_source = resolve_year(building_year, operation_year)
            cur.execute(
                """
                INSERT INTO building_years
                    (fias_guid, unom, address, building_year, operation_year,
                     year_source, series, material, geom)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s,
                        ST_SetSRID(ST_MakePoint(%s, %s), 4326))
                ON CONFLICT (fias_guid) DO NOTHING
                """,
                (
                    r["fias"],
                    r["unom"],
                    h.get("address") or r["address"],
                    building_year,
                    operation_year,
                    year_source,
                    rec.get("series"),
                    rec.get("material"),
                    r["lon"],
                    r["lat"],
                ),
            )
        cur.execute("CREATE INDEX building_years_geom_idx ON building_years USING GIST (geom)")
        cur.execute(CREATE_MATCH)
        cur.execute("CREATE INDEX building_year_match_osm_idx ON building_year_match (osm_id)")
        osm_stats = apply_osm_years(cur)
        cur.execute("SELECT count(*) FROM building_years WHERE building_year IS NOT NULL")
        years_n = cur.fetchone()[0]
        cur.execute(
            "SELECT count(*) FROM building_years WHERE building_year IS NULL "
            "AND operation_year IS NOT NULL"
        )
        op_only_n = cur.fetchone()[0]
        cur.execute(
            "SELECT count(*) FILTER (WHERE year_source = %s), "
            "       count(*) FILTER (WHERE year_source = %s) "
            "FROM building_year_match",
            (SOURCE_BUILDING_YEAR, SOURCE_OPERATION_YEAR),
        )
        match_by, match_fallback = cur.fetchone()
        cur.execute("SELECT count(*) FROM building_year_match")
        match_n = cur.fetchone()[0]
        cur.execute(
            "SELECT count(*) FROM buildings b JOIN moscow m ON ST_Intersects(b.geometry, m.geometry) WHERE b.is_home"
        )
        total = cur.fetchone()[0]
        cur.execute(
            "SELECT count(*) FROM buildings b "
            "JOIN moscow m ON ST_Intersects(b.geometry, m.geometry) "
            "JOIN building_year_match y ON y.osm_id = b.osm_id "
            "WHERE b.is_home"
        )
        homes_with_year = cur.fetchone()[0]
        conn.commit()
    print(
        f"building_years (с buildingYear): {years_n}, "
        f"только operationYear: {op_only_n}; "
        f"привязано к зданиям OSM Москвы: {match_n} "
        f"(источник building_year: {match_by}, fallback operation_year: {match_fallback}; "
        f"OSM: start_date {osm_stats[SOURCE_OSM_START_DATE]}, "
        f"прочие теги {osm_stats[SOURCE_OSM_YEAR]}); "
        f"жилых с годом: {homes_with_year} из {total}"
    )


# ---------------------------------------------------------------------------


def main() -> int:
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace")
    phases = sys.argv[1:] or ["registry", "exchange", "passports", "load"]
    district = ""

    registry: list[dict] = []
    houses: dict[str, dict] = {}
    cache: dict[str, dict] = {}

    if "registry" in phases:
        print("1/5: читаю адресный реестр Москвы и фильтрую в 50 м от зданий...")
        raw_registry = read_registry(district)
        registry = filter_registry_near_homes(raw_registry)
        PROC.mkdir(parents=True, exist_ok=True)
        REGISTRY_JSON.write_text(
            json.dumps(registry, ensure_ascii=False), encoding="utf-8"
        )
        print(f"  зданий с FIAS всего: {len(raw_registry)}, около зданий OSM (≤50 м/внутри): {len(registry)}")
    elif REGISTRY_JSON.exists():
        registry = json.loads(REGISTRY_JSON.read_text(encoding="utf-8"))

    if "exchange" in phases:
        print("2/5: пакетный обмен FIAS -> GUID ГИС ЖКХ...")
        houses = exchange([r["fias"] for r in registry])
        HOUSES_JSON.write_text(json.dumps(houses, ensure_ascii=False), encoding="utf-8")
        print(f"  найдено домов в ГИС ЖКХ: {len(houses)}/{len(registry)}")
    elif HOUSES_JSON.exists():
        houses = json.loads(HOUSES_JSON.read_text(encoding="utf-8"))

    if "passports" in phases:
        print("3/5: загрузка паспортов для всех домов ГИС ЖКХ из реестра...")
        matched_houses = houses_for_passports(registry, houses)
        print(f"  домов ГИС ЖКХ из реестра: {len(matched_houses)} (из {len(houses)})")
        cache = passports(matched_houses)
    elif PASSPORT_CACHE.exists():
        cache = {
            json.loads(line)["fias"]: json.loads(line)
            for line in PASSPORT_CACHE.read_text(encoding="utf-8").splitlines()
            if line.strip()
        }

    if "load" in phases:
        if not registry or not houses:
            print("ERR: для фазы load нужны registry и exchange", file=sys.stderr)
            return 1
        print("4/5: загрузка в PostGIS и spatial join...")
        load_db(registry, houses, cache)

    if "osm" in phases:
        print("5/5: OSM-теги года для жилых домов без года ГИС ЖКХ...")
        with psycopg.connect(DB_DSN) as conn, conn.cursor() as cur:
            stats = apply_osm_years(cur)
            cur.execute(
                "SELECT year_source, count(*) FROM building_year_match "
                "GROUP BY 1 ORDER BY 2 DESC"
            )
            sources = cur.fetchall()
            conn.commit()
        print(
            f"  добавлено OSM-строк: {stats['matched']} "
            f"(osm_start_date {stats[SOURCE_OSM_START_DATE]}, "
            f"osm_year {stats[SOURCE_OSM_YEAR]})"
        )
        print("  источники в building_year_match: "
              + ", ".join(f"{name} {count}" for name, count in sources))
    return 0


if __name__ == "__main__":
    sys.exit(main())
