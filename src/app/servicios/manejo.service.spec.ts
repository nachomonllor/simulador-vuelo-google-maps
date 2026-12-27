import { TestBed } from '@angular/core/testing';
import { MandosAuto } from '../modelos/estado-auto';
import { CallesService, METROS_LAT } from './calles.service';
import { ManejoService } from './manejo.service';

/** Una calle recta de norte a sur en longitud 0, de 4 metros a cada lado del medio. */
class CalleRecta {
  metrosLon = METROS_LAT;
  empujon(_lat: number, lon: number) {
    const x = lon * METROS_LAT, sobra = Math.abs(x) - 6.6;
    return sobra > 0 ? { este: -Math.sign(x) * sobra, norte: 0 } : null;
  }
}

describe('ManejoService', () => {
  let auto: ManejoService;
  const manejar = (segundos: number, m: Partial<MandosAuto> = {}) => {
    for (let i = 0; i < segundos * 60; i++) auto.mover(1 / 60, { acelerador: 0, freno: 0, volante: 0, freno_mano: false, ...m });
  };
  const x = () => auto.estado.lon * METROS_LAT, y = () => auto.estado.lat * METROS_LAT;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [{ provide: CallesService, useClass: CalleRecta }] });
    auto = TestBed.inject(ManejoService);
    auto.colocar(0, 0, 0);
  });

  it('acelera derecho hacia el norte y tiene velocidad final', () => {
    manejar(5, { acelerador: 1 });
    expect(auto.estado.vel * 3.6).toBeGreaterThan(80);
    expect(y()).toBeGreaterThan(50);
    expect(Math.abs(x())).toBeLessThan(0.01);
    manejar(60, { acelerador: 1 });
    expect(auto.estado.vel * 3.6).toBeGreaterThan(170);
    expect(auto.estado.vel * 3.6).toBeLessThan(230);
  });

  it('volante a la derecha dobla hacia el este', () => {
    manejar(1.5, { acelerador: 1 });
    manejar(0.4, { volante: 1 });
    expect(auto.estado.rumbo).toBeGreaterThan(0.1);
    expect(auto.estado.rumbo).toBeLessThan(Math.PI);
    expect(x()).toBeGreaterThan(0);
  });

  it('no atraviesa la línea de casas, ni siquiera de frente y rápido', () => {
    auto.colocar(0, 0, Math.PI / 2);
    manejar(4, { acelerador: 1 });
    expect(x()).toBeLessThan(6.7);
    expect(Math.abs(auto.estado.vel)).toBeLessThan(4);
  });

  it('frena y después va marcha atrás', () => {
    manejar(3, { acelerador: 1 });
    manejar(5, { freno: 1 });
    expect(auto.estado.vel).toBeLessThan(0);
    expect(auto.estado.vel).toBeGreaterThanOrEqual(-9);
  });

  it('el freno de mano hace derrapar', () => {
    manejar(2.5, { acelerador: 1 });
    manejar(0.5, { volante: 1, freno_mano: true });
    expect(auto.estado.derrape).toBeGreaterThan(0.3);
  });
});
