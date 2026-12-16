import assert from "node:assert/strict";
import test from "node:test";
import {
  activeNoiseM,
  computeSynthetic,
  isNoiseClose,
  isNoiseFar,
  isNoiseWarn,
  isQuietCourtyardSide,
  NOISE_CLOSE_M,
  NOISE_FAR_M,
  NOISE_WARN_M,
  PARKING_NORM_M2_PER_CAR,
  parkingEstimateNote,
  parkingPressure,
  parkingVerdict,
  radarLabel,
  radarSide,
  SOLAR_NO_ESTIMATE_TEXT,
  summarizeFacade,
} from "../app/check/synthetic";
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
  height: number | null,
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

test("Схема 1: без соседа дорога в 80 м — «До дороги 80 м», не свободно и не тихо", () => {
  const result = computeSynthetic(
    baseInput({
      redzones: [lineZone("road", [-20, 81], [20, 81])],
    }),
  );
  const north = result.facade.find((sector) => sector.dir === "N");
  assert.ok(north);
  assert.equal(north.neighborM, null);
  assert.ok(north.noisyM !== null && Math.abs(north.noisyM - 80) <= 2);
  const side = radarSide(north);
  assert.equal(side.kind, "noise");
  const label = radarLabel(side);
  assert.equal(label.title, "До дороги 80 м");
  assert.doesNotMatch(label.title, /Свободно/);
  assert.doesNotMatch(label.hint, /тихо/i);
  assert.equal(isQuietCourtyardSide(north), false);
  assert.equal(summarizeFacade(result.facade).quietDirs.includes("N"), false);
});

test("Схема 1: свободный сектор без шума — свободно, но не «во двор»", () => {
  const result = computeSynthetic(baseInput());
  const north = result.facade.find((sector) => sector.dir === "N");
  assert.ok(north);
  assert.equal(north.neighborM, null);
  assert.equal(activeNoiseM(north), null);
  const side = radarSide(north);
  assert.equal(side.kind, "free");
  const label = radarLabel(side);
  assert.equal(label.title, "Свободно 120+ м");
  assert.match(label.hint, /открытый простор/);
  assert.doesNotMatch(label.hint, /двор/);
  assert.equal(isQuietCourtyardSide(north), false);
  assert.deepEqual(summarizeFacade(result.facade).quietDirs, []);
});

test("Схема 1: стена 25 м приоритетнее дороги 50 м", () => {
  const target = squareBuilding(1, 0, 0, 30, 1);
  const neighbor = squareBuilding(2, 0, 36, 12, 10);
  const result = computeSynthetic(
    baseInput({
      rings: target.geometry.coordinates as unknown as [number, number][][],
      buildings: [target, neighbor],
      redzones: [lineZone("road", [-20, 51], [20, 51])],
    }),
  );
  const north = result.facade.find((sector) => sector.dir === "N");
  assert.ok(north);
  assert.ok(north.tallNeighborM !== null && Math.abs(north.tallNeighborM - 25) <= 2);
  assert.ok(activeNoiseM(north) !== null, "дорога в 50 м ещё активна");
  const side = radarSide(north);
  assert.equal(side.kind, "wall");
  assert.ok(side.meters !== null && Math.abs(side.meters - 25) <= 2);
  const label = radarLabel(side);
  assert.match(label.title, /^Дом .* в 25 м$/);
  assert.equal(label.hint, "(окна в окна)");
});

test("Схема 1: единые пороги 65/100/120 и сводка согласованы", () => {
  assert.equal(NOISE_CLOSE_M, 65);
  assert.equal(NOISE_WARN_M, 100);
  assert.equal(NOISE_FAR_M, 120);
  assert.equal(isNoiseClose(64.9), true);
  assert.equal(isNoiseClose(65), false);
  assert.equal(isNoiseWarn(99.9), true);
  assert.equal(isNoiseWarn(100), false);
  assert.equal(isNoiseFar(119.9), false);
  assert.equal(isNoiseFar(120), true);
  assert.equal(isNoiseFar(null), true);

  const target = squareBuilding(1, 0, 0, 30, 1);
  const neighbor = squareBuilding(2, 0, 51, 30, 10);
  const result = computeSynthetic(
    baseInput({
      rings: target.geometry.coordinates as unknown as [number, number][][],
      buildings: [target, neighbor],
      redzones: [lineZone("road", [-20, -61], [20, -61])],
    }),
  );
  const summary = summarizeFacade(result.facade);
  assert.deepEqual(summary.quietDirs, ["N"], "стена во дворе без шума — тихая сторона");
  assert.deepEqual(summary.roadDirs, ["S"], "дорога в 60 м — шумная сторона (< 65)");
  assert.deepEqual(summary.railDirs, []);
  for (const sector of result.facade) {
    assert.equal(isQuietCourtyardSide(sector), summary.quietDirs.includes(sector.dir));
  }
});

