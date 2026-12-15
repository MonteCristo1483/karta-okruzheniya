// Агрегаты по районам Москвы: медиана/среднее/квартили индекса v2 и упрощённые контуры.
//
// Вход (уже собранные артефакты web/):
//   web/public/data/districts/<id>/district.geojson   — полигон района (MultiPolygon, props {id,name})
//   web/public/data/districts/<id>/buildings-index.json — жилые дома района (для сверки)
//   web/public/data/buildings.pmtiles                 — z9..z14, layer "buildings",
//                                                        props {index, address, height, year, breakdown}
// Выход:
//   web/public/districts-summary.json   — {formulaVersion,generatedAt,
//                                          districts:[{id,name,bbox,center,homes,homesV2,median,mean,p25,p75,share7,share5,status}]}
//   web/public/district-outlines.geojson — FeatureCollection упрощённых контуров (properties.center — внутри полигона)
//
// Правила:
//   * дома уникальны по feature.id (tippecanoe --use-attribute-for-id=id), дубли из соседних тайлов
//     склеиваются по площади: центроид = взвешенное по площади среднее частей;
//   * район определяется point-in-polygon по центроиду (bbox-префильтр по 132 районам);
//   * center — внутренняя точка крупнейшего полигона (центроид, если внутри; иначе
//     середина самого широкого горизонтального сегмента со сканом по широте);
//   * медиана/среднее/квартили считаются только по домам с v2-индексом, при homesV2 < 20 — null
//     и status:"insufficient";
//   * share7/share5 — доля v2-домов с индексом ≥7/≥5, целые проценты (0..100);
//   * скоринг и config/scoring.json не участвуют.
//
// Запуск: node scripts/build_districts_summary.mjs
// Зависимости берутся из web/node_modules (pmtiles, @mapbox/vector-tile, pbf).

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const WEB = path.join(ROOT, "web");
const DATA = path.join(WEB, "public", "data");
const DISTRICTS_DIR = path.join(DATA, "districts");
const TILES = path.join(DATA, "buildings.pmtiles");
const OUT_SUMMARY = path.join(WEB, "public", "districts-summary.json");
const OUT_OUTLINES = path.join(WEB, "public", "district-outlines.geojson");

const MIN_HOMES = 20;          // порог для медианы
const Z = 14;                  // maxzoom buildings.pmtiles
const OUTLINES_LIMIT = 900 * 1024;
const RING_MIN_AREA = 1e-7;    // кв. градусы, мельче — мусор от клиппинга

const require = createRequire(path.join(WEB, "package.json"));
const load = async (name) => {
  const file = require.resolve(name);
  return import(pathToFileURL(file).href);
};
const { PMTiles } = await load("pmtiles");
const { VectorTile } = await load("@mapbox/vector-tile");
const { PbfReader } = await load("pbf");

const t0 = Date.now();
const round = (v, digits = 1) => {
  const k = 10 ** digits;
  return Math.round(v * k) / k;
};

// --------------------------------------------------------------------------- #
// Районы
// --------------------------------------------------------------------------- #

function bboxOf(polygons) {
  let minLon = Infinity, minLat = Infinity, maxLon = -Infinity, maxLat = -Infinity;
  for (const rings of polygons) {
    for (const [lon, lat] of rings[0]) {
      if (lon < minLon) minLon = lon;
      if (lat < minLat) minLat = lat;
      if (lon > maxLon) maxLon = lon;
      if (lat > maxLat) maxLat = lat;
    }
  }
  return [minLon, minLat, maxLon, maxLat];
}

function readDistricts() {
  const list = [];
  for (const name of fs.readdirSync(DISTRICTS_DIR).sort()) {
    if (!/^\d+$/.test(name)) continue; // 380708_fix/_check — рабочие копии, не районы
    const file = path.join(DISTRICTS_DIR, name, "district.geojson");
    if (!fs.existsSync(file)) continue;
    const geo = JSON.parse(fs.readFileSync(file, "utf8"));
    const features = geo.features ?? [geo];
    const polygons = [];
    let id = null, title = null;
    for (const feature of features) {
      if (id == null && feature.properties?.id != null) id = Number(feature.properties.id);
      if (title == null && feature.properties?.name) title = String(feature.properties.name);
      const g = feature.geometry;
      if (g?.type === "Polygon") polygons.push(g.coordinates);
      else if (g?.type === "MultiPolygon") polygons.push(...g.coordinates);
    }
    if (id == null) id = Number(name);
    const center = interiorCenter(polygons);
    if (!center) throw new Error(`Не удалось найти внутреннюю точку района ${id}`);
    list.push({
      id,
      name: title ?? String(id),
      polygons,
      bbox: bboxOf(polygons),
      center,
      homes: 0,
      homesV2: 0,
      values: [],
      status: "insufficient",
      median: null,
      mean: null,
      p25: null,
      p75: null,
      share7: null,
      share5: null,
    });
  }
  return list;
}

