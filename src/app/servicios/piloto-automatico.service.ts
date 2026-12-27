import { Injectable, signal } from '@angular/core';
import { Destino } from '../modelos/destino';
import { EstadoVuelo, Objetivo } from '../modelos/estado-vuelo';
import { anguloCorto, distancia, rumboHacia } from './geo';
import { GIRO_MAX, VEL_MAX_KMH, VEL_MIN_KMH } from './vuelo.service';

// ---------- Ajustes: así se ve la llegada ----------
const RADIO_ORBITA = 260;      // metros alrededor del destino
const ALTURA_ORBITA = 170;     // metros sobre el suelo
const ALTURA_CRUCERO = 4000;   // solo se alcanza en viajes largos
const FRENADO = 15;            // m/s perdidos por segundo que calcula para llegar despacio

const limitar = (x: number, min: number, max: number) => Math.min(max, Math.max(min, x));

/** Lleva el avión al destino, frena solo y se queda dando vueltas alrededor. */
@Injectable({ providedIn: 'root' })
export class PilotoAutomaticoService {
  readonly activo = signal(false);
  readonly llego = signal(false);
  private tope = 0;            // velocidad máxima del viaje, en km/h

  activar(e: EstadoVuelo, d: Destino): void {
    // Viaje corto: velocidad moderada para ver el paisaje. Viaje largo: Mach 3.
    this.tope = distancia(e, d) > 60000 ? VEL_MAX_KMH : 900;
    this.llego.set(false);
    this.activo.set(true);
  }

  desactivar(): void {
    this.activo.set(false);
    this.llego.set(false);
  }

  /** acelerar: W y S cambian la velocidad máxima del viaje. */
  calcular(e: EstadoVuelo, d: Destino, acelerar: number, dt: number): Objetivo {
    this.tope = limitar(this.tope + acelerar * 500 * dt, VEL_MIN_KMH, VEL_MAX_KMH);
    const dist = distancia(e, d);
    const falta = Math.max(0, dist - RADIO_ORBITA);
    if (dist < RADIO_ORBITA * 1.5 && !this.llego()) this.llego.set(true);

    // Rumbo: de lejos apunta derecho al destino; de cerca se acomoda para girar alrededor en sentido horario
    const margen = Math.max(150, e.vel * 2);
    const rumbo = rumboHacia(e, d) - Math.PI / 2 + Math.atan((dist - RADIO_ORBITA) / margen);
    const giroOrbita = dist < RADIO_ORBITA * 2.5 ? e.vel / Math.max(dist, 100) : 0;
    const giro = limitar(anguloCorto(rumbo - e.rumbo) * 0.9 + giroOrbita, -GIRO_MAX, GIRO_MAX);

    // Velocidad: la máxima desde la que todavía alcanza a frenar
    const min = VEL_MIN_KMH / 3.6;
    const vel = Math.min(Math.max(min, this.tope / 3.6), Math.sqrt(min * min + 2 * FRENADO * Math.max(0, falta - e.vel * 2)));

    // Altura: baja de a poco a medida que se acerca
    const alto = e.piso + limitar(dist * 0.1, ALTURA_ORBITA, ALTURA_CRUCERO);
    const cabeceo = Math.asin(limitar((alto - e.alt) / (e.vel * 4), -0.35, 0.35));
    return { giro, cabeceo, vel };
  }
}
