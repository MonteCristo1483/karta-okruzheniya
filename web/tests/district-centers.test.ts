import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Центры районов: у всех 132 фич center — внутри своего полигона и совпадает
// с districts-summary.json по id. Без этого плашка/flyTo попадали на bbox-центр
// вне полигона (Некрасовка, Восточный, Печатники и др.).
type Ring = [number, number][];

type DistrictGeometry =
  | { type: "Polygon"; coordinates: Ring[] }
  | { type: "MultiPolygon"; coordinates: Ring[][] };

type OutlineFeature = {
  type: "Feature";
  properties: {
    id: number;
    name: string;
    center?: [number, number];
  };
  geometry: DistrictGeometry;
};

type SummaryDistrict = {
  id: number;
  name: string;
  bbox: [number, number, number, number];
  center?: [number, number];
};

type SummaryDoc = { districts: SummaryDistrict[] };

function pointInRing(lon: number, lat: number, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (
      (yi > lat) !== (yj > lat) &&
      lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi
    ) {
      inside = !inside;
    }
  }
  return inside;
}

function pointInPolygon(lon: number, lat: number, rings: Ring[]): boolean {
  if (!pointInRing(lon, lat, rings[0])) return false;
  for (let i = 1; i < rings.length; i++) {
    if (pointInRing(lon, lat, rings[i])) return false;
  }
  return true;
}

function pointInGeometry(lon: number, lat: number, geometry: DistrictGeometry): boolean {
  const polygons =
    geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  return polygons.some((rings) => pointInPolygon(lon, lat, rings));
}

const publicDir = resolve(process.cwd(), "public");
const summary = JSON.parse(
  readFileSync(resolve(publicDir, "districts-summary.json"), "utf8"),
) as SummaryDoc;
const outlines = JSON.parse(
  readFileSync(resolve(publicDir, "district-outlines.geojson"), "utf8"),
) as { features: OutlineFeature[] };

test("Центры районов: 132 фичи, center внутри полигона и совпадает со сводкой", () => {
  assert.equal(outlines.features.length, 132);
  assert.equal(summary.districts.length, 132);

  const byId = new Map(summary.districts.map((d) => [d.id, d]));
  const seen = new Set<number>();
  for (const feature of outlines.features) {
    const id = feature.properties.id;
    assert.ok(!seen.has(id), `дубликат id ${id}`);
    seen.add(id);

    const district = byId.get(id);
    assert.ok(district, `район ${id} есть в districts-summary.json`);

    const center = feature.properties.center;
    assert.ok(
      Array.isArray(center) && center.length === 2 &&
        Number.isFinite(center[0]) && Number.isFinite(center[1]),
      `у района ${id} в контурах есть конечный center`,
    );
    assert.deepEqual(
      district.center,
      center,
      `center района ${id} совпадает в сводке и контурах`,
    );
    assert.ok(
      pointInGeometry(center[0], center[1], feature.geometry),
      `center района ${id} (${feature.properties.name}) внутри полигона`,
    );
  }
  assert.equal(seen.size, 132);
});

test("Центры районов: bbox-центр Некрасовки вне полигона, center — внутри", () => {
  const id = 1255577; // район Некрасовка
  const feature = outlines.features.find((f) => f.properties.id === id);
  const district = summary.districts.find((d) => d.id === id);
  assert.ok(feature && district);
  const bbox = district.bbox;
  const bboxCenter: [number, number] = [
    (bbox[0] + bbox[2]) / 2,
    (bbox[1] + bbox[3]) / 2,
  ];
  assert.equal(
    pointInGeometry(bboxCenter[0], bboxCenter[1], feature.geometry),
    false,
    "bbox-центр Некрасовки вне её полигона",
  );
  const center = district.center;
  assert.ok(center);
  assert.equal(
    pointInGeometry(center[0], center[1], feature.geometry),
    true,
    "center Некрасовки внутри её полигона",
  );
});