// --------------------------------------------------------------------------- #
// Геометрия: площади, центроиды, point-in-polygon
// --------------------------------------------------------------------------- #

// Площадь кольца и его центроид (формула шнуровки). Знак сохраняем: кольца
// MVT могут быть в любой ориентации, внешнее/дырки различаем по порядку.
function ringMoments(ring) {
  let area = 0, cx = 0, cy = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x1, y1] = ring[j];
    const [x2, y2] = ring[i];
    const cross = x1 * y2 - x2 * y1;
    area += cross;
    cx += (x1 + x2) * cross;
    cy += (y1 + y2) * cross;
  }
  area /= 2;
  if (area === 0) return { area: 0, cx: 0, cy: 0 };
  return { area, cx: cx / (6 * area), cy: cy / (6 * area) };
}

function polygonMoments(rings) {
  let area = 0, cx = 0, cy = 0;
  rings.forEach((ring, index) => {
    const m = ringMoments(ring);
    const a = Math.abs(m.area);
    if (a === 0) return;
    const sign = index === 0 ? 1 : -1;
    area += sign * a;
    cx += sign * a * m.cx;
    cy += sign * a * m.cy;
  });
  if (area <= 0) return { area: 0, cx: 0, cy: 0 };
  return { area, cx: cx / area, cy: cy / area };
}

function pointInRing(lon, lat, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function pointInPolygon(lon, lat, rings) {
  if (!pointInRing(lon, lat, rings[0])) return false;
  for (let i = 1; i < rings.length; i++) {
    if (pointInRing(lon, lat, rings[i])) return false;
  }
  return true;
}

// Внутренняя точка крупнейшего полигона района: взвешенный центроид, если он
// внутри (не в дыре и не вне вогнутого контура); иначе — середина самого
// широкого горизонтального сегмента по сканам широты (гарантированно внутри).
function interiorCenter(polygons) {
  let target = null;
  for (const rings of polygons) {
    const m = polygonMoments(rings);
    if (!target || m.area > target.area) {
      target = { rings, area: m.area, cx: m.cx, cy: m.cy };
    }
  }
  if (!target) return null;
  const inside = (lon, lat) => pointInPolygon(lon, lat, target.rings);
  const picked = (lon, lat) => {
    const p = [round(lon, 6), round(lat, 6)];
    return inside(p[0], p[1]) ? p : null;
  };
  if (target.area > 0) {
    const byCentroid = picked(target.cx, target.cy);
    if (byCentroid) return byCentroid;
  }

  let minLat = Infinity, maxLat = -Infinity;
  for (const ring of target.rings) {
    for (const [, lat] of ring) {
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }
  }
  const candidates = [];
  const scans = 64;
  for (let k = 1; k <= scans; k++) {
    const lat = minLat + ((maxLat - minLat) * k) / (scans + 1);
    const xs = [];
    for (const ring of target.rings) {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [x1, y1] = ring[j];
        const [x2, y2] = ring[i];
        if ((y1 > lat) !== (y2 > lat)) {
          xs.push(x1 + ((lat - y1) * (x2 - x1)) / (y2 - y1));
        }
      }
    }
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const len = xs[i + 1] - xs[i];
      if (len > 0) candidates.push({ len, lon: (xs[i] + xs[i + 1]) / 2, lat });
    }
  }
  candidates.sort((a, b) => b.len - a.len);
  for (const c of candidates) {
    const p = picked(c.lon, c.lat);
    if (p) return p;
  }
  return null;
}

// --------------------------------------------------------------------------- #
// buildings.pmtiles
// --------------------------------------------------------------------------- #

