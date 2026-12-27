/** Cuentas sobre la Tierra. Latitudes y longitudes en grados; rumbos en radianes; distancias en metros. */
const RAD = Math.PI / 180;
const RADIO_TIERRA = 6371000;

export interface Punto { lat: number; lon: number; }

export function distancia(a: Punto, b: Punto): number {
  const dLat = (b.lat - a.lat) * RAD, dLon = (b.lon - a.lon) * RAD;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLon / 2) ** 2;
  return 2 * RADIO_TIERRA * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Rumbo para ir de a hasta b: 0 = norte, π/2 = este. */
export function rumboHacia(a: Punto, b: Punto): number {
  const dLon = (b.lon - a.lon) * RAD, la = a.lat * RAD, lb = b.lat * RAD;
  return Math.atan2(Math.sin(dLon) * Math.cos(lb), Math.cos(la) * Math.sin(lb) - Math.sin(la) * Math.cos(lb) * Math.cos(dLon));
}

/** Lleva un ángulo al rango -π a π (el camino más corto para girar). */
export function anguloCorto(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}