test("Калибровка парковки: 25 м²/авто → 5, 10 → ≤3, 50 → ≥7", () => {
  assert.equal(PARKING_NORM_M2_PER_CAR, 25);
  assert.equal(parkingPressure(25), 5);
  const tight = parkingPressure(10);
  assert.ok(tight !== null && tight <= 3, "10 м²/авто — тесная оценка ≤3");
  const free = parkingPressure(50);
  assert.ok(free !== null && free >= 7, "50 м²/авто — свободная оценка ≥7");
  assert.equal(parkingPressure(null), null);
});

test("Парковка без жилых корпусов: null-состояние и «нет жилых корпусов», без 10/10", () => {
  const nonHome = squareBuilding(1, 0, 0, 30, 10);
  nonHome.properties.is_home = false;
  const result = computeSynthetic(
    baseInput({
      rings: nonHome.geometry.coordinates as unknown as [number, number][][],
      buildings: [nonHome],
    }),
  );

  assert.equal(result.swarm.residential, 0);
  assert.equal(result.swarm.cars, 0);
  assert.equal(result.swarm.m2PerCar, null);
  assert.equal(result.swarm.pressure, null);
  assert.equal(result.swarm.state, "no_residential");
  assert.equal(result.swarm.estimated, false);

  const verdict = parkingVerdict(result.swarm);
  const note = parkingEstimateNote(result.swarm);
  for (const text of [verdict, note]) {
    assert.match(text, /нет жилых корпусов/i);
    assert.doesNotMatch(text, /двор занят застройкой/i);
    assert.doesNotMatch(text, /10 из 10/);
  }
});

test("Дом с центром за 200 м не раздувает площадь и жилые корпуса двора", () => {
  const target = squareBuilding(1, 0, 0, 30, 10);
  const outside = squareBuilding(2, 205, 0, 30, 20);
  const rings = target.geometry.coordinates as unknown as [number, number][][];
  const alone = computeSynthetic(baseInput({ rings, buildings: [target] }));
  const withOutside = computeSynthetic(
    baseInput({ rings, buildings: [target, outside] }),
  );

  assert.equal(withOutside.swarm.total, alone.swarm.total);
  assert.equal(withOutside.swarm.residential, alone.swarm.residential);
  assert.equal(withOutside.swarm.footprintM2, alone.swarm.footprintM2);
  assert.equal(withOutside.swarm.floorAreaM2, alone.swarm.floorAreaM2);
  assert.equal(withOutside.swarm.courtyardM2, alone.swarm.courtyardM2);
});

test("Формулировки парковки: явная оценка окружения без ложного «во дворе»", () => {
  const target = squareBuilding(1, 0, 0, 30, 10);
  // Плотное окружение с известными высотами: незастроенной площади меньше 80%.
  const dense = squareBuilding(2, 120, 0, 30, 100);
  const result = computeSynthetic(
    baseInput({
      rings: target.geometry.coordinates as unknown as [number, number][][],
      buildings: [target, dense],
    }),
  );

  assert.ok(result.swarm.pressure !== null);
  assert.equal(result.swarm.estimated, true);
  assert.equal(result.swarm.state, "estimate");
  const verdict = parkingVerdict(result.swarm);
  assert.match(verdict, /оценк/i);
  assert.doesNotMatch(verdict, /Свобода парковки во дворе/i);
  assert.doesNotMatch(verdict, /двор занят застройкой/i);
  const note = parkingEstimateNote(result.swarm);
  assert.match(note, /оценк/i);
  assert.doesNotMatch(note, /двор занят застройкой/i);
});

test("Парковка без высот корпусов: no_estimate и «нет данных о высоте», без 10/10", () => {
  const target = squareBuilding(1, 0, 0, null, 10);
  const dense = squareBuilding(2, 120, 0, null, 100);
  const result = computeSynthetic(
    baseInput({
      rings: target.geometry.coordinates as unknown as [number, number][][],
      heightM: null,
      buildings: [target, dense],
    }),
  );

  assert.equal(result.swarm.state, "no_estimate");
  assert.equal(result.swarm.pressure, null);
  assert.equal(result.swarm.m2PerCar, null);
  assert.equal(result.swarm.estimated, false);
  assert.deepEqual(result.swarm.noEstimateReasons, ["no_heights"]);
  const verdict = parkingVerdict(result.swarm);
  const note = parkingEstimateNote(result.swarm);
  for (const text of [verdict, note]) {
    assert.match(text, /нет достоверной оценки/i);
    assert.match(text, /нет данных о высоте/i);
    assert.doesNotMatch(text, /\b10\s+из\s+10\b/);
  }
});

