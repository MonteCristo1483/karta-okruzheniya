import assert from "node:assert/strict";
import test from "node:test";
import { computeSynthetic } from "../app/check/synthetic";
import type { SyntheticBuilding, SyntheticInput, SyntheticZone } from "../app/check/synthetic";

const CENTER: [number, number] = [37.56, 55.76];
const M_LAT = 110574;
const kx = 111320 * Math.cos((CENTER[1] * Math.PI) / 180);

function toLonLat(dxM: number, dyM: number): [number, number] {
  return [CENTER[0] + dxM / kx, CENTER[1] + dyM / M_LAT];
}

function squareBuilding(
  id: number,
  dxM: number,
  dyM: number,
  height: number,
  halfM = 10,
): SyntheticBuilding {
  const [lon, lat] = toLonLat(dxM, dyM);
  const dLon = halfM / kx;
  const dLat = halfM / M_LAT;
  return {
    properties: { id, height, is_home: true },
    geometry: {
      type: "Polygon",
      coordinates: [
        [
          [lon - dLon, lat - dLat],
          [lon + dLon, lat - dLat],
          [lon + dLon, lat + dLat],
          [lon - dLon, lat + dLat],
          [lon - dLon, lat - dLat],
        ],
      ],
    },
  };
}

function lineZone(
  kind: string,
  from: [number, number],
  to: [number, number],
): SyntheticZone {
  return {
    properties: { kind },
    geometry: {
      type: "LineString",
      coordinates: [toLonLat(...from), toLonLat(...to)],
    },
  };
}

function baseInput(overrides: Partial<SyntheticInput> = {}): SyntheticInput {
  const target = squareBuilding(1, 0, 0, 30, 1);
  return {
    center: CENTER,
    rings: target.geometry.coordinates as unknown as [number, number][][],
    heightM: 30,
    targetId: 1,
    buildings: [target],
    redzones: null,
    routes: null,
    penalties: null,
    crashes: null,
    ...overrides,
  };
}

test("targetId учитывается в парковке и дворе, но не как сосед", () => {
  const target = squareBuilding(1, 0, 0, 30);
  const neighbor = squareBuilding(2, 0, 40, 24);
  const result = computeSynthetic(
    baseInput({
      rings: target.geometry.coordinates as unknown as [number, number][][],
      buildings: [target, neighbor],
    }),
  );

  assert.equal(result.swarm.total, 2);
  assert.equal(result.swarm.residential, 2);
  assert.ok(result.swarm.footprintM2 > 600, "площадь застройки включает сам дом");
  assert.ok(result.swarm.flats > 60, "квартиры включают сам дом");
  assert.ok(
    result.swarm.courtyardM2 < Math.round(Math.PI * 200 * 200) - 700,
    "двор вычитает пятно самого дома",
  );
  assert.equal(result.site.footprints.length, 1);
  assert.ok(result.facade[0].neighborM !== null, "сам дом не становится соседом");
});

test("ж/д и автодороги разделены по типу и сторонам участка", () => {
  const result = computeSynthetic(
    baseInput({
      redzones: [
        lineZone("road", [50, -20], [50, 20]),
        lineZone("railway", [-20, 40], [20, 40]),
      ],
    }),
  );
  const north = result.facade.find((sector) => sector.dir === "N");
  const east = result.facade.find((sector) => sector.dir === "E");
  assert.ok(north && east);
  assert.equal(north.noisyKind, "rail");
  assert.equal(north.roadM, null);
  assert.ok(north.railM !== null && Math.abs(north.railM - 39) <= 2);
  assert.equal(east.noisyKind, "road");
  assert.equal(east.railM, null);
  assert.ok(east.roadM !== null && Math.abs(east.roadM - 49) <= 2);
  assert.deepEqual(result.site.roadSides, ["E"]);
});

test("слой ДТП: отсутствие данных не превращается в ноль, маршруты не считаются дважды", () => {
  const routes = {
    categories: {
      schools: {
        distance_m: 100,
        minutes: 2,
        geometry: {
          coordinates: [toLonLat(0, 0), toLonLat(25, 0), toLonLat(50, 0), toLonLat(100, 0)],
        },
      },
      transport: {
        distance_m: 100,
        minutes: 2,
        geometry: {
          coordinates: [toLonLat(0, 0), toLonLat(25, 0), toLonLat(50, 0), toLonLat(100, 0)],
        },
      },
    },
  };

  const missing = computeSynthetic(baseInput({ crashes: null }));
  assert.equal(missing.safety.available, false);
  assert.equal(missing.safety.crashes250m, 0);
  assert.equal(missing.safety.routeCrashes, 0);
  assert.equal(missing.site.crashesAvailable, false);
  assert.equal(missing.safety.schoolRouteAvailable, false);
  assert.equal(missing.safety.transportRouteAvailable, false);

  const crashPoint = toLonLat(20, 10);
  const present = computeSynthetic(
    baseInput({
      routes,
      crashes: {
        meta: { years: [2020, 2024], total: 1 },
        items: [[crashPoint[0], crashPoint[1], 3, 2023]],
      },
    }),
  );
  assert.equal(present.safety.available, true);
  assert.equal(present.safety.crashes250m, 1);
  assert.equal(present.safety.severe250m, 1);
  assert.equal(present.safety.schoolRouteCrashes, 1);
  assert.equal(present.safety.transportRouteCrashes, 1);
  assert.equal(present.safety.routeCrashes, 1, "пересечение двух маршрутов — один наезд");
  assert.equal(present.safety.schoolRouteAvailable, true);
  assert.equal(present.safety.transportRouteAvailable, true);
  assert.equal(present.site.crashes.length, 1);
});
