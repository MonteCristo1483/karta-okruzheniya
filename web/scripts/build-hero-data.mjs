#!/usr/bin/env node
// Сборка компактных данных для hero-кадра /world/hero (пакет H1).
// Источник — локальные выгрузки Пресни (districts/1275551): buildings.geojson
// + basemap.geojson. В CI не запускается: результат (hero-presnya.json)
// коммитится в репозиторий, потому что geojson на проде удаляется.
//
// Запуск из web/: node scripts/build-hero-data.mjs
//
// Координаты зданий переводятся в локальные метры относительно центра Сити
// [37.54, 55.7492] (x — вдоль берега/восток-запад, y — глубина/юг-север).
// Для фасадов без height подставляется детерминированная высота 8.5–12 м
// (флаг f:1). Персональных данных нет: только публичные OSM-атрибуты.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const WEB_ROOT = fileURLToPath(new URL("..", import.meta.url));
const DATA_DIR = join(WEB_ROOT, "public", "data", "districts", "1275551");
const OUT_PATH = join(WEB_ROOT, "app", "world", "hero", "hero-presnya.json");

const CENTER = [37.54, 55.7492];
const RADIUS_M = 1000;
const TOWER_MIN_HEIGHT = 200;

const M_PER_LAT = 110540;
const M_PER_LON = 111320 * Math.cos((CENTER[1] * Math.PI) / 180);

function round1(value) {
  return Math.round(value * 10) / 10;
}