test("Солнце и этажи: доля известных высот < 0.5 — no_estimate и честный текст", () => {
  // Сами дома вокруг: 3 жилых корпуса, известна высота только у одного → 1/3 < 0.5.
  const target = squareBuilding(1, 0, 0, null, 10);
  const knownNeighbor = squareBuilding(2, 120, 0, 30, 100);
  const unknownNeighbor = squareBuilding(3, -120, 0, null, 100);
  const result = computeSynthetic(
    baseInput({
      rings: target.geometry.coordinates as unknown as [number, number][][],
      heightM: null,
      buildings: [target, knownNeighbor, unknownNeighbor],
    }),
  );
  assert.equal(result.solar.state, "no_estimate");
  assert.equal(
    SOLAR_NO_ESTIMATE_TEXT,
    "Нет данных о высоте соседних корпусов — сценарную оценку не строим",
  );

  // Достаточно известных высот (все 2 корпуса) — сценарий строится как раньше.
  const knownTarget = squareBuilding(1, 0, 0, 30, 10);
  const neighbor = squareBuilding(2, 120, 0, 30, 100);
  const estimated = computeSynthetic(
    baseInput({
      rings: knownTarget.geometry.coordinates as unknown as [number, number][][],
      buildings: [knownTarget, neighbor],
    }),
  );
  assert.equal(estimated.solar.state, "estimate");
  assert.ok(estimated.solar.recommendedFloor !== null || estimated.solar.shadowM >= 0);
});

test("Парковка при нереалистичной незастроенной площади: no_estimate, без числового балла", () => {
  const target = squareBuilding(1, 0, 0, 30, 10);
  const neighbor = squareBuilding(2, 60, 0, 30, 10);
  const result = computeSynthetic(
    baseInput({
      rings: target.geometry.coordinates as unknown as [number, number][][],
      buildings: [target, neighbor],
    }),
  );

  assert.equal(result.swarm.pressure, null);
  assert.equal(result.swarm.m2PerCar, null);
  assert.equal(result.swarm.state, "no_estimate");
  assert.deepEqual(result.swarm.noEstimateReasons, ["sparse_data"]);
  const verdict = parkingVerdict(result.swarm);
  assert.match(verdict, /нет достоверной оценки/i);
  assert.match(verdict, /слишком мало данных о застройке/i);
  assert.doesNotMatch(verdict, /\b10\s+из\s+10\b/);
});

test("Парковка с дублями адресов в радиусе: no_estimate даже при известных высотах", () => {
  const target = squareBuilding(1, 0, 0, 30, 10);
  target.properties.address = "Апрельская улица, 1";
  const dense = squareBuilding(2, 120, 0, 30, 100);
  dense.properties.address = "р-н Бекасово, ул Апрельская, 1";
  const result = computeSynthetic(
    baseInput({
      rings: target.geometry.coordinates as unknown as [number, number][][],
      buildings: [target, dense],
    }),
  );

  assert.equal(result.swarm.pressure, null);
  assert.equal(result.swarm.state, "no_estimate");
  assert.deepEqual(result.swarm.noEstimateReasons, ["duplicate_addresses"]);
  assert.match(parkingVerdict(result.swarm), /дубли адресов/i);
});

test("Парковка с нормальными данными и плотной застройкой: оценка работает как раньше", () => {
  const target = squareBuilding(1, 0, 0, 30, 10);
  const dense = squareBuilding(2, 120, 0, 30, 100);
  const result = computeSynthetic(
    baseInput({
      rings: target.geometry.coordinates as unknown as [number, number][][],
      buildings: [target, dense],
    }),
  );

  assert.equal(result.swarm.state, "estimate");
  assert.equal(result.swarm.estimated, true);
  assert.deepEqual(result.swarm.noEstimateReasons, []);
  assert.ok(result.swarm.pressure !== null);
  assert.ok(result.swarm.m2PerCar !== null);
  assert.match(parkingVerdict(result.swarm), /Оценка свободы парковки/i);
  assert.match(parkingEstimateNote(result.swarm), /оценка по контурам/i);
});
