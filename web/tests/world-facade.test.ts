import assert from "node:assert/strict";
import test from "node:test";
import {
  WORLD_FACADE_BASE,
  WORLD_FACADE_NEAR_ZOOM,
  WORLD_FACADE_SELECTED_BASE,
  worldFacadeBandForHeight,
  worldFacadeCells,
  worldFacadeImage,
  worldFacadeImageName,
  worldFacadeImageSpecs,
  worldFacadeLodForZoom,
  worldFacadePatternExpr,
  worldFacadePixelRatio,
  worldFacadeSeed,
  worldFacadeTextureSize,
} from "../app/world/world-facade";

test("фасады /world: LOD переключается на границе 15.6", () => {
  assert.equal(worldFacadeLodForZoom(13), "far");
  assert.equal(worldFacadeLodForZoom(15.05), "far");
  assert.equal(worldFacadeLodForZoom(WORLD_FACADE_NEAR_ZOOM - 0.01), "far");
  assert.equal(worldFacadeLodForZoom(WORLD_FACADE_NEAR_ZOOM), "near");
  assert.equal(worldFacadeLodForZoom(16.2), "near");
  assert.equal(worldFacadeLodForZoom(18), "near");
});

test("фасады /world: высотные бенды 120–260 / 260–420 / 420+", () => {
  assert.equal(worldFacadeBandForHeight(120), "mid");
  assert.equal(worldFacadeBandForHeight(259.9), "mid");
  assert.equal(worldFacadeBandForHeight(260), "high");
  assert.equal(worldFacadeBandForHeight(419.9), "high");
  assert.equal(worldFacadeBandForHeight(420), "tall");
  assert.equal(worldFacadeBandForHeight(700), "tall");
  assert.equal(WORLD_FACADE_BASE.mid, "#16263f");
  assert.equal(WORLD_FACADE_BASE.high, "#203655");
  assert.equal(WORLD_FACADE_BASE.tall, "#2d486c");
  assert.equal(WORLD_FACADE_SELECTED_BASE, "#3a4046");
});

test("фасады /world: 8 уникальных картинок и мобильные/десктопные размеры", () => {
  const desktop = worldFacadeImageSpecs(false);
  const mobile = worldFacadeImageSpecs(true);
  assert.equal(desktop.length, 8);
  assert.equal(mobile.length, 8);
  const names = new Set(desktop.map((spec) => spec.name));
  assert.equal(names.size, 8);
  assert.ok(names.has("world-facade-mid-far"));
  assert.ok(names.has("world-facade-high-far"));
  assert.ok(names.has("world-facade-tall-far"));
  assert.ok(names.has("world-facade-mid-near"));
  assert.ok(names.has("world-facade-selected-far"));
  assert.ok(names.has("world-facade-selected-near"));

  assert.equal(worldFacadeTextureSize("far", false), 128);
  assert.equal(worldFacadeTextureSize("near", false), 256);
  assert.equal(worldFacadePixelRatio(false), 1.25);
  assert.equal(worldFacadeTextureSize("far", true), 128);
  assert.equal(worldFacadeTextureSize("near", true), 192);
  assert.equal(worldFacadePixelRatio(true), 1);
  for (const spec of desktop) {
    assert.equal(spec.pixelRatio, 1.25);
    assert.equal(
      spec.size,
      spec.lod === "far" ? 128 : 256,
    );
  }
  for (const spec of mobile) {
    assert.equal(spec.pixelRatio, 1);
    assert.equal(spec.size, spec.lod === "far" ? 128 : 192);
  }
});

