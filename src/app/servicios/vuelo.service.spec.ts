import { Destino } from '../modelos/destino';
import { distancia } from './geo';
import { PilotoAutomaticoService } from './piloto-automatico.service';
import { VueloService } from './vuelo.service';

const QUIETO = { palanca: 0, giro: 0, acelerar: 0 };

describe('VueloService', () => {
  let vuelo: VueloService;
  const volar = (segundos: number, mandos = {}) => {
    for (let i = 0; i < segundos * 60; i++) vuelo.mover(1 / 60, { ...QUIETO, ...mandos });
  };

  beforeEach(() => {
    vuelo = new VueloService();
    vuelo.reiniciar({ nombre: '', lat: -34.7, lon: -58.3, alt: 500, rumbo: 0 }, 20);
  });

  it('va de 150 km/h a Mach 3 y no se pasa', () => {
    volar(90, { acelerar: 1 });
    expect(vuelo.estado.vel / 340).toBeCloseTo(3, 2);
    volar(90, { acelerar: -1 });
    expect(vuelo.estado.vel * 3.6).toBeCloseTo(150, 0);
  });

  // Destinos a distintas distancias y direcciones: cerca, al costado, atrás y lejos
  it.each([[0.004, 0], [0.03, 0.02], [-0.05, 0], [0.3, -0.4], [3, 3]])(
    'el piloto automático llega a (%f°, %f°) y se queda dando vueltas despacio', (dLat, dLon) => {
      const piloto = new PilotoAutomaticoService();
      const e = vuelo.estado;
      const d: Destino = { nombre: '', lat: e.lat + dLat, lon: e.lon + dLon, piso: 20 };
      piloto.activar(e, d);
      const paso = () => vuelo.mover(1 / 60, QUIETO, piloto.calcular(e, d, 0, 1 / 60));
      let segundos = 0;
      while (!(piloto.llego() && e.vel * 3.6 < 155) && segundos < 1500) { for (let i = 0; i < 60; i++) paso(); segundos++; }
      expect(segundos).toBeLessThan(1500);
      for (let i = 0; i < 60 * 60; i++) paso();
      for (let i = 0; i < 60 * 60; i++) {
        paso();
        expect(Math.abs(distancia(e, d) - 260)).toBeLessThan(30);
        expect(Math.abs(e.alt - 190)).toBeLessThan(10);
      }
    });

  it('tirar de la palanca sube y empujar baja', () => {
    volar(2, { palanca: 1 });
    expect(vuelo.estado.alt).toBeGreaterThan(520);
    vuelo.reiniciar({ nombre: '', lat: 0, lon: 0, alt: 500, rumbo: 0 }, 20);
    volar(2, { palanca: -1 });
    expect(vuelo.estado.alt).toBeLessThan(520);
  });

  it('contra el suelo no choca: se mantiene a 15 m y sigue avanzando', () => {
    volar(20, { palanca: -1 });
    const lat = vuelo.estado.lat;
    volar(2);
    expect(vuelo.estado.alt).toBeGreaterThanOrEqual(35);
    expect(vuelo.estado.lat).toBeGreaterThan(lat);
  });

  it('girar a la derecha desde el norte lleva hacia el este', () => {
    volar(3, { giro: 1 });
    expect(vuelo.estado.rumbo).toBeGreaterThan(0.1);
    expect(vuelo.estado.rumbo).toBeLessThan(Math.PI);
  });
});
