export const EARTH_KM = 40075;
export const MOON_KM = 384400;
export const KM_PER_MI = 1.609344;
const RAD = Math.PI / 180;

/** Great-circle distance in km between two { lat, lon } points. */
export function distanceKm(a, b) {
  const dLat = (b.lat - a.lat) * RAD;
  const dLon = (b.lon - a.lon) * RAD;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371.0088 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Points along the great circle, as [lon, lat]. */
export function greatCircle(a, b, steps = 24) {
  const d = distanceKm(a, b) / 6371.0088;
  if (d < 1e-6) return [[a.lon, a.lat]];
  const xyz = (p) => [Math.cos(p.lat * RAD) * Math.cos(p.lon * RAD), Math.cos(p.lat * RAD) * Math.sin(p.lon * RAD), Math.sin(p.lat * RAD)];
  const A = xyz(a);
  const B = xyz(b);
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const p = Math.sin((1 - t) * d) / Math.sin(d);
    const q = Math.sin(t * d) / Math.sin(d);
    const [x, y, z] = [0, 1, 2].map((k) => p * A[k] + q * B[k]);
    return [Math.atan2(y, x) / RAD, Math.atan2(z, Math.hypot(x, y)) / RAD];
  });
}

/**
 * The longitude to centre a map on so the drawn routes are not cut in two:
 * the middle of whatever is left after removing the widest empty band.
 */
export function centreLongitude(lons) {
  if (!lons.length) return 0;
  const s = [...new Set(lons.map((l) => ((l % 360) + 360) % 360))].sort((a, b) => a - b);
  let gap = s[0] + 360 - s.at(-1);
  let start = s[0];
  let end = s.at(-1);
  for (let i = 1; i < s.length; i++) {
    if (s[i] - s[i - 1] > gap) {
      gap = s[i] - s[i - 1];
      start = s[i];
      end = s[i - 1] + 360;
    }
  }
  const mid = (start + end) / 2;
  return ((mid + 540) % 360) - 180;
}

/** The way from a to b along the great circle, in degrees clockwise from north. */
export function bearing(a, b) {
  const [p, q, turn] = [a.lat * RAD, b.lat * RAD, (b.lon - a.lon) * RAD];
  return Math.atan2(Math.sin(turn) * Math.cos(q), Math.cos(p) * Math.sin(q) - Math.sin(p) * Math.cos(q) * Math.cos(turn)) / RAD;
}
/** Where you get to from a, going `way` for this many degrees of arc. */
export function onward(a, way, arc) {
  const [p, d, w] = [a.lat * RAD, arc * RAD, way * RAD];
  const lat = Math.asin(Math.sin(p) * Math.cos(d) + Math.cos(p) * Math.sin(d) * Math.cos(w));
  return { lon: a.lon + Math.atan2(Math.sin(w) * Math.sin(d) * Math.cos(p), Math.cos(d) - Math.sin(p) * Math.sin(lat)) / RAD, lat: lat / RAD };
}