function tileSource(file) {
  const fd = fs.openSync(file, "r");
  return {
    getKey: () => file,
    getBytes: async (offset, length) => {
      const buf = Buffer.alloc(length);
      fs.readSync(fd, buf, 0, length, offset);
      return { data: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) };
    },
    close: () => fs.closeSync(fd),
  };
}

const lonToX = (lon, z) => Math.floor(((lon + 180) / 360) * 2 ** z);
const latToY = (lat, z) => {
  const rad = (lat * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * 2 ** z);
};

async function collectHomes(districts) {
  // bbox-префильтр: дом обычно попадает в 1-3 кандидата
  const boxes = districts.map((d) => ({ d, bbox: d.bbox }));

  const source = tileSource(TILES);
  const pm = new PMTiles(source);
  const header = await pm.getHeader();
  const homes = new Map(); // id -> { index, v, area, sx, sy }
  let tiles = 0, missingTiles = 0, features = 0, noId = 0, noIndex = 0;

  const x0 = lonToX(header.minLon, Z), x1 = lonToX(header.maxLon, Z);
  const y0 = latToY(header.maxLat, Z), y1 = latToY(header.minLat, Z);

  for (let x = x0; x <= x1; x++) {
    for (let y = y0; y <= y1; y++) {
      const tile = await pm.getZxy(Z, x, y);
      if (!tile) { missingTiles++; continue; }
      tiles++;
      const vt = new VectorTile(new PbfReader(new Uint8Array(tile.data)));
      const layer = vt.layers.buildings;
      if (!layer) continue;
      for (let i = 0; i < layer.length; i++) {
        const feature = layer.feature(i);
        features++;
        const props = feature.properties ?? {};
        const index = props.index;
        if (index == null) { noIndex++; continue; } // не жилой дом / без индекса
        if (feature.id == null) { noId++; continue; }

        let breakdown = null;
        try {
          breakdown = typeof props.breakdown === "string" ? JSON.parse(props.breakdown) : props.breakdown;
        } catch { breakdown = null; }

        const geom = feature.toGeoJSON(x, y, Z).geometry;
        const polygons = geom.type === "Polygon" ? [geom.coordinates] : (geom.coordinates ?? []);
        let area = 0, sx = 0, sy = 0;
        for (const rings of polygons) {
          const m = polygonMoments(rings);
          if (!m.area) continue;
          area += m.area;
          sx += m.area * m.cx;
          sy += m.area * m.cy;
        }
        if (!area) continue; // вырожденная геометрия

        const id = Number(feature.id);
        const prev = homes.get(id);
        if (prev) {
          // тот же дом во втором тайле: части склеиваем по площади
          prev.area += area;
          prev.sx += sx;
          prev.sy += sy;
        } else {
          homes.set(id, {
            index: Number(index),
            v: Number.isFinite(Number(breakdown?.v)) ? Number(breakdown.v) : null,
            area, sx, sy,
          });
        }
      }
    }
  }

  source.close();
  return { homes, tileStats: { tiles, missingTiles, features, noId, noIndex, header } };
}

// --------------------------------------------------------------------------- #
// Привязка и агрегаты
// --------------------------------------------------------------------------- #

function assignDistricts(districts, homes) {
  const assigned = new Map(); // id -> district
  const unassigned = [];
  const overlaps = [];

  for (const [id, home] of homes) {
    const lon = home.sx / home.area;
    const lat = home.sy / home.area;
    let found = null, foundCount = 0, foundArea = Infinity;
    for (const d of districts) {
      const [minLon, minLat, maxLon, maxLat] = d.bbox;
      if (lon < minLon || lon > maxLon || lat < minLat || lat > maxLat) continue;
      if (!d.polygons.some((rings) => pointInPolygon(lon, lat, rings))) continue;
      foundCount++;
      // при наложении границ берём район с меньшей площадью (более конкретный)
      const area = (d.bbox[2] - d.bbox[0]) * (d.bbox[3] - d.bbox[1]);
      if (area < foundArea) { found = d; foundArea = area; }
    }
    if (foundCount === 0) {
      unassigned.push({ id, lon, lat, index: home.index });
      continue;
    }
    if (foundCount > 1) overlaps.push({ id, lon, lat, districts: foundCount });
    assigned.set(id, found.id);
    found.homes++;
    if (home.v === 2) {
      found.homesV2++;
      found.values.push(home.index);
    }
  }
  return { assigned, unassigned, overlaps };
}

