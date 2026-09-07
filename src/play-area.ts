import { LngLat, LngLatBounds } from "maplibre-gl";

export type LngLatPair = [number, number];

export function isValidPolygon(ring: LngLatPair[] | null | undefined): boolean {
  return !!ring && ring.length >= 3;
}

/** Shoelace centroid. x=lng, y=lat. */
export function polygonCentroid(ring: LngLatPair[]): LngLatPair {
  if (ring.length === 0) {
    return [0, 0];
  }
  let twiceArea = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[(i + 1) % ring.length];
    const cross = x1 * y2 - x2 * y1;
    twiceArea += cross;
    cx += (x1 + x2) * cross;
    cy += (y1 + y2) * cross;
  }
  if (Math.abs(twiceArea) < 1e-18) {
    const sum = ring.reduce(
      (acc, [lng, lat]) => [acc[0] + lng, acc[1] + lat] as LngLatPair,
      [0, 0],
    );
    return [sum[0] / ring.length, sum[1] / ring.length];
  }
  return [cx / (3 * twiceArea), cy / (3 * twiceArea)];
}

export function pointInPolygon(point: LngLatPair, ring: LngLatPair[]): boolean {
  const [x, y] = point;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    const intersect =
      yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Preferred play-area center: polygon centroid when it lies inside,
 * otherwise the vertex closest to that centroid (always on the shape).
 */
export function polygonCenter(ring: LngLatPair[]): LngLatPair {
  const centroid = polygonCentroid(ring);
  if (pointInPolygon(centroid, ring)) {
    return centroid;
  }
  let best = ring[0];
  let bestD = Number.POSITIVE_INFINITY;
  for (const vertex of ring) {
    const dx = vertex[0] - centroid[0];
    const dy = vertex[1] - centroid[1];
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = vertex;
    }
  }
  return best;
}

export function polygonBounds(ring: LngLatPair[]): LngLatBounds {
  const bounds = new LngLatBounds(ring[0], ring[0]);
  for (const vertex of ring) {
    bounds.extend(vertex);
  }
  return bounds;
}

export function polygonBBoxAreaM2(ring: LngLatPair[]): number {
  const bounds = polygonBounds(ring);
  const sw = bounds.getSouthWest();
  const ne = bounds.getNorthEast();
  const width = new LngLat(sw.lng, sw.lat).distanceTo(
    new LngLat(ne.lng, sw.lat),
  );
  const height = new LngLat(sw.lng, sw.lat).distanceTo(
    new LngLat(sw.lng, ne.lat),
  );
  return width * height;
}

/** Overpass `(poly:"lat lon lat lon …")` string. */
export function overpassPolyValue(ring: LngLatPair[]): string {
  return ring.map(([lng, lat]) => `${lat} ${lng}`).join(" ");
}

export function applyOverpassAreaFilter(
  query: string,
  mode: "radius" | "polygon",
): string {
  if (mode !== "polygon") {
    return query;
  }
  return query.replaceAll(
    "(around:{{maximum_distance}},{{center}})",
    '(poly:"{{poly}}")',
  );
}
