import { Injectable, inject } from '@angular/core';
import { EstadoAuto, MandosAuto } from '../modelos/estado-auto';
import { CallesService, METROS_LAT } from './calles.service';

// ---------- Ajustes del auto: jugá con estos números ----------
const EMPUJE_MAX = 8.5;        // m/s² al arrancar
const POTENCIA = 165;          // watts por kilo
const RESISTENCIA = 0.00085;   // del aire: más alto = menos velocidad final
const FRENADA = 11;
const ATRAS_MAX = 9;           // m/s en marcha atrás
const VOLANTE_MAX = 0.6;       // radianes, a baja velocidad
const ENTRE_EJES = 2.55;
const AGARRE = 6;              // más bajo = derrapa más
const AGARRE_FRENO_MANO = 1.3;
const GIRO_POR_AGARRE = 12.5;  // m/s² de costado que aguantan las gomas
const MARCHAS = [0, 14, 24, 35, 47, 65];

const limitar = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Física del auto. No sabe nada de la pantalla: recibe mandos y actualiza el estado. */
@Injectable({ providedIn: 'root' })
export class ManejoService {
  private readonly calles = inject(CallesService);
  readonly estado: EstadoAuto = {
    lat: 0, lon: 0, piso: 0, rumbo: 0, vel: 0, derrape: 0, marcha: 1, rpm: 0.16, acelerador: 0, golpe: 0,
  };
  private costado = 0;         // velocidad hacia la derecha: es lo que se siente como derrape
  private volante = 0;

  colocar(lat: number, lon: number, rumbo: number): void {
    Object.assign(this.estado, { lat, lon, rumbo, vel: 0, derrape: 0, marcha: 1, rpm: 0.16, golpe: 0 });
    this.costado = this.volante = 0;
  }

  mover(dt: number, m: MandosAuto): void {
    const e = this.estado;
    let v = e.vel;
    const rapidez = Math.abs(v);

    // Acelerar y frenar
    if (m.acelerador) v += (v < -0.5 ? FRENADA : Math.min(EMPUJE_MAX, POTENCIA / Math.max(rapidez, 1))) * m.acelerador * dt;
    if (m.freno) v = v > 0.5 ? Math.max(0, v - FRENADA * m.freno * dt) : Math.max(-ATRAS_MAX, v - 4 * m.freno * dt);
    if (m.freno_mano) v -= Math.sign(v) * Math.min(rapidez, 5.5 * dt);
    if (!m.acelerador && !m.freno) v -= Math.sign(v) * Math.min(Math.abs(v), 1.4 * dt);
    v -= v * Math.abs(v) * RESISTENCIA * dt;

    // Volante: gira menos cuanto más rápido vas, y nunca más de lo que aguantan las gomas
    const tope = VOLANTE_MAX / (1 + (rapidez / 14) ** 1.3);
    this.volante += limitar(m.volante * tope - this.volante, -2.4 * dt, 2.4 * dt);
    const giroMax = (GIRO_POR_AGARRE / Math.max(rapidez, 3)) * (m.freno_mano ? 1.5 : 1);
    const giro = limitar((v / ENTRE_EJES) * Math.tan(this.volante), -giroMax, giroMax);

    // Al girar el auto, la velocidad que traía queda en parte de costado
    const antes = e.rumbo;
    e.rumbo = (e.rumbo + giro * dt + 2 * Math.PI) % (2 * Math.PI);
    let este = v * Math.sin(antes) + this.costado * Math.cos(antes);
    let norte = v * Math.cos(antes) - this.costado * Math.sin(antes);
    const [s, c] = [Math.sin(e.rumbo), Math.cos(e.rumbo)];
    const separar = () => { v = este * s + norte * c; this.costado = este * c - norte * s; };
    separar();
    this.costado *= Math.exp(-(m.freno_mano ? AGARRE_FRENO_MANO : AGARRE) * dt);
    este = v * s + this.costado * c;
    norte = v * c - this.costado * s;

    e.lat += (norte * dt) / METROS_LAT;
    e.lon += (este * dt) / this.calles.metrosLon;

    // Línea de casas: lo devuelve a la vereda, le saca la velocidad que llevaba contra la pared y raspa un poco
    e.golpe = 0;
    const p = this.calles.empujon(e.lat, e.lon);
    if (p) {
      const largo = Math.hypot(p.este, p.norte);
      e.lat += p.norte / METROS_LAT;
      e.lon += p.este / this.calles.metrosLon;
      if (largo < 6) {
        const [nx, ny] = [p.este / (largo || 1), p.norte / (largo || 1)];
        const contra = -(este * nx + norte * ny);
        if (contra > 0) {
          este += nx * contra * 1.2;
          norte += ny * contra * 1.2;
          const roce = Math.max(0, 1 - 0.05 * contra - 0.6 * dt);
          este *= roce; norte *= roce;
          separar();
          e.golpe = limitar((contra - 1) / 12, 0, 1);
        }
      } else v = this.costado = 0;
    }

    e.vel = v;
    e.acelerador = m.acelerador;
    e.derrape = limitar((Math.abs(this.costado) - 1.3) / 5, 0, 1);

    // Caja automática, para el tablero y el sonido
    const r = Math.abs(v);
    if (v < -0.5) { e.marcha = -1; e.rpm = 0.2 + (0.6 * r) / ATRAS_MAX; return; }
    let g = Math.max(1, e.marcha);
    while (g < 5 && r > MARCHAS[g]) g++;
    while (g > 1 && r < MARCHAS[g - 1] * 0.82) g--;
    e.marcha = g;
    e.rpm = limitar(0.16 + (0.84 * r) / MARCHAS[g], 0.16, 1);
  }
}
