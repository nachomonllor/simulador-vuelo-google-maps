import { Component, ElementRef, viewChild } from '@angular/core';
import { EstadoVuelo } from '../../modelos/estado-vuelo';
import { VEL_SONIDO } from '../../servicios/vuelo.service';

const VERDE = '#4dff7c';
const GRADO = Math.PI / 180;

/** Datos del viaje para el HUD. x, y = dónde se ve el destino en la pantalla (si se ve). */
export interface Ruta { distancia: number; x?: number; y?: number; }

export interface DatosHud {
  campoVertical: number;
  ruta: Ruta | null;
  automatico: boolean;
  mirandoDestino: boolean;   // la cámara no apunta con la nariz: no se dibuja el horizonte
}

/** HUD verde inspirado en el del A-10 de Lock On. Se dibuja en un canvas, en cada cuadro. */
@Component({
  selector: 'app-hud',
  templateUrl: './hud.html',
  styleUrl: './hud.scss',
})
export class Hud {
  private readonly lienzo = viewChild.required<ElementRef<HTMLCanvasElement>>('lienzo');
  private c!: CanvasRenderingContext2D;
  private u = 1;          // unidad de escala: el vidrio mide 580 x 460 unidades

  dibujar(e: EstadoVuelo, datos: DatosHud): void {
    const el = this.lienzo().nativeElement;
    const { clientWidth: ancho, clientHeight: alto } = el;
    if (!ancho || !alto) return;
    const dpr = Math.min(devicePixelRatio, 2);
    const [w, h] = [Math.round(ancho * dpr), Math.round(alto * dpr)];
    if (el.width !== w || el.height !== h) { el.width = w; el.height = h; }
    const c = (this.c = el.getContext('2d')!);

    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, ancho, alto);
    c.translate(ancho / 2, alto / 2);           // (0,0) = hacia dónde apunta la nariz
    this.u = Math.min(alto / 640, ancho / 680);
    c.lineWidth = Math.max(1.4, 1.8 * this.u);
    c.lineJoin = c.lineCap = 'round';

    this.marco();
    c.strokeStyle = c.fillStyle = VERDE;
    c.shadowColor = 'rgba(0, 25, 8, .9)';       // sombra oscura: se lee también contra el cielo claro
    c.shadowBlur = 3 * dpr;

