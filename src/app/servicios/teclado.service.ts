import { Injectable } from '@angular/core';
import { Mandos } from '../modelos/estado-vuelo';

/** Traduce el teclado a mandos de vuelo. Para cambiar una tecla, es acá. */
@Injectable({ providedIn: 'root' })
export class TecladoService {
  private readonly apretadas = new Set<string>();

  apretar(codigo: string): void { this.apretadas.add(codigo); }
  soltar(codigo: string): void { this.apretadas.delete(codigo); }
  soltarTodo(): void { this.apretadas.clear(); }

  leer(): Mandos {
    return {
      // Como una palanca real: ↓ es tirar (sube) y ↑ es empujar (baja)
      palanca: this.eje('ArrowUp', 'ArrowDown'),
      giro: this.eje('ArrowLeft', 'ArrowRight'),
      acelerar: this.eje('KeyS', 'KeyW'),
    };
  }

  private eje(menos: string, mas: string): number {
    return (this.apretadas.has(mas) ? 1 : 0) - (this.apretadas.has(menos) ? 1 : 0);
  }
}
