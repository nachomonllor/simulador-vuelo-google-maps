import { Injectable } from '@angular/core';
import { EstadoVuelo, Mandos, Objetivo } from '../modelos/estado-vuelo';
import { Lugar } from '../modelos/lugares';

const RAD = Math.PI / 180;
const GRAVEDAD = 9.81;
const METROS_POR_GRADO = 111320;

// ---------- Ajustes de vuelo ----------
export const VEL_SONIDO = 340;           // m/s
export const VEL_MIN_KMH = 150;
export const VEL_MAX_KMH = 3 * VEL_SONIDO * 3.6; // Mach 3 = 3672 km/h
export const GIRO_MAX = 0.6;             // radianes por segundo, para que a 150 km/h no gire como un trompo
const CURVA_MOTOR = 2.2;                 // más alto = más precisión a baja velocidad
const ACELERACION = 30;                  // m/s ganados o perdidos por segundo
const CABECEO_POR_SEG = 35 * RAD;
const CABECEO_MAX = 60 * RAD;
const G_MAX = 8;                         // a mucha velocidad el avión no puede subir ni bajar tan de golpe
const ALABEO_POR_SEG = 110 * RAD;
const ALABEO_MAX = 75 * RAD;
const FUERZA_GIRO = 1.8;                 // 1 = giro real; más alto = dobla más cerrado
const ALTURA_MINIMA = 15;                // sobre el suelo

const limitar = (x: number, min: number, max: number) => Math.min(max, Math.max(min, x));

/** Física del avión. No sabe nada de mapas ni de pantallas: recibe mandos y actualiza el estado. */
@Injectable({ providedIn: 'root' })
export class VueloService {
  readonly estado: EstadoVuelo = {
    lat: 0, lon: 0, alt: 0, piso: 0, rumbo: 0, cabeceo: 0, alabeo: 0,
    vel: 0, velVertical: 0, acelerador: 0.4, motor: 0.4, g: 1,
  };

  reiniciar(lugar: Omit<Lugar, 'calle'>, piso: number): void {
    const acelerador = this.motorPara(500 / 3.6);
    Object.assign(this.estado, {
      lat: lugar.lat, lon: lugar.lon, piso, alt: piso + lugar.alt, rumbo: lugar.rumbo * RAD,
      cabeceo: 0, alabeo: 0, velVertical: 0, g: 1,
      acelerador, motor: acelerador, vel: this.velocidadPara(acelerador),
    });
  }

  /** Velocidad (m/s) a la que se estabiliza el avión con ese nivel de motor. */
  velocidadPara(motor: number): number {
    return (VEL_MIN_KMH + (VEL_MAX_KMH - VEL_MIN_KMH) * Math.pow(motor, CURVA_MOTOR)) / 3.6;
  }

  /** La cuenta inversa: cuánto motor hace falta para esa velocidad (m/s). */
  motorPara(vel: number): number {
    return Math.pow(limitar((vel * 3.6 - VEL_MIN_KMH) / (VEL_MAX_KMH - VEL_MIN_KMH), 0, 1), 1 / CURVA_MOTOR);
  }

  /** Avanza dt segundos. Si hay un objetivo, vuela el piloto automático y las flechas no cuentan. */
  mover(dt: number, m: Mandos, auto?: Objetivo): void {
    const e = this.estado;

    // Motor: la turbina tarda en llegar a lo que pide el acelerador, y la velocidad sigue a la turbina
    e.acelerador = auto ? this.motorPara(auto.vel) : limitar(e.acelerador + m.acelerar * 0.3 * dt, 0, 1);
    e.motor += (e.acelerador - e.motor) * (1 - Math.exp(-1.3 * dt));
    const objetivo = this.velocidadPara(e.motor);
    e.vel += limitar(objetivo - e.vel, -ACELERACION * dt, ACELERACION * dt);

    // Cabeceo: sin tocar nada se nivela solo, despacio
    const cabeceoAntes = e.cabeceo;
    const ritmo = Math.min(CABECEO_POR_SEG, (G_MAX * GRAVEDAD) / e.vel);
    e.cabeceo = auto
      ? e.cabeceo + limitar(auto.cabeceo - e.cabeceo, -0.4 * ritmo * dt, 0.4 * ritmo * dt)
      : m.palanca
      ? limitar(e.cabeceo + m.palanca * ritmo * dt, -CABECEO_MAX, CABECEO_MAX)
      : e.cabeceo * Math.exp(-0.5 * dt);

    // Alabeo y giro coordinado: velocidad de giro = g · tan(alabeo) / velocidad
    const alabeoAuto = auto ? limitar(Math.atan((auto.giro * e.vel) / (FUERZA_GIRO * GRAVEDAD)), -ALABEO_MAX, ALABEO_MAX) : 0;
    e.alabeo = auto
      ? e.alabeo + limitar(alabeoAuto - e.alabeo, -0.6 * ALABEO_POR_SEG * dt, 0.6 * ALABEO_POR_SEG * dt)
      : m.giro
      ? limitar(e.alabeo + m.giro * ALABEO_POR_SEG * dt, -ALABEO_MAX, ALABEO_MAX)
      : e.alabeo * Math.exp(-2.5 * dt);
    const giroPorSeg = limitar((FUERZA_GIRO * GRAVEDAD * Math.tan(e.alabeo)) / e.vel, -GIRO_MAX, GIRO_MAX);
    e.rumbo = (e.rumbo + giroPorSeg * dt + 2 * Math.PI) % (2 * Math.PI);

    // Metros recorridos -> grados de latitud y longitud
    const horizontal = e.vel * Math.cos(e.cabeceo) * dt;
    e.lat = limitar(e.lat + (horizontal * Math.cos(e.rumbo)) / METROS_POR_GRADO, -85, 85);
    e.lon += (horizontal * Math.sin(e.rumbo)) / (METROS_POR_GRADO * Math.cos(e.lat * RAD));
    if (e.lon > 180) e.lon -= 360;
    if (e.lon < -180) e.lon += 360;
    e.velVertical = e.vel * Math.sin(e.cabeceo);
    e.alt += e.velVertical * dt;

    // No hay choques: atraviesa los edificios, y contra el suelo se nivela y sigue de largo
    if (e.alt < e.piso + ALTURA_MINIMA) {
      e.alt = e.piso + ALTURA_MINIMA;
      if (e.cabeceo < 0) e.cabeceo *= Math.exp(-6 * dt);
      e.velVertical = Math.max(0, e.velVertical);
    }

    // Fuerza G aproximada, solo para mostrar en el HUD
    const lateral = (e.vel * giroPorSeg) / GRAVEDAD;
    const vertical = Math.cos(e.cabeceo) + (e.vel * (e.cabeceo - cabeceoAntes)) / dt / GRAVEDAD;
    const g = Math.sign(vertical || 1) * Math.hypot(lateral, vertical);
    e.g += (limitar(g, -3, 9) - e.g) * (1 - Math.exp(-6 * dt));
  }
}
