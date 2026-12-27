import { Injectable, signal } from '@angular/core';
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';

const MAPA = 'https://tiles.openfreemap.org/planet';   // calles de OpenStreetMap, gratis y sin clave
const ZOOM = 14;                                       // cuadros de unos 2 km de lado
const VEREDA = 2.6;                                    // cuánto se puede subir a la vereda antes de tocar las casas
const CELDA = 80;
const MEDIO_ANCHO: Record<string, number> = {
  motorway: 8, trunk: 8, primary: 7, secondary: 5.5, tertiary: 5, minor: 4, service: 3, busway: 4,
};

export const METROS_LAT = 111320;

interface Tramo { ax: number; ay: number; bx: number; by: number; medio: number; nombre: string; }
export interface PuntoDeCalle { lat: number; lon: number; rumbo: number; distancia: number; medio: number; }

/** Las calles alrededor del auto. Se bajan solas a medida que avanza: por eso no hay borde del mapa. */
@Injectable({ providedIn: 'root' })
export class CallesService {
  readonly aviso = signal('');
  private plantilla?: Promise<string>;
  private readonly pedidos = new Map<string, Promise<void>>();
  private readonly calles = new Map<string, Tramo[]>();
  private readonly nombres = new Map<string, Tramo[]>();
  private kx = 0;                                       // metros por grado de longitud en esta zona

  /** Se asegura de tener las calles de ese punto y de los cuadros vecinos que estén cerca. */
  async asegurar(lat: number, lon: number): Promise<void> {
    if (!this.kx || Math.abs(this.kx - METROS_LAT * Math.cos((lat * Math.PI) / 180)) > METROS_LAT * 0.01) {
      this.kx = METROS_LAT * Math.cos((lat * Math.PI) / 180);
      this.pedidos.clear(); this.calles.clear(); this.nombres.clear();    // otra ciudad: arranca de cero
    }
    const n = 2 ** ZOOM, r = (lat * Math.PI) / 180;
    const fx = ((lon + 180) / 360) * n, fy = ((1 - Math.asinh(Math.tan(r)) / Math.PI) / 2) * n;
    const faltan: Promise<void>[] = [];
    for (const dx of [-0.25, 0.25]) for (const dy of [-0.25, 0.25]) {
      const x = Math.floor(fx + dx), y = Math.floor(fy + dy), clave = `${x}/${y}`;
      if (!this.pedidos.has(clave)) this.pedidos.set(clave, this.bajar(x, y, clave));
      faltan.push(this.pedidos.get(clave)!);
    }
    await Promise.all(faltan);
  }

  private async bajar(x: number, y: number, clave: string): Promise<void> {
    try {
      this.plantilla ??= fetch(MAPA).then(async (r) => {
        if (!r.ok) throw new Error(`calles: ${r.status}`);
        return ((await r.json()) as { tiles: string[] }).tiles[0];
      });
      const url = (await this.plantilla).replace('{z}', `${ZOOM}`).replace('{x}', `${x}`).replace('{y}', `${y}`);
      const r = await fetch(url);
      if (!r.ok) throw new Error(`calles: ${r.status}`);
      this.leer(new Uint8Array(await r.arrayBuffer()), x, y);
      this.aviso.set('');
    } catch (e) {
      console.warn('No se pudieron bajar las calles', e);
      this.plantilla = undefined;
      this.aviso.set('No llegaron las calles: por ahora podés atravesar las casas.');
      setTimeout(() => this.pedidos.delete(clave), 8000);     // prueba de nuevo más tarde
    }
  }