test("фасады /world: seed и пиксели детерминированы, варианты различаются", () => {
  assert.equal(
    worldFacadeSeed("near", "normal", "mid"),
    worldFacadeSeed("near", "normal", "mid"),
  );
  assert.notEqual(
    worldFacadeSeed("near", "normal", "mid"),
    worldFacadeSeed("near", "normal", "high"),
  );
  assert.notEqual(
    worldFacadeSeed("near", "normal", "mid"),
    worldFacadeSeed("far", "normal", "mid"),
  );
  assert.notEqual(
    worldFacadeSeed("near", "normal", "mid"),
    worldFacadeSeed("near", "selected", null),
  );

  const a = worldFacadeImage("far", "normal", "mid", 128);
  const b = worldFacadeImage("far", "normal", "mid", 128);
  assert.equal(a.width, 128);
  assert.equal(a.height, 128);
  assert.equal(a.data.length, 128 * 128 * 4);
  assert.deepEqual(Array.from(a.data), Array.from(b.data));

  const high = worldFacadeImage("far", "normal", "high", 128);
  assert.notDeepEqual(Array.from(a.data), Array.from(high.data));

  const near = worldFacadeImage("near", "normal", "mid", 256);
  assert.equal(near.data.length, 256 * 256 * 4);
  assert.notDeepEqual(
    Array.from(a.data.slice(0, 4000)),
    Array.from(near.data.slice(0, 4000)),
  );

  // Альфа непрозрачная, базовый пиксель совпадает с цветом фасада.
  assert.equal(a.data[3], 255);
  assert.equal(a.data[0], 0x16);
  assert.equal(a.data[1], 0x26);
  assert.equal(a.data[2], 0x3f);
  const selected = worldFacadeImage("near", "selected", null, 256);
  assert.equal(selected.data[0], 0x3a);
  assert.equal(selected.data[1], 0x40);
  assert.equal(selected.data[2], 0x46);
});

test("фасады /world: плотность окон 30–40%, тёмные этажи, selected плотнее", () => {
  for (const lod of ["far", "near"] as const) {
    const size = worldFacadeTextureSize(lod, false);
    const cells = worldFacadeCells(lod, "normal", "mid", size);
    const lit = cells.filter((cell) => cell.lit).length;
    const ratio = lit / cells.length;
    assert.ok(ratio >= 0.3 && ratio <= 0.42, `ratio ${ratio} for ${lod}`);

    const litRows = new Set(cells.filter((c) => c.lit).map((c) => c.row));
    assert.ok(
      litRows.size < new Set(cells.map((c) => c.row)).size,
      `должен быть тёмный этаж (${lod})`,
    );

    for (const cell of cells) {
      assert.ok(cell.x >= 0 && cell.y >= 0);
      assert.ok(cell.x + cell.w <= size && cell.y + cell.h <= size);
    }

    const selectedCells = worldFacadeCells(lod, "selected", null, size);
    const selectedRatio =
      selectedCells.filter((cell) => cell.lit).length / selectedCells.length;
    assert.ok(selectedRatio > ratio + 0.15, `selected ${selectedRatio} vs ${ratio}`);
    const selectedLitRows = new Set(
      selectedCells.filter((cell) => cell.lit).map((cell) => cell.row),
    );
    assert.equal(
      selectedLitRows.size,
      new Set(selectedCells.map((cell) => cell.row)).size,
    );
  }
});

test("фасады /world: selected-ветка pattern по явному id, без feature-state", () => {
  const nearSelected = worldFacadePatternExpr("near", 28121119);
  const nearJson = JSON.stringify(nearSelected);
  assert.ok(Array.isArray(nearSelected));
  assert.equal((nearSelected as unknown[])[0], "case");
  assert.ok(nearJson.includes("world-facade-selected-near"));
  assert.ok(nearJson.includes("world-facade-mid-near"));
  assert.ok(nearJson.includes("world-facade-high-near"));
  assert.ok(nearJson.includes("world-facade-tall-near"));
  assert.ok(nearJson.includes("28121119"));
  assert.ok(!nearJson.includes("feature-state"));

  const farPlain = worldFacadePatternExpr("far", null);
  const farJson = JSON.stringify(farPlain);
  assert.equal((farPlain as unknown[])[0], "step");
  assert.ok(farJson.includes("world-facade-mid-far"));
  assert.ok(farJson.includes("world-facade-tall-far"));
  assert.ok(!farJson.includes("selected"));

  assert.notEqual(
    worldFacadeImageName("far", "normal", "mid"),
    worldFacadeImageName("far", "selected", null),
  );
});