function percentile(sorted, p) {
  if (!sorted.length) return null;
  const rank = (sorted.length - 1) * p;
  const lo = Math.floor(rank), hi = Math.ceil(rank);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (rank - lo);
}

function shareAtLeast(values, threshold) {
  if (!values.length) return null;
  const hits = values.filter((v) => v >= threshold).length;
  return Math.round((hits / values.length) * 100);
}

function finalize(districts) {
  for (const d of districts) {
    d.values.sort((a, b) => a - b);
    if (d.homesV2 >= MIN_HOMES && d.values.length) {
      d.median = round(percentile(d.values, 0.5));
      d.mean = round(d.values.reduce((s, v) => s + v, 0) / d.values.length);
      d.p25 = round(percentile(d.values, 0.25));
      d.p75 = round(percentile(d.values, 0.75));
      d.share7 = shareAtLeast(d.values, 7);
      d.share5 = shareAtLeast(d.values, 5);
      d.status = "ok";
    } else {
      d.median = d.mean = d.p25 = d.p75 = null;
      d.share7 = d.share5 = null;
      d.status = "insufficient";
    }
  }
}

// --------------------------------------------------------------------------- #
// Контуры: округление, выброс мелких колец, Дуглас-Пекер при переполнении
// --------------------------------------------------------------------------- #

function ringArea(ring) {
  let area = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x1, y1] = ring[j];
    const [x2, y2] = ring[i];
    area += x1 * y2 - x2 * y1;
  }
  return Math.abs(area / 2);
}

function roundRing(ring) {
  const out = [];
  for (const [lon, lat] of ring) {
    const p = [round(lon, 5), round(lat, 5)];
    const prev = out[out.length - 1];
    if (!prev || prev[0] !== p[0] || prev[1] !== p[1]) out.push(p);
  }
  if (out.length > 1) {
    const first = out[0], last = out[out.length - 1];
    if (first[0] !== last[0] || first[1] !== last[1]) out.push([first[0], first[1]]);
  }
  return out;
}

function perpDistance(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  if (dx === 0 && dy === 0) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy);
  const projX = a[0] + t * dx, projY = a[1] + t * dy;
  return Math.hypot(p[0] - projX, p[1] - projY);
}

