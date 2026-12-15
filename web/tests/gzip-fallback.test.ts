import assert from "node:assert/strict";
import test from "node:test";
import { gzipSync, constants as zlibConstants } from "node:zlib";
import { decompressGzip, inflateGzip } from "../app/check/gzip";

test("gzip fallback: чистый inflate распаковывает динамический и stored-блок", () => {
  const payload = JSON.stringify({
    v: 1,
    address: "Пресненская набережная, 12",
    ids: Array.from({ length: 500 }, (_, i) => 100000 + i),
  });
  const original = Buffer.from(payload, "utf8");
  for (const level of [9, 1, 0]) {
    const gz = new Uint8Array(gzipSync(original, { level }));
    const unpacked = inflateGzip(gz);
    assert.deepEqual(Buffer.from(unpacked), original);
  }
});

test("gzip fallback: decompressGzip отдаёт те же байты и ловит порчу", async () => {
  const original = Buffer.from("Карта окружения: gzip-файл", "utf8");
  const gz = new Uint8Array(gzipSync(original, { level: zlibConstants.Z_BEST_COMPRESSION }));
  const unpacked = await decompressGzip(gz);
  assert.deepEqual(Buffer.from(unpacked), original);

  assert.throws(() => inflateGzip(gz.slice(0, gz.length - 10)));
  const badMagic = gz.slice();
  badMagic[0] = 0;
  assert.throws(() => inflateGzip(badMagic));
});