  /** Convierte un cuadro del mapa en tramos rectos, en metros. */
  leer(datos: Uint8Array, x: number, y: number): void {
    const cuadro = new VectorTile(new PbfReader(datos));
    for (const [capa, destino] of [['transportation', this.calles], ['transportation_name', this.nombres]] as const) {
      const c = cuadro.layers[capa];
      if (!c) continue;
      for (let i = 0; i < c.length; i++) {
        const f = c.feature(i), medio = MEDIO_ANCHO[String(f.properties['class'])];
        if (!medio || f.type !== 2 || f.properties['brunnel'] === 'tunnel') continue;
        const g = f.toGeoJSON(x, y, ZOOM).geometry;
        const lineas = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
        for (const l of lineas) for (let j = 1; j < l.length; j++) {
          this.guardar(destino, {
            ax: l[j - 1][0] * this.kx, ay: l[j - 1][1] * METROS_LAT, bx: l[j][0] * this.kx, by: l[j][1] * METROS_LAT,
            medio, nombre: String(f.properties['name'] ?? ''),
          });
        }
      }
    }
  }

  private guardar(mapa: Map<string, Tramo[]>, t: Tramo): void {
    const [x0, x1] = [Math.min(t.ax, t.bx), Math.max(t.ax, t.bx)].map((v) => Math.floor(v / CELDA));
    const [y0, y1] = [Math.min(t.ay, t.by), Math.max(t.ay, t.by)].map((v) => Math.floor(v / CELDA));
    for (let i = x0; i <= x1; i++) for (let j = y0; j <= y1; j++) {
      const k = `${i},${j}`, l = mapa.get(k);
      if (l) l.push(t); else mapa.set(k, [t]);
    }
  }

  private *cerca(mapa: Map<string, Tramo[]>, x: number, y: number, celdas = 1): Generator<Tramo> {
    const cx = Math.floor(x / CELDA), cy = Math.floor(y / CELDA);
    for (let i = -celdas; i <= celdas; i++) for (let j = -celdas; j <= celdas; j++) yield* mapa.get(`${cx + i},${cy + j}`) ?? [];
  }

  private proyectar(t: Tramo, x: number, y: number) {
    const dx = t.bx - t.ax, dy = t.by - t.ay;
    const s = Math.min(1, Math.max(0, ((x - t.ax) * dx + (y - t.ay) * dy) / (dx * dx + dy * dy || 1)));
    const px = t.ax + dx * s, py = t.ay + dy * s;
    return { px, py, d: Math.hypot(x - px, y - py) };
  }

  /** La calle más cercana, con el punto del medio y hacia dónde va. */
  masCercana(lat: number, lon: number, celdas = 3): PuntoDeCalle | null {
    const x = lon * this.kx, y = lat * METROS_LAT;
    let mejor: PuntoDeCalle | null = null;
    for (const t of this.cerca(this.calles, x, y, celdas)) {
      const { px, py, d } = this.proyectar(t, x, y);
      if (mejor && d >= mejor.distancia) continue;
      mejor = { lat: py / METROS_LAT, lon: px / this.kx, rumbo: Math.atan2(t.bx - t.ax, t.by - t.ay), distancia: d, medio: t.medio };
    }
    return mejor;
  }

  nombre(lat: number, lon: number): string {
    const x = lon * this.kx, y = lat * METROS_LAT;
    let mejor = '', min = 25;
    for (const t of this.cerca(this.nombres, x, y)) {
      const { d } = this.proyectar(t, x, y);
      if (t.nombre && d < min) { min = d; mejor = t.nombre; }
    }
    return mejor;
  }

  /**
   * Si el punto se pasó de la vereda, dice cuánto hay que correrlo (en metros hacia el este y el norte)
   * para volver a la línea de casas. null = está todo bien, o no hay datos de esa zona.
   */
  empujon(lat: number, lon: number): { este: number; norte: number } | null {
    const x = lon * this.kx, y = lat * METROS_LAT;
    let menor = Infinity, este = 0, norte = 0;
    for (const t of this.cerca(this.calles, x, y)) {
      const { px, py, d } = this.proyectar(t, x, y);
      const sobra = d - (t.medio + VEREDA);
      if (sobra <= 0) return null;
      if (sobra < menor) { menor = sobra; este = ((px - x) / d) * sobra; norte = ((py - y) / d) * sobra; }
    }
    return menor < 30 ? { este, norte } : null;
  }

  get metrosLon(): number { return this.kx || METROS_LAT; }
}