function douglasPeucker(points, tolerance) {
  if (points.length <= 2) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [start, end] = stack.pop();
    let maxDist = -1, maxIndex = -1;
    for (let i = start + 1; i < end; i++) {
      const dist = perpDistance(points[i], points[start], points[end]);
      if (dist > maxDist) { maxDist = dist; maxIndex = i; }
    }
    if (maxDist > tolerance && maxIndex > 0) {
      keep[maxIndex] = 1;
      stack.push([start, maxIndex], [maxIndex, end]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

function simplifyRing(ring, tolerance) {
  if (!tolerance) return ring;
  const open = ring.slice(0, -1); // без замыкающей точки
  if (open.length < 4) return ring;
  const simplified = douglasPeucker(open, tolerance);
  if (simplified.length < 3) return null;
  return [...simplified, [simplified[0][0], simplified[0][1]]];
}

function buildOutlines(districts) {
  const base = districts.map((d) => {
    const polygons = [];
    for (const rings of d.polygons) {
      const outer = roundRing(rings[0]);
      if (outer.length < 4 || ringArea(outer) < RING_MIN_AREA) continue;
      const cleaned = [outer];
      for (let i = 1; i < rings.length; i++) {
        const hole = roundRing(rings[i]);
        if (hole.length < 4 || ringArea(hole) < RING_MIN_AREA) continue;
        cleaned.push(hole);
      }
      polygons.push(cleaned);
    }
    return {
      type: "Feature",
      properties: {
        id: d.id,
        name: d.name,
        center: d.center,
        median: d.median,
        homesV2: d.homesV2,
        status: d.status,
      },
      geometry: polygons.length === 1
        ? { type: "Polygon", coordinates: polygons[0] }
        : { type: "MultiPolygon", coordinates: polygons },
    };
  });

  const toCollection = (features) => ({ type: "FeatureCollection", features });
  let collection = toCollection(base);
  let text = JSON.stringify(collection);
  let tolerance = 0;

  // Переполнение — прореживаем Дугласом-Пекером шагами, пока не влезем.
  for (const tol of [1e-5, 2e-5, 4e-5, 8e-5, 1.5e-4]) {
    if (Buffer.byteLength(text) <= OUTLINES_LIMIT) break;
    tolerance = tol;
    const features = base.map((feature) => {
      const g = feature.geometry;
      const simplifyPolygon = (polygons) => polygons
        .map((rings) => rings.map((ring) => simplifyRing(ring, tol)).filter(Boolean))
        .filter((rings) => rings.length);
      const coordinates = g.type === "Polygon" ? simplifyPolygon([g.coordinates]) : simplifyPolygon(g.coordinates);
      if (!coordinates.length) return null;
      return {
        ...feature,
        geometry: coordinates.length === 1 && g.type === "Polygon"
          ? { type: "Polygon", coordinates: coordinates[0] }
          : { type: "MultiPolygon", coordinates },
      };
    }).filter(Boolean);
    collection = toCollection(features);
    text = JSON.stringify(collection);
  }

  return { collection, text, tolerance };
}

// --------------------------------------------------------------------------- #
// Сверки
// --------------------------------------------------------------------------- #

// Расстояние от точки до отрезка в метрах (равнопромежуточная проекция — для отчёта).
function segmentDistanceM(lon, lat, a, b) {
  const kx = 111320 * Math.cos((lat * Math.PI) / 180);
  const ky = 110540;
  const px = (lon - a[0]) * kx, py = (lat - a[1]) * ky;
  const dx = (b[0] - a[0]) * kx, dy = (b[1] - a[1]) * ky;
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, (px * dx + py * dy) / len2)) : 0;
  return Math.hypot(px - t * dx, py - t * dy);
}

function distanceToDistrictM(lon, lat, d) {
  let best = Infinity;
  for (const rings of d.polygons) {
    for (const ring of rings) {
      for (let i = 1; i < ring.length; i++) {
        const dist = segmentDistanceM(lon, lat, ring[i - 1], ring[i]);
        if (dist < best) best = dist;
      }
    }
  }
  return best;
}

function crossCheckIndex(districts, homes, assigned) {
  // Сумма строк buildings-index.json — все жилые дома города (эталон).
  const byId = new Map(districts.map((d) => [d.id, d]));
  let rows = 0;
  const indexRows = new Map();
  for (const d of districts) {
    const file = path.join(DISTRICTS_DIR, String(d.id), "buildings-index.json");
    if (!fs.existsSync(file)) continue;
    const list = JSON.parse(fs.readFileSync(file, "utf8"));
    rows += list.length;
    for (const row of list) indexRows.set(Number(row[0]), { district: d.id, index: row[4], lon: row[1], lat: row[2] });
  }

  let missing = 0, mismatch = 0, wrongDistrict = 0, wrongNear = 0, unassignedInIndex = 0;
  const wrongSamples = [];
  const deltas = [];
  const topDeltas = [];
  for (const [id, row] of indexRows) {
    const home = homes.get(id);
    if (!home) { missing++; continue; }
    if (Math.abs(home.index - Number(row.index)) > 1e-6) mismatch++;
    const lon = home.sx / home.area, lat = home.sy / home.area;
    const delta = Math.hypot((lon - row.lon) * 111320 * Math.cos((lat * Math.PI) / 180), (lat - row.lat) * 110540);
    deltas.push(delta);
    topDeltas.push({ id, delta, lon, lat, rowLon: row.lon, rowLat: row.lat, district: row.district });
    const got = assigned.get(id);
    if (got == null) { unassignedInIndex++; continue; }
    if (got !== row.district) {
      wrongDistrict++;
      const target = byId.get(row.district);
      const boundary = target ? distanceToDistrictM(lon, lat, target) : null;
      if (boundary != null && boundary < 60) wrongNear++;
      if (wrongSamples.length < 5) {
        wrongSamples.push({ id, assigned: got, index: row.district, toIndexDistrictM: boundary == null ? null : round(boundary) });
      }
    }
  }
  deltas.sort((a, b) => a - b);
  topDeltas.sort((a, b) => b.delta - a.delta);
  const deltaStats = deltas.length
    ? { p50: round(deltas[Math.floor(deltas.length * 0.5)]), p99: round(deltas[Math.floor(deltas.length * 0.99)]), max: round(deltas[deltas.length - 1]) }
    : null;
  return { rows, missing, mismatch, wrongDistrict, wrongNear, unassignedInIndex, wrongSamples, deltaStats, topDeltas: topDeltas.slice(0, 3) };
}

function unassignedStats(districts, unassigned) {
  if (!unassigned.length) return { maxM: null, medianM: null, near: 0 };
  const near = districts.map((d) => ({
    d,
    bbox: [d.bbox[0] - 0.02, d.bbox[1] - 0.02, d.bbox[2] + 0.02, d.bbox[3] + 0.02],
  }));
  const distances = [];
  for (const point of unassigned) {
    let best = Infinity;
    for (const { d, bbox } of near) {
      if (point.lon < bbox[0] || point.lon > bbox[2] || point.lat < bbox[1] || point.lat > bbox[3]) continue;
      const dist = distanceToDistrictM(point.lon, point.lat, d);
      if (dist < best) best = dist;
    }
    distances.push(best);
  }
  distances.sort((a, b) => a - b);
  return {
    maxM: round(distances[distances.length - 1]),
    medianM: round(distances[Math.floor(distances.length / 2)]),
    near: distances.filter((d) => d < 100).length,
  };
}

function manualCheck(districts, homes, assigned) {
  const withHomes = districts.filter((d) => d.homes > 0).sort((a, b) => a.homes - b.homes);
  const picks = [withHomes[Math.floor(withHomes.length / 2)], withHomes[withHomes.length - 1],
    withHomes[Math.floor(withHomes.length / 4)]].filter(Boolean);
  const report = [];
  for (const d of picks) {
    const file = path.join(DISTRICTS_DIR, String(d.id), "buildings-index.json");
    const list = JSON.parse(fs.readFileSync(file, "utf8"));
    const sample = list.slice(0, 3).map((row) => {
      const id = Number(row[0]);
      const home = homes.get(id);
      const lon = home ? round(home.sx / home.area, 6) : null;
      const lat = home ? round(home.sy / home.area, 6) : null;
      return {
        id,
        index: row[4],
        inTiles: Boolean(home),
        sameIndex: home ? Math.abs(home.index - Number(row[4])) < 1e-6 : false,
        district: assigned.get(id) ?? null,
        lon, lat,
      };
    });
    report.push({ district: d.id, name: d.name, sample });
  }
  return report;
}

function fileSize(file) {
  return fs.statSync(file).size;
}

// --------------------------------------------------------------------------- #
// main
// --------------------------------------------------------------------------- #

const districts = readDistricts();
const { homes, tileStats } = await collectHomes(districts);
const { assigned, unassigned, overlaps } = assignDistricts(districts, homes);
finalize(districts);
districts.sort((a, b) => a.id - b.id);

const summary = districts.map((d) => ({
  id: d.id,
  name: d.name,
  bbox: d.bbox.map((v) => round(v, 5)),
  center: d.center,
  homes: d.homes,
  homesV2: d.homesV2,
  median: d.median,
  mean: d.mean,
  p25: d.p25,
  p75: d.p75,
  share7: d.share7,
  share5: d.share5,
  status: d.status,
}));

const summaryDoc = {
  formulaVersion: "v2",
  generatedAt: new Date().toISOString(),
  districts: summary,
};

fs.writeFileSync(OUT_SUMMARY, JSON.stringify(summaryDoc) + "\n");

const outlines = buildOutlines(districts);
fs.writeFileSync(OUT_OUTLINES, outlines.text + "\n");

const check = crossCheckIndex(districts, homes, assigned);
const manual = manualCheck(districts, homes, assigned);
const missed = unassignedStats(districts, unassigned);

// --------------------------------------------------------------------------- #
// статистика
// --------------------------------------------------------------------------- #

const totalHomes = districts.reduce((s, d) => s + d.homes, 0);
const totalV2 = districts.reduce((s, d) => s + d.homesV2, 0);
const withData = districts.filter((d) => d.status === "ok").length;
const insufficient = districts.length - withData;
const medians = districts.filter((d) => d.median != null).map((d) => d.median);
const byMedian = districts.filter((d) => d.median != null).sort((a, b) => b.median - a.median);
const pad = (v, n) => String(v).padStart(n);

console.log("districts:", districts.length, "| with data:", withData, "| insufficient:", insufficient);
console.log("tiles z14:", tileStats.tiles, "(missing", tileStats.missingTiles + ")",
  "| features:", tileStats.features, "| no index:", tileStats.noIndex, "| no id:", tileStats.noId);
console.log("unique homes in tiles:", homes.size, "| assigned:", assigned.size,
  "| unassigned:", unassigned.length, "| overlaps:", overlaps.length);
console.log("sum homes:", totalHomes, "| sum homesV2:", totalV2,
  "| index rows (all districts):", check.rows);
console.log("cross-check: missing", check.missing, "| index mismatch", check.mismatch,
  "| centroid delta m p50/p99/max:", check.deltaStats?.p50, "/", check.deltaStats?.p99, "/", check.deltaStats?.max);
console.log("district attribution: unassigned", check.unassignedInIndex,
  "| different district", check.wrongDistrict, "(of them <60m to index-district border:", check.wrongNear + ")");
if (check.wrongSamples.length) console.log("wrong-district sample:", check.wrongSamples);
if (check.topDeltas.length) console.log("centroid delta top:", check.topDeltas);
if (unassigned.length) {
  console.log("unassigned:", unassigned.length,
    "| distance to nearest district m: median", missed.medianM, "max", missed.maxM,
    "| <100m:", missed.near, "| sample:", unassigned.slice(0, 3));
}
if (overlaps.length) {
  console.log("overlap sample:", overlaps.slice(0, 5));
}
const nan = districts.filter((d) => d.median != null && (!Number.isFinite(d.median) || !Number.isFinite(d.mean)));
const share7Values = districts.filter((d) => d.share7 != null).map((d) => d.share7);
const share5Values = districts.filter((d) => d.share5 != null).map((d) => d.share5);
const badShare = districts.filter(
  (d) => d.homesV2 > 0 &&
    (d.share7 == null || d.share5 == null ||
      d.share7 < 0 || d.share7 > 100 || d.share5 < 0 || d.share5 > 100),
);
console.log("median range:", medians.length ? `${Math.min(...medians)}..${Math.max(...medians)}` : "n/a",
  "| non-finite:", nan.length);
console.log("share7 range:", share7Values.length ? `${Math.min(...share7Values)}..${Math.max(...share7Values)}%` : "n/a",
  "| share5 range:", share5Values.length ? `${Math.min(...share5Values)}..${Math.max(...share5Values)}%` : "n/a",
  "| out of 0..100:", badShare.length);
const byShare7 = districts.filter((d) => d.share7 != null).sort((a, b) => b.share7 - a.share7);
console.log("top-5 by share7:", byShare7.slice(0, 5).map((d) => `${d.name} ${d.share7}% (${d.homesV2})`).join("; "));
console.log("out of 2..9:", districts.filter((d) => d.median != null && (d.median < 2 || d.median > 9)).length);
console.log("top-5 by median:", byMedian.slice(0, 5).map((d) => `${d.name} ${d.median} (${d.homesV2})`).join("; "));
console.log("bottom-5 by median:", byMedian.slice(-5).reverse().map((d) => `${d.name} ${d.median} (${d.homesV2})`).join("; "));
console.log("manual:", manual.map((m) =>
  `${m.district} ${m.name}: ` + m.sample.map((s) =>
    `${s.id} idx ${s.index} tiles=${s.inTiles} sameIndex=${s.sameIndex} district=${s.district} @${s.lon},${s.lat}`).join("; ")
).join("\n  "));
console.log("summary bytes:", fileSize(OUT_SUMMARY),
  "| outlines bytes:", fileSize(OUT_OUTLINES),
  `(${round(fileSize(OUT_OUTLINES) / 1024)} KB, tolerance ${outlines.tolerance})`,
  "| avg outline:", round(outlines.text.length / districts.length), "B");
console.log("seconds:", round((Date.now() - t0) / 1000, 1));

if (check.mismatch || nan.length || badShare.length || districts.some((d) => d.median != null && (d.median < 2 || d.median > 9))) {
  process.exitCode = 1;
}
