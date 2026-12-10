import type { Geometry, Position } from "geojson";

export type LonLatPair = [number, number];

// Web Mercator (спецификация XYZ / slippy map): lon/lat → номер тайла.
export function lonLatToTileXY(lon: number, lat: number, zoom: number): [number, number] {
  const n = 2 ** zoom;
  const clampedLat = Math.max(-85.05112878, Math.min(85.05112878, lat));
  const rad = (clampedLat * Math.PI) / 180;
  const x = Math.floor(((lon + 180) / 360) * n);
  const y = Math.floor(((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n);
  return [Math.min(n - 1, Math.max(0, x)), Math.min(n - 1, Math.max(0, y))];
}

export function cleanLonLatRing(ring: Position[]): LonLatPair[] {
  const pts: LonLatPair[] = [];
  for (const pt of ring) {
    const lon = pt[0];
    const lat = pt[1];
    if (typeof lon !== "number" || typeof lat !== "number") continue;
    const prev = pts[pts.length - 1];
    if (!prev || Math.hypot(lon - prev[0], lat - prev[1]) > 1e-9) {
      pts.push([lon, lat]);
    }
  }
  if (pts.length > 1) {
    const first = pts[0];
    const last = pts[pts.length - 1];
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) < 1e-9) {
      pts.pop();
    }
  }
  if (pts.length >= 3) pts.push(pts[0]);
  return pts;
}

export function ringAreaM2(ring: LonLatPair[]): number {
  if (ring.length < 4) return 0;
  const [lon0, lat0] = ring[0];
  const kx = 111320 * Math.cos((lat0 * Math.PI) / 180);
  const ky = 110574;
  let area2 = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const [lon1, lat1] = ring[i];
    const [lon2, lat2] = ring[i + 1];
    const x1 = (lon1 - lon0) * kx;
    const y1 = (lat1 - lat0) * ky;
    const x2 = (lon2 - lon0) * kx;
    const y2 = (lat2 - lat0) * ky;
    area2 += x1 * y2 - x2 * y1;
  }
  return Math.abs(area2) * 0.5;
}

export function footprintAreaM2(geom: Geometry): number {
  const polygonArea = (rings: Position[][]): number => {
    let area = 0;
    for (let i = 0; i < rings.length; i++) {
      const a = ringAreaM2(cleanLonLatRing(rings[i]));
      area += i === 0 ? a : -a;
    }
    return Math.max(0, area);
  };
  if (geom.type === "Polygon") return polygonArea(geom.coordinates);
  if (geom.type === "MultiPolygon") {
    return geom.coordinates.reduce((acc, poly) => acc + polygonArea(poly), 0);
  }
  return 0;
}

export function haversineM(a: Position, b: Position): number {
  const rad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * rad;
  const dLon = (b[0] - a[0]) * rad;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLon / 2) ** 2;
  return 6371000 * 2 * Math.asin(Math.sqrt(s));
}

export function eachPosition(geometry: Geometry, fn: (p: Position) => void): void {
  if (geometry.type === "GeometryCollection") return;
  const depth =
    geometry.type === "Point"
      ? 0
      : geometry.type === "LineString"
        ? 1
        : geometry.type === "Polygon"
          ? 2
          : 3; // MultiPolygon: polygons -> rings -> positions
  const walk = (coords: unknown, d: number): void => {
    if (d === 0) {
      fn(coords as Position);
      return;
    }
    for (const child of coords as unknown[]) walk(child, d - 1);
  };
  walk(geometry.coordinates as unknown, depth);
}

export function geometryCenter(geometry: Geometry): [number, number] | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let seen = false;
  eachPosition(geometry, ([x, y]) => {
    seen = true;
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  });
  return seen ? [(minX + maxX) / 2, (minY + maxY) / 2] : null;
}

export function nearestPosition(
  geometry: Geometry,
  target: [number, number],
): { point: Position; dist: number } | null {
  let best: { point: Position; dist: number } | null = null;
  eachPosition(geometry, (p) => {
    const dist = haversineM(p, target);
    if (!best || dist < best.dist) best = { point: p, dist };
  });
  return best;
}
