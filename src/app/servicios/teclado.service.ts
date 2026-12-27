import { Injectable } from '@angular/core';
import { MandosAuto } from '../modelos/estado-auto';
import { Mandos } from '../modelos/estado-vuelo';

/** Traduce el teclado y la palanca táctil a mandos de vuelo. Para cambiar una tecla, es acá. */
@Injectable({ providedIn: 'root' })
export class TecladoService {
  private readonly apretadas = new Set<string>();

  private palancaX = 0;
  private palancaY = 0;

  apretar(codigo: string): void { this.apretadas.add(codigo); }
  soltar(codigo: string): void { this.apretadas.delete(codigo); }
  soltarTodo(): void { this.apretadas.clear(); this.moverPalanca(0, 0); }

  /** Palanca táctil, de -1 a 1. El centro no cuenta, para no girar sin querer. */
  moverPalanca(x: number, y: number): void {
    this.palancaX = Math.abs(x) < 0.12 ? 0 : x;
    this.palancaY = Math.abs(y) < 0.12 ? 0 : y;
  }

  leer(): Mandos {
    return {
      // Como una palanca real: ↓ es tirar (sube) y ↑ es empujar (baja)
      palanca: this.eje('ArrowUp', 'ArrowDown') || this.palancaY,
      giro: this.eje('ArrowLeft', 'ArrowRight') || this.palancaX,
      acelerar: this.eje('KeyS', 'KeyW'),
    };
  }

  /** Las mismas flechas, pero para manejar: arriba acelera y abajo frena. */
  leerAuto(): MandosAuto {
    const alguna = (...t: string[]) => (t.some((k) => this.apretadas.has(k)) ? 1 : 0);
    return {
      acelerador: alguna('ArrowUp', 'KeyW') || Math.max(0, -this.palancaY),
      freno: alguna('ArrowDown', 'KeyS') || Math.max(0, this.palancaY),
      volante: alguna('ArrowRight', 'KeyD') - alguna('ArrowLeft', 'KeyA') || this.palancaX,
      freno_mano: this.apretadas.has('Space'),
    };
  }

  bocina(): boolean { return this.apretadas.has('KeyB'); }

  private eje(menos: string, mas: string): number {
    return (this.apretadas.has(mas) ? 1 : 0) - (this.apretadas.has(menos) ? 1 : 0);
  }
}
