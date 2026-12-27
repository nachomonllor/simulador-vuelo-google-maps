import { Component, OnDestroy, inject, input, output, signal } from '@angular/core';
import { TecladoService } from '../../servicios/teclado.service';

export type Accion = 'piloto' | 'mirar' | 'camara' | 'pausa' | 'sonido' | 'menu';

/** Palanca, motor y botones para volar desde el celular. */
@Component({
  selector: 'app-mandos-tactiles',
  templateUrl: './mandos-tactiles.html',
  styleUrl: './mandos-tactiles.scss',
  host: { '(contextmenu)': '$event.preventDefault()' },   // que mantener apretado no abra el menú del navegador
})
export class MandosTactiles implements OnDestroy {
  private readonly teclado = inject(TecladoService);
  readonly enAuto = input(false);
  readonly hayDestino = input(false);
  readonly automatico = input(false);
  readonly mirando = input(false);
  readonly pausa = input(false);
  readonly conSonido = input(true);
  readonly accion = output<Accion>();

  readonly perilla = signal({ x: 0, y: 0 });    // de -1 a 1

  moverPalanca(ev: PointerEvent): void {
    const base = ev.currentTarget as HTMLElement;
    if (ev.type === 'pointerdown') base.setPointerCapture(ev.pointerId);
    else if (!base.hasPointerCapture(ev.pointerId)) return;
    const r = base.getBoundingClientRect();
    let x = (ev.clientX - r.left - r.width / 2) / (r.width * 0.36);
    let y = (ev.clientY - r.top - r.height / 2) / (r.height * 0.36);
    const largo = Math.hypot(x, y);
    if (largo > 1) { x /= largo; y /= largo; }
    this.perilla.set({ x, y });
    this.teclado.moverPalanca(x, y);
  }

  soltarPalanca(): void {
    this.perilla.set({ x: 0, y: 0 });
    this.teclado.moverPalanca(0, 0);
  }

  motor(ev: PointerEvent, tecla: 'KeyW' | 'KeyS'): void {
    (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
    this.teclado.apretar(tecla);
  }

  soltarMotor(tecla: 'KeyW' | 'KeyS'): void { this.teclado.soltar(tecla); }

  ngOnDestroy(): void { this.teclado.soltarTodo(); }
}