// Детерминированный хеш id → 0..999 (без Math.random и времени).
function hashId(id) {
  let h = (Number(id) ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

function toLocal(lon, lat) {
  return [round1((lon - CENTER[0]) * M_PER_LON), round1((lat - CENTER[1]) * M_PER_LAT)];
}

function firstRing(geometry) {
  if (!geometry) return [];
  if (geometry.type === "Polygon") return geometry.coordinates[0] ?? [];
  if (geometry.type === "MultiPolygon") return geometry.coordinates[0]?.[0] ?? [];
  return [];
}

function collectPositions(geometry) {
  const out = [];
  const walk = (coords) => {
    if (typeof coords?.[0] === "number") {
      out.push(coords);
      return;
    }
    for (const child of coords ?? []) walk(child);
  };
  if (geometry?.coordinates) walk(geometry.coordinates);
  return out;
}

function fallbackHeight(id) {
  return round1(8.5 + (hashId(id) % 8) * 0.5);
}

function build() {
  const buildingsRaw = JSON.parse(
    readFileSync(join(DATA_DIR, "buildings.geojson"), "utf8"),
  );
  const basemapRaw = JSON.parse(
    readFileSync(join(DATA_DIR, "basemap.geojson"), "utf8"),
  );

  const buildings = [];
  let fallbackCount = 0;

  for (const feature of buildingsRaw.features ?? []) {
    const props = feature.properties ?? {};
    const ring = firstRing(feature.geometry);
    if (ring.length < 3) continue;

    let lonSum = 0;
    let latSum = 0;
    let minLon = Infinity;
    let maxLon = -Infinity;
    let minLat = Infinity;
    let maxLat = -Infinity;
    for (const [lon, lat] of ring) {
      lonSum += lon;
      latSum += lat;
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }
    const lon = lonSum / ring.length;
    const lat = latSum / ring.length;
    const x = (lon - CENTER[0]) * M_PER_LON;
    const y = (lat - CENTER[1]) * M_PER_LAT;
    if (Math.hypot(x, y) > RADIUS_M) continue;

    const id = Number(props.id);
    if (!Number.isFinite(id)) continue;

    const rawHeight = Number(props.height);
    const hasHeight = Number.isFinite(rawHeight) && rawHeight > 0;
    const height = hasHeight ? round1(rawHeight) : fallbackHeight(id);
    if (!hasHeight) fallbackCount += 1;

    const entry = {
      id,
      x: round1(x),
      y: round1(y),
      // Ширина вдоль берега (восток-запад) и глубина (юг-север) по bbox, м.
      w: round1((maxLon - minLon) * M_PER_LON),
      d: round1((maxLat - minLat) * M_PER_LAT),
      h: height,
    };
    if (!hasHeight) entry.f = 1;
    if (typeof props.address === "string" && props.address.trim()) {
      entry.a = props.address.trim();
    }
    if (props.is_home === true) entry.home = 1;
    buildings.push(entry);
  }

  buildings.sort((a, b) => a.id - b.id);

  const towers = buildings
    .filter((item) => item.h >= TOWER_MIN_HEIGHT)
    .sort((a, b) => b.h - a.h || a.id - b.id);

  // Контекст из basemap: зелёные массивы и упрощённая линия Москвы-реки
  // в локальных метрах (нужны для композиции «с противоположного берега»).
  const parks = [];
  const riverSegments = [];

  for (const feature of basemapRaw.features ?? []) {
    const props = feature.properties ?? {};
    if (props.layer === "green") {
      const positions = collectPositions(feature.geometry);
      if (positions.length === 0) continue;
      let xSum = 0;
      let ySum = 0;
      const xs = [];
      const ys = [];
      for (const [lon, lat] of positions) {
        const x = (lon - CENTER[0]) * M_PER_LON;
        const y = (lat - CENTER[1]) * M_PER_LAT;
        xSum += x;
        ySum += y;
        xs.push(x);
        ys.push(y);
      }
      const cx = xSum / positions.length;
      const cy = ySum / positions.length;
      if (Math.hypot(cx, cy) > RADIUS_M + 450) continue;
      const park = {
        class: props.class ?? "green",
        x: round1(cx),
        y: round1(cy),
        w: round1(Math.max(...xs) - Math.min(...xs)),
        d: round1(Math.max(...ys) - Math.min(...ys)),
      };
      if (typeof props.name === "string" && props.name.trim()) {
        park.name = props.name.trim();
      }
      parks.push(park);
    } else if (props.layer === "river" && props.name === "Москва") {
      const positions = collectPositions(feature.geometry);
      if (positions.length < 2) continue;
      const points = [];
      for (const [lon, lat] of positions) {
        const x = (lon - CENTER[0]) * M_PER_LON;
        const y = (lat - CENTER[1]) * M_PER_LAT;
        if (x < -1400 || x > 1400 || y < -900 || y > 700) continue;
        points.push([Math.round(x), Math.round(y)]);
      }
      if (points.length >= 2) riverSegments.push(points);
    }
  }

  parks.sort((a, b) => a.x - b.x || a.y - b.y);

  const result = {
    meta: {
      district: "1275551",
      center: CENTER,
      radiusM: RADIUS_M,
      view: "from-opposite-bank",
      source: "OpenStreetMap contributors",
      generated: "2026-12-17",
      buildingCount: buildings.length,
      towerCount: towers.length,
      towerMinHeight: TOWER_MIN_HEIGHT,
      fallbackCount,
      fallbackNote: "f:1 — height отсутствует в OSM, подставлено 8.5–12 м по хешу id",
      heuristics: "x — вдоль берега (м), y — глубина (м), w/d — bbox footprint (м)",
    },
    buildings,
    parks,
    river: riverSegments,
  };

  return result;
}

const result = build();
mkdirSync(dirname(OUT_PATH), { recursive: true });
writeFileSync(OUT_PATH, `${JSON.stringify(result, null, 1)}\n`, "utf8");

const towers = result.buildings
  .filter((b) => b.h >= TOWER_MIN_HEIGHT)
  .sort((a, b) => b.h - a.h);
console.log(
  `hero-presnya.json: ${result.buildings.length} buildings ` +
    `(${result.meta.fallbackCount} fallback heights), ${towers.length} towers, ` +
    `${result.parks.length} parks, ${result.river.length} river segments`,
);
console.log(
  "top towers:",
  towers
    .slice(0, 8)
    .map((t) => `${t.id}:${t.h}m`)
    .join(", "),
);
console.log("written:", OUT_PATH);
