import assert from "node:assert/strict";
import test from "node:test";
import { existsSync, openSync, readSync, closeSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  DEFAULT_COLOR_STOPS,
  colorBucket,
  isColorStopsOrdered,
  resolveBuildingIndex,
} from "../app/color-stops";
import type { ColorStops } from "../app/color-stops";

test("Пороги окраски: порядок стопов и допустимый диапазон", () => {
  assert.equal(isColorStopsOrdered(DEFAULT_COLOR_STOPS), true);
  for (const value of Object.values(DEFAULT_COLOR_STOPS)) {
    assert.ok(value >= 0 && value <= 10, `порог ${value} вне индекса 0..10`);
  }
  assert.equal(isColorStopsOrdered({ ...DEFAULT_COLOR_STOPS, t2: 9 }), false);
  assert.equal(isColorStopsOrdered({ ...DEFAULT_COLOR_STOPS, t1: NaN }), false);
});

test("Пороги окраски: fallback mid для домов без индекса", () => {
  assert.equal(resolveBuildingIndex(null), DEFAULT_COLOR_STOPS.mid);
  assert.equal(resolveBuildingIndex(undefined), DEFAULT_COLOR_STOPS.mid);
  assert.equal(resolveBuildingIndex(Number.NaN), DEFAULT_COLOR_STOPS.mid);
  assert.equal(resolveBuildingIndex(0), 0, "0 — валидный индекс, не fallback");
  assert.equal(colorBucket(null), colorBucket(DEFAULT_COLOR_STOPS.mid));
  assert.equal(colorBucket(null), 2, "fallback без индекса — средняя (3-я) ступень");
  assert.equal(colorBucket(undefined), 2);
  assert.ok(
    DEFAULT_COLOR_STOPS.mid >= DEFAULT_COLOR_STOPS.t2 &&
      DEFAULT_COLOR_STOPS.mid < DEFAULT_COLOR_STOPS.t3,
    "mid должен попадать в среднюю ступень",
  );
});

test("Пороги окраски: границы пяти ступеней", () => {
  const stops: ColorStops = { t1: 5.1, t2: 5.5, t3: 5.8, t4: 6.4, mid: 5.5 };
  assert.equal(colorBucket(4.9, stops), 0);
  assert.equal(colorBucket(5.1, stops), 1);
  assert.equal(colorBucket(5.5, stops), 2);
  assert.equal(colorBucket(5.8, stops), 3);
  assert.equal(colorBucket(6.4, stops), 4);
  assert.equal(colorBucket(8.7, stops), 4);
});

type PmtilesModule = {
  PMTiles: new (source: {
    getKey: () => string;
    getBytes: (offset: number, length: number) => Promise<{ data: ArrayBuffer }>;
    close: () => void;
  }) => {
    getHeader: () => Promise<{
      minLon: number;
      maxLon: number;
      minLat: number;
      maxLat: number;
    }>;
    getZxy: (
      z: number,
      x: number,
      y: number,
    ) => Promise<{ data: ArrayBuffer } | undefined>;
  };
};
type VectorTileModule = {
  VectorTile: new (pbf: unknown) => {
    layers: Record<
      string,
      {
        length: number;
        feature: (i: number) => { id?: number; properties?: Record<string, unknown> };
      }
    >;
  };
};
type PbfModule = { PbfReader: new (data: Uint8Array) => unknown };

test("Пороги окраски: все 5 ступеней непусты на данных buildings.pmtiles", async (t) => {
  const file = resolve(process.cwd(), "public", "data", "buildings.pmtiles");
  if (!existsSync(file)) {
    t.skip("public/data/buildings.pmtiles недоступен (данные не выгружены)");
    return;
  }
  const require = createRequire(import.meta.url);
  const { PMTiles } = (await import(
    pathToFileURL(require.resolve("pmtiles")).href
  )) as PmtilesModule;
  const { VectorTile } = (await import(
    pathToFileURL(require.resolve("@mapbox/vector-tile")).href
  )) as VectorTileModule;
  const { PbfReader } = (await import(
    pathToFileURL(require.resolve("pbf")).href
  )) as PbfModule;

  const Z = 14;
  const fd = openSync(file, "r");
  const source = {
    getKey: () => file,
    getBytes: async (offset: number, length: number) => {
      const buf = Buffer.alloc(length);
      readSync(fd, buf, 0, length, offset);
      return {
        data: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
      };
    },
    close: () => closeSync(fd),
  };
  const counts = [0, 0, 0, 0, 0];
  try {
    const pm = new PMTiles(source);
    const header = await pm.getHeader();
    const lonToX = (lon: number) => Math.floor(((lon + 180) / 360) * 2 ** Z);
    const latToY = (lat: number) => {
      const rad = (lat * Math.PI) / 180;
      return Math.floor(
        ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * 2 ** Z,
      );
    };
    const seen = new Set<number>();
    for (let x = lonToX(header.minLon); x <= lonToX(header.maxLon); x++) {
      for (let y = latToY(header.maxLat); y <= latToY(header.minLat); y++) {
        const tile = await pm.getZxy(Z, x, y);
        if (!tile) continue;
        const layer = new VectorTile(
          new PbfReader(new Uint8Array(tile.data)),
        ).layers.buildings;
        if (!layer) continue;
        for (let i = 0; i < layer.length; i++) {
          const feature = layer.feature(i);
          const props = feature.properties ?? {};
          if (props.index == null || feature.id == null) continue;
          const id = Number(feature.id);
          if (seen.has(id)) continue;
          seen.add(id);
          counts[colorBucket(Number(props.index))] += 1;
        }
      }
    }
  } finally {
    source.close();
  }

  const total = counts.reduce((sum, n) => sum + n, 0);
  assert.ok(total > 0, "в тайлах нет домов с индексом");
  const shares = counts.map((n) => n / total);
  for (let i = 0; i < 5; i++) {
    assert.ok(shares[i] > 0, `ступень ${i + 1} пуста`);
    assert.ok(
      shares[i] >= 0.1 && shares[i] <= 0.4,
      `ступень ${i + 1}: доля ${(shares[i] * 100).toFixed(1)}% вне 10..40%`,
    );
  }
});
