import { AfterViewInit, Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { DestinoService, Lugar as LugarBuscado } from '../../servicios/destino.service';
import { distancia } from '../../servicios/geo';
import { Mapa3dService } from '../../servicios/mapa3d.service';
import { PilotoAutomaticoService } from '../../servicios/piloto-automatico.service';
import { SonidoMotorService } from '../../servicios/sonido-motor.service';
import { TecladoService } from '../../servicios/teclado.service';
import { VueloService } from '../../servicios/vuelo.service';
import { LUGARES, Lugar } from '../../modelos/lugares';
import { Hud } from '../hud/hud';
import { Menu, Partida } from '../menu/menu';
import { Minimapa } from '../minimapa/minimapa';

/** Une todo: en cada cuadro lee el teclado, mueve el avión y actualiza cámara, HUD, mapa y sonido. */
@Component({
  selector: 'app-simulador',
  imports: [Hud, Menu, Minimapa],
  templateUrl: './simulador.html',
  styleUrl: './simulador.scss',
  host: {
    '(window:keydown)': 'alApretar($event)',
    '(window:keyup)': 'teclado.soltar($event.code)',
    '(window:blur)': 'teclado.soltarTodo()',
  },
})
export class Simulador implements AfterViewInit {
  protected readonly teclado = inject(TecladoService);
  private readonly vuelo = inject(VueloService);
  private readonly mapa3d = inject(Mapa3dService);
  private readonly sonido = inject(SonidoMotorService);

  private readonly destinos = inject(DestinoService);
  protected readonly piloto = inject(PilotoAutomaticoService);

  private readonly vista = viewChild.required<ElementRef<HTMLElement>>('vista');
  private readonly hud = viewChild.required(Hud);
  private readonly minimapa = viewChild.required(Minimapa);

  readonly enMenu = signal(true);
  readonly cargando = signal(false);
  readonly error = signal('');
  readonly pausa = signal(false);
  readonly conSonido = signal(true);
  readonly fps = signal(0);
  readonly mirando = signal(false);         // la cámara mira al destino
  protected readonly destino = this.destinos.destino;

  private lugar: Lugar = LUGARES[0];
  private anterior = 0;
  private ultimoMapa = 0;
  private ultimoPiso = 0;
  private midiendo = false;
  private partida = 0;
  private pisoObjetivo = 0;

  ngAfterViewInit(): void {
    this.mapa3d.crear(this.vista().nativeElement, () => this.cuadro(performance.now()));
  }

  async empezar({ lugar, token }: Partida): Promise<void> {
    this.sonido.arrancar();
    this.error.set('');
    this.cargando.set(true);
    try {
      await this.mapa3d.cargar(token);
      this.lugar = lugar;
      await this.reiniciar();
      (document.activeElement as HTMLElement | null)?.blur();
      this.enMenu.set(false);
    } catch (e) {
      console.error(e);
      this.error.set('No se pudo cargar el mapa 3D. Revisá el token, o dejalo vacío para volar con la foto satelital.');
    }
    this.cargando.set(false);
  }

  private async reiniciar(): Promise<void> {
    this.partida++;
    this.piloto.desactivar();
    this.mirando.set(false);
    this.pisoObjetivo = (await this.mapa3d.alturaDelSuelo(this.lugar.lat, this.lugar.lon)) ?? 0;
    this.vuelo.reiniciar(this.lugar, this.pisoObjetivo);
    this.minimapa().reiniciar();
    this.pausa.set(false);
  }

  async viajar(lugar: LugarBuscado): Promise<void> {
    await this.destinos.elegir(lugar);
    this.minimapa().siguiendo.set(true);
    this.mirando.set(false);
    this.pausa.set(false);
    this.encenderPiloto();
  }

  cancelarViaje(): void {
    this.destinos.quitar();
    this.piloto.desactivar();
    this.mirando.set(false);
  }

  private encenderPiloto(): void {
    const d = this.destino();
    if (d) this.piloto.activar(this.vuelo.estado, d);
  }

  private cuadro(ahora: number): void {
    const dt = Math.min((ahora - this.anterior) / 1000, 0.05);
    this.anterior = ahora;
    const e = this.vuelo.estado;
    const enVuelo = !this.enMenu() && !this.pausa();
    this.sonido.actualizar(e.motor, enVuelo && this.conSonido());
    if (this.enMenu()) return;

    const d = this.destino();
    if (enVuelo && dt > 0) {
      e.piso += (this.pisoObjetivo - e.piso) * (1 - Math.exp(-3 * dt)); // suave, para que la altitud no salte
      const mandos = this.teclado.leer();
      // Tocar las flechas devuelve el control al piloto
      if (this.piloto.activo() && (mandos.palanca || mandos.giro)) { this.piloto.desactivar(); this.mirando.set(false); }
      const yaHabiaLlegado = this.piloto.llego();
      const auto = d && this.piloto.activo() ? this.piloto.calcular(e, d, mandos.acelerar, dt) : undefined;
      if (this.piloto.llego() && !yaHabiaLlegado) this.mirando.set(true);   // al llegar, la cámara mira el lugar
      this.vuelo.mover(dt, mandos, auto);
    }
    const mirandoDestino = this.mirando() && !!d;
    this.mapa3d.ubicarCamara(e, dt, mirandoDestino ? d : null);
    this.hud().dibujar(e, {
      campoVertical: this.mapa3d.campoVertical,
      ruta: d && { distancia: distancia(e, d), ...this.mapa3d.enPantalla(d) },
      automatico: this.piloto.activo(),
      mirandoDestino,
    });
    this.mapa3d.regular(ahora, e.vel);

    if (ahora - this.ultimoMapa > 100) {      // el mapa 2D alcanza con 10 veces por segundo
      this.ultimoMapa = ahora;
      this.minimapa().actualizar(e);
      this.fps.set(this.mapa3d.fps);
    }
    if (ahora - this.ultimoPiso > 700 && !this.midiendo) {
      this.ultimoPiso = ahora;
      void this.medirPiso();
    }
  }

  private async medirPiso(): Promise<void> {
    this.midiendo = true;
    const partida = this.partida;
    const h = await this.mapa3d.alturaDelSuelo(this.vuelo.estado.lat, this.vuelo.estado.lon);
    if (h !== undefined && partida === this.partida) this.pisoObjetivo = h;
    this.midiendo = false;
  }

  protected alApretar(ev: KeyboardEvent): void {
    if (this.enMenu() || ev.target instanceof HTMLInputElement) return;   // escribiendo una dirección
    if (ev.code.startsWith('Arrow')) ev.preventDefault();
    this.teclado.apretar(ev.code);
    if (ev.repeat) return;
    switch (ev.code) {
      case 'KeyP': this.pausa.update((p) => !p); break;
      case 'KeyN': this.conSonido.update((s) => !s); break;
      case 'KeyA':
        if (this.piloto.activo()) { this.piloto.desactivar(); this.mirando.set(false); } else this.encenderPiloto();
        break;
      case 'KeyV': if (this.destino()) this.mirando.update((m) => !m); break;
      case 'KeyR': void this.reiniciar(); break;
      case 'KeyM': this.teclado.soltarTodo(); this.enMenu.set(true); break;
    }
  }
}
