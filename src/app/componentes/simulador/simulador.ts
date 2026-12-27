import { AfterViewInit, Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { CallesService } from '../../servicios/calles.service';
import { DestinoService, Lugar as LugarBuscado } from '../../servicios/destino.service';
import { ES_TACTIL } from '../../servicios/dispositivo';
import { distancia } from '../../servicios/geo';
import { ManejoService } from '../../servicios/manejo.service';
import { Mapa3dService } from '../../servicios/mapa3d.service';
import { PilotoAutomaticoService } from '../../servicios/piloto-automatico.service';
import { SonidoAutoService } from '../../servicios/sonido-auto.service';
import { SonidoMotorService } from '../../servicios/sonido-motor.service';
import { TecladoService } from '../../servicios/teclado.service';
import { VueloService } from '../../servicios/vuelo.service';
import { Vehiculo } from '../../modelos/estado-auto';
import { LUGARES, Lugar } from '../../modelos/lugares';
import { Hud } from '../hud/hud';
import { Accion, MandosTactiles } from '../mandos-tactiles/mandos-tactiles';
import { Menu, Partida } from '../menu/menu';
import { Minimapa } from '../minimapa/minimapa';
import { TableroAuto } from '../tablero-auto/tablero-auto';

/** Une todo: en cada cuadro lee el teclado, mueve el avión o el auto y actualiza cámara, HUD, mapa y sonido. */
@Component({
  selector: 'app-simulador',
  imports: [Hud, MandosTactiles, Menu, Minimapa, TableroAuto],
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

  private readonly manejo = inject(ManejoService);
  protected readonly calles = inject(CallesService);
  private readonly sonidoAuto = inject(SonidoAutoService);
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

  readonly vehiculo = signal<Vehiculo>('avion');
  readonly tablero = signal({ kmh: 0, marcha: 1, rpm: 0, calle: '' });

  protected readonly esTactil = ES_TACTIL;

  private lugar: Lugar = LUGARES[0];
  private anterior = 0;
  private ultimoMapa = 0;
  private ultimoPiso = 0;
  private ultimaMedicion = 0;
  private midiendo = false;
  private partida = 0;
  private pisoObjetivo = 0;

  ngAfterViewInit(): void {
    this.mapa3d.crear(this.vista().nativeElement, () => this.cuadro(performance.now()));
  }

  async empezar({ lugar, token, vehiculo }: Partida): Promise<void> {
    (vehiculo === 'auto' ? this.sonidoAuto : this.sonido).arrancar();
    this.error.set('');
    this.cargando.set(true);
    try {
      await this.mapa3d.cargar(token);
      this.lugar = lugar;
      this.vehiculo.set(vehiculo);
      await this.mapa3d.mostrarAuto(vehiculo === 'auto');
      if (vehiculo === 'auto') await this.colocarAuto(this.destino() ?? lugar.calle);
      else await this.reiniciar();
      (document.activeElement as HTMLElement | null)?.blur();
      this.enMenu.set(false);
    } catch (e) {
      console.error(e);
      this.error.set('No se pudo cargar el mapa 3D. Revisá el token, o dejalo vacío para usar la foto satelital.');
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

  /** Pone el auto en la calle más cercana a ese punto. */
  private async colocarAuto({ lat, lon }: { lat: number; lon: number }, rumbo?: number): Promise<void> {
    const partida = ++this.partida;
    this.midiendo = true;                    // mientras tanto el auto espera
    await this.calles.asegurar(lat, lon);
    const c = this.calles.masCercana(lat, lon);
    const donde = c ?? { lat, lon, rumbo: 0 };
    const alReves = rumbo !== undefined && Math.cos(donde.rumbo - rumbo) < 0;
    this.manejo.colocar(donde.lat, donde.lon, donde.rumbo + (alReves ? Math.PI : 0));
    const e = this.manejo.estado;
    try {
      // La cámara va primero: así el mapa de esa zona se empieza a cargar mientras se mide
      e.piso = (await this.mapa3d.alturaDelSuelo(e.lat, e.lon)) ?? 0;
      this.mapa3d.ubicarAuto(e, 0, true);
      const piso = await this.mapa3d.alturaInicial(e.lat, e.lon, e.rumbo, this.calles.metrosLon);
      if (partida !== this.partida) return;
      e.piso = piso;
    } catch (err) {
      console.warn(err);
    }
    this.pisoObjetivo = e.piso;
    this.mapa3d.ubicarAuto(e, 0, true);
    this.minimapa().reiniciar();
    this.pausa.set(false);
    this.midiendo = false;
  }

  async viajar(lugar: LugarBuscado): Promise<void> {
    await this.destinos.elegir(lugar);
    if (this.vehiculo() === 'auto') {
      if (!this.enMenu()) await this.colocarAuto(lugar);
      return;
    }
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
    const enVuelo = !this.enMenu() && !this.pausa();
    if (this.vehiculo() === 'auto') { this.sonido.actualizar(0, false); this.cuadroAuto(ahora, dt, enVuelo); return; }
    this.sonidoAuto.actualizar(this.manejo.estado, false, false);
    const e = this.vuelo.estado;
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

  private cuadroAuto(ahora: number, dt: number, enMarcha: boolean): void {
    const e = this.manejo.estado;
    this.sonidoAuto.actualizar(e, this.teclado.bocina(), enMarcha && this.conSonido());
    if (this.enMenu()) return;
    if (enMarcha && dt > 0 && !this.midiendo) {
      this.manejo.mover(dt, this.teclado.leerAuto());
      e.piso += (this.pisoObjetivo - e.piso) * (1 - Math.exp(-7 * dt));
      const partida = this.partida;
      // Medir obliga a dibujar de nuevo el mapa desde arriba: con 4 veces por segundo alcanza
      if (ahora - this.ultimaMedicion > 250) {
        this.ultimaMedicion = ahora;
        void this.mapa3d.medirCalle(e, this.calles.metrosLon).then((h) => {
          // El mapa tiene pocitos y bultos: se suaviza para que el auto no vaya saltando
          if (h !== undefined && partida === this.partida) this.pisoObjetivo += (h - this.pisoObjetivo) * 0.7;
        });
      }
    }
    this.mapa3d.ubicarAuto(e, dt);
    this.mapa3d.regular(ahora, e.vel, true);
    if (ahora - this.ultimoMapa > 100) {
      this.ultimoMapa = ahora;
      this.minimapa().actualizar(e);
      this.fps.set(this.mapa3d.fps);
      this.tablero.set({ kmh: Math.round(Math.abs(e.vel) * 3.6), marcha: e.marcha, rpm: e.rpm, calle: this.calles.nombre(e.lat, e.lon) });
    }
    if (ahora - this.ultimoPiso > 1500) {
      this.ultimoPiso = ahora;
      void this.calles.asegurar(e.lat, e.lon);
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
    if (ev.code.startsWith('Arrow') || ev.code === 'Space') ev.preventDefault();
    this.teclado.apretar(ev.code);
    if (ev.repeat) return;
    switch (ev.code) {
      case 'KeyP': this.hacer('pausa'); break;
      case 'KeyN': this.hacer('sonido'); break;
      case 'KeyA': if (this.vehiculo() === 'avion') this.hacer('piloto'); break;
      case 'KeyV': if (this.vehiculo() === 'avion') this.hacer('mirar'); break;
      case 'KeyC': this.hacer('camara'); break;
      case 'KeyM': this.hacer('menu'); break;
      case 'KeyR':
        if (this.vehiculo() === 'auto') void this.colocarAuto(this.manejo.estado, this.manejo.estado.rumbo);
        else void this.reiniciar();
        break;
    }
  }

  /** Acciones compartidas por el teclado y los botones táctiles. */
  protected hacer(accion: Accion): void {
    switch (accion) {
      case 'pausa': this.pausa.update((p) => !p); break;
      case 'sonido': this.conSonido.update((s) => !s); break;
      case 'camara': this.mapa3d.vista++; break;
      case 'mirar': if (this.destino()) this.mirando.update((m) => !m); break;
      case 'menu': this.teclado.soltarTodo(); this.enMenu.set(true); break;
      case 'piloto':
        if (this.piloto.activo()) { this.piloto.desactivar(); this.mirando.set(false); } else this.encenderPiloto();
        break;
    }
  }
}
