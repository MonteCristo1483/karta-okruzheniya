// Сжатие открытой базы ДТП dtp-stat.ru (ГИБДД) до компактного слоя
// «наезды на пешеходов» для /check: последние 4 года датасета, Москва,
// [lon, lat, severity, year] с точностью ~1 м.
//
// Использование:
//   node scripts/build_pedestrian_crashes.mjs <moskva.geojson> <out.json> <out.json.gz>
//
// Фильтр: категория «Наезд на пешехода» ИЛИ в участниках есть «Пешеходы»;
// координаты в границах Москвы (отсекаем ошибки геокодинга вроде [0,0]);
// year >= maxYear − 3. severityWeight: 1 — раненые, 2 — тяжёлый/несколько
// пострадавших, 3 — погибший (dead_count > 0).

import fs from "node:fs";
import zlib from "node:zlib";

const [input, outJson, outGz] = process.argv.slice(2);
if (!input || !outJson || !outGz) {
  console.error("usage: node build_pedestrian_crashes.mjs <in.geojson> <out.json> <out.json.gz>");
  process.exit(1);
}

// Границы Москвы с запасом: Старая Москва + ТиНАО, без ошибок геокодинга.
const LON_MIN = 36.5;
const LON_MAX = 38.0;
const LAT_MIN = 55.1;
const LAT_MAX = 56.1;

const text = fs.readFileSync(input, "utf8");
const featuresStart = text.indexOf("[", text.indexOf('"features"'));
if (featuresStart < 0) throw new Error("Не найден массив features");

const raw = [];
let depth = 0;
let inString = false;
let escaped = false;
let objectStart = -1;

for (let i = featuresStart; i < text.length; i++) {
  const ch = text[i];
  if (inString) {
    if (escaped) escaped = false;
    else if (ch === "\\") escaped = true;
    else if (ch === '"') inString = false;
    continue;
  }
  if (ch === '"') {
    inString = true;
    continue;
  }
  if (ch === "{") {
    if (depth === 0) objectStart = i;
    depth += 1;
  } else if (ch === "}") {
    depth -= 1;
    if (depth === 0 && objectStart >= 0) {
      const feature = JSON.parse(text.slice(objectStart, i + 1));
      objectStart = -1;
      const props = feature.properties ?? {};
      const coords = feature.geometry?.coordinates;
      if (!Array.isArray(coords) || coords.length < 2) continue;
      const lon = Number(coords[0]);
      const lat = Number(coords[1]);
      if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
      if (lon < LON_MIN || lon > LON_MAX || lat < LAT_MIN || lat > LAT_MAX) continue;

      const participantCategories = Array.isArray(props.participant_categories)
        ? props.participant_categories
        : [];
      const pedestrian =
        props.category === "Наезд на пешехода" ||
        participantCategories.includes("Пешеходы");
      if (!pedestrian) continue;

      const datetime = String(props.datetime ?? "");
      const year = Number(datetime.slice(0, 4));
      if (!Number.isInteger(year) || year < 2000) continue;

      const dead = Number(props.dead_count) || 0;
      const injured = Number(props.injured_count) || 0;
      const severity =
        dead > 0 ? 3 : props.severity === "Тяжёлый" || injured >= 2 ? 2 : 1;

      raw.push({ lon, lat, year, severity });
    }
  } else if (ch === "]" && depth === 0) {
    break;
  }
}

if (raw.length === 0) throw new Error("Ни одного наезда на пешехода не найдено");

const maxYear = raw.reduce((max, item) => Math.max(max, item.year), 0);
const minYearAllowed = maxYear - 3;
const kept = raw
  .filter((item) => item.year >= minYearAllowed)
  .map((item) => [
    Math.round(item.lon * 1e5) / 1e5,
    Math.round(item.lat * 1e5) / 1e5,
    item.severity,
    item.year,
  ])
  .sort((a, b) => a[3] - b[3] || a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);

const years = kept.reduce(
  (range, item) => [Math.min(range[0], item[3]), Math.max(range[1], item[3])],
  [maxYear, minYearAllowed],
);
const payload = {
  meta: {
    source: "ГИБДД / dtp-stat.ru",
    years,
    total: kept.length,
  },
  items: kept,
};

const json = JSON.stringify(payload);
fs.writeFileSync(outJson, json);
fs.writeFileSync(outGz, zlib.gzipSync(Buffer.from(json), { level: 9 }));

const byYear = new Map();
for (const item of kept) byYear.set(item[3], (byYear.get(item[3]) ?? 0) + 1);
const bySeverity = new Map();
for (const item of kept) bySeverity.set(item[2], (bySeverity.get(item[2]) ?? 0) + 1);

console.log(
  JSON.stringify(
    {
      maxYear,
      years,
      total: kept.length,
      byYear: Object.fromEntries([...byYear.entries()].sort((a, b) => a[0] - b[0])),
      bySeverity: Object.fromEntries([...bySeverity.entries()].sort((a, b) => a[0] - b[0])),
      jsonBytes: Buffer.byteLength(json),
      gzipBytes: fs.statSync(outGz).size,
    },
    null,
    2,
  ),
);