    if (!datos.mirandoDestino) {
      this.escalera(e, alto / 2 / Math.tan(datos.campoVertical / 2));
      this.embudo(e);
      this.vectorDeVuelo();
    }
    if (datos.ruta?.x !== undefined && datos.ruta.y !== undefined) {
      this.rombo(datos.ruta.x - ancho / 2, datos.ruta.y - alto / 2);
    }
    this.cintaRumbo(e.rumbo / GRADO);
    this.numeros(e, datos);
  }

  /** Marco fino del vidrio: recto arriba y afinándose hacia abajo, como en el A-10. */
  private marco(): void {
    const { c, u } = this;
    c.save();
    c.beginPath();
    [[-290, -230], [290, -230], [290, -120], [245, 230], [-245, 230], [-290, -120]].forEach(([x, y]) => c.lineTo(x * u, y * u));
    c.closePath();
    c.strokeStyle = 'rgba(38, 44, 50, .85)';
    c.lineWidth = 8 * u;
    c.stroke();
    c.strokeStyle = 'rgba(140, 152, 162, .5)';
    c.lineWidth = 1.2 * u;
    c.stroke();
    c.restore();
  }

  /** Escalera de cabeceo cada 5°. La línea llena es el horizonte y coincide con el real. */
  private escalera(e: EstadoVuelo, foco: number): void {
    const { c, u } = this;
    c.save();
    c.beginPath();
    c.rect(-150 * u, -138 * u, 300 * u, 240 * u);
    c.clip();
    c.rotate(-e.alabeo);
    for (let g = -90; g <= 90; g += 5) {
      const angulo = g * GRADO - e.cabeceo;
      if (Math.abs(angulo) > 30 * GRADO) continue;
      const y = -foco * Math.tan(angulo);
      const alturaEnPantalla = y * Math.cos(e.alabeo);
      if (alturaEnPantalla < -122 * u || alturaEnPantalla > 92 * u) continue;   // no dibujar números cortados
      const largo = (g === 0 ? 130 : 66) * u;
      for (const lado of [-1, 1]) {
        c.setLineDash(g === 0 ? [] : [8 * u, 6 * u]);
        c.beginPath();
        c.moveTo(lado * 20 * u, y);
        c.lineTo(lado * largo, y);
        c.stroke();
        if (g === 0) continue;
        c.setLineDash([]);
        c.beginPath();
        c.moveTo(lado * largo, y);
        c.lineTo(lado * largo, y + Math.sign(g) * 10 * u);   // la patita apunta al horizonte
        c.stroke();
        this.texto(`${g}`, lado * (largo + 18 * u), y, 13, 'center');
      }
    }
    c.restore();
  }

  /** Embudo de tiro: solo decorativo. Se curva hacia afuera del giro, como las balas. */
  private embudo(e: EstadoVuelo): void {
    const { c, u } = this;
    const y = -196 * u;
    const corre = -Math.sin(e.alabeo) * Math.min(4, Math.abs(e.g)) * 9 * u;
    c.beginPath();
    c.moveTo(-7 * u, y); c.lineTo(7 * u, y);
    c.moveTo(0, y - 7 * u); c.lineTo(0, y + 7 * u);
    for (const lado of [-1, 1]) {
      c.moveTo(lado * 72 * u, y);
      c.bezierCurveTo(lado * 20 * u, y + 2 * u, lado * 8 * u, y + 10 * u, lado * 4 * u + corre, y + 46 * u);
    }
    c.stroke();
  }

  /** El circulito marca hacia dónde va el avión. */
  private vectorDeVuelo(): void {
    this.c.beginPath();
    this.c.arc(0, 0, 14 * this.u, 0, 2 * Math.PI);
    this.c.stroke();
  }

  private rombo(x: number, y: number): void {
    const { c, u } = this;
    const r = 13 * u;
    c.beginPath();
    c.moveTo(x, y - r); c.lineTo(x + r, y); c.lineTo(x, y + r); c.lineTo(x - r, y);
    c.closePath();
    c.stroke();
  }

  private cintaRumbo(rumbo: number): void {
    const { c, u } = this;
    const y = 142 * u, px = 6.4 * u;
    c.beginPath();
    for (let g = Math.ceil((rumbo - 11) / 5) * 5; g <= rumbo + 11; g += 5) {
      const x = (g - rumbo) * px;
      const grande = g % 10 === 0;
      c.moveTo(x, y);
      c.lineTo(x, y - (grande ? 14 : 8) * u);
      if (grande) this.texto(`${((g + 360) % 360) / 10}`.padStart(2, '0'), x, y - 26 * u, 15, 'center');
    }
    c.stroke();
    c.save();
    c.setLineDash([7 * u, 5 * u]);
    c.beginPath();
    c.moveTo(-74 * u, y); c.lineTo(74 * u, y);
    c.stroke();
    c.restore();
    c.beginPath();
    c.moveTo(0, y + 4 * u); c.lineTo(7 * u, y + 16 * u); c.lineTo(-7 * u, y + 16 * u);
    c.closePath();
    c.stroke();
  }

  private numeros(e: EstadoVuelo, { ruta, automatico }: DatosHud): void {
    const { u } = this;
    // Izquierda: velocidad en km/h, Mach y piloto automático
    this.texto(`${Math.round(e.vel * 3.6)}`, -262 * u, -38 * u, 24, 'left');
    this.texto('KM/H', -262 * u, -16 * u, 13, 'left');
    this.texto(`M ${(e.vel / VEL_SONIDO).toFixed(2)}`, -240 * u, 122 * u, 18, 'left');
    if (automatico) this.texto('AUTO', -240 * u, 146 * u, 18, 'left');

    // Derecha: altura en metros sobre el suelo y ángulo de subida
    this.texto(`${Math.max(0, Math.round(e.alt - e.piso))}`, 262 * u, -38 * u, 24, 'right');
    this.texto('M', 262 * u, -16 * u, 13, 'right');
    this.texto(`${Math.round(e.cabeceo / GRADO)}°`, 262 * u, 8 * u, 18, 'right');

    // Abajo a la derecha: distancia, tiempo que falta y hora
    const lineas = [new Date().toLocaleTimeString('es-AR', { hour12: false })];
    if (ruta) {
      const { distancia: d } = ruta;
      lineas.unshift(d < 1000 ? `${Math.round(d)} M` : `${(d / 1000).toFixed(d < 1e5 ? 1 : 0)} KM`, this.reloj(d / e.vel));
    }
    lineas.forEach((t, i) => this.texto(t, 100 * u, (146 + i * 23) * u, 18, 'left'));
  }

  private reloj(segundos: number): string {
    const s = Math.round(segundos);
    const dos = (n: number) => `${n}`.padStart(2, '0');
    const h = Math.floor(s / 3600);
    return `${h ? h + ':' : ''}${dos(Math.floor(s / 60) % 60)}:${dos(s % 60)}`;
  }

  private texto(t: string, x: number, y: number, px: number, align: CanvasTextAlign): void {
    const { c, u } = this;
    c.save();
    c.font = `600 ${Math.max(11, px * u)}px Consolas, "DejaVu Sans Mono", monospace`;
    c.textAlign = align;
    c.textBaseline = 'middle';
    c.shadowBlur = 0;
    c.strokeStyle = 'rgba(0, 25, 8, .8)';     // borde oscuro para leerlo sobre edificios claros
    c.lineWidth = Math.max(3, 4 * u);
    c.strokeText(t, x, y);
    c.fillText(t, x, y);
    c.restore();
  }
}
