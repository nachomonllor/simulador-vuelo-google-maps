import { AfterViewInit, Component, ElementRef, OnDestroy, effect, inject, input, output, signal, viewChild } from '@angular/core';
import * as L from 'leaflet';
import { DestinoService, Lugar } from '../../servicios/destino.service';
import { Buscador } from '../buscador/buscador';

const MAX_RASTRO = 600;
const AVION = 'M0-17 3-6 15 6v4L3 6 2 12l5 4v2l-7-2-7 2v-2l5-4L-3 6l-12 4V6L-3-6Z';
const FLECHA = 'M0-15 11 12 0 6-11 12Z';

/** Mapa de calles en 2D que sigue al avión. */
@Component({
  selector: 'app-minimapa',
  imports: [Buscador],
  templateUrl: './minimapa.html',
  styleUrl: './minimapa.scss',
})
export class Minimapa implements AfterViewInit, OnDestroy {
  private readonly contenedor = viewChild.required<ElementRef<HTMLElement>>('mapa');
  private mapa!: L.Map;
  private avion!: L.Marker;
  private rastro!: L.Polyline;
  private observador!: ResizeObserver;
  private ruta!: L.Polyline;
  private marca!: L.CircleMarker;
  private readonly destino = inject(DestinoService).destino;

  readonly enAuto = input(false);
  readonly viajar = output<Lugar>();
  readonly cancelar = output<void>();

  /** false cuando arrastrás el mapa para mirar otra zona. */
  readonly siguiendo = signal(true);

  constructor() {
    // En auto: flecha en vez de avión, y más de cerca
    effect(() => {
      const auto = this.enAuto();
      if (!this.mapa) return;
      this.avion.getElement()?.querySelector('path')?.setAttribute('d', auto ? FLECHA : AVION);
      this.mapa.setZoom(auto ? 17 : 14, { animate: false });
    });
    effect(() => {
      const d = this.destino();
      if (!this.mapa) return;
      if (d) this.marca.setLatLng([d.lat, d.lon]).addTo(this.mapa);
      else { this.marca.remove(); this.ruta.setLatLngs([]); }
    });
  }

  ngAfterViewInit(): void {
    const el = this.contenedor().nativeElement;
    // keyboard: false, para que las flechas manejen el avión y no el mapa
    // zoom "center": la rueda acerca sin perder el avión de vista
    this.mapa = L.map(el, { keyboard: false, scrollWheelZoom: 'center', doubleClickZoom: false, zoomControl: false }).setView([-34.7, -58.32], 14);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      keepBuffer: 3,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · Calles: <a href="https://openfreemap.org">OpenFreeMap</a> &copy; OpenMapTiles',
    }).addTo(this.mapa);

    L.control.zoom({ position: 'bottomright' }).addTo(this.mapa);

    this.ruta = L.polyline([], { color: '#d93025', weight: 3, dashArray: '6 8', interactive: false }).addTo(this.mapa);
    this.marca = L.circleMarker([0, 0], { radius: 9, color: '#fff', weight: 3, fillColor: '#d93025', fillOpacity: 1, interactive: false });
    this.rastro = L.polyline([], { color: '#1a73e8', weight: 4, opacity: 0.7, interactive: false }).addTo(this.mapa);
    this.avion = L.marker([-34.7, -58.32], {
      interactive: false,
      icon: L.divIcon({
        className: 'avion-mapa',
        iconSize: [40, 40],
        html: `<svg viewBox="-20 -20 40 40" width="40" height="40"><path d="${AVION}"
                fill="#1a73e8" stroke="#fff" stroke-width="2" stroke-linejoin="round"/></svg>`,
      }),
    }).addTo(this.mapa);

    this.mapa.on('click', (ev) => this.ofrecerViaje(ev.latlng));
    this.mapa.on('dragstart', () => this.siguiendo.set(false));
    this.observador = new ResizeObserver(() => this.mapa.invalidateSize());
    this.observador.observe(el);
  }

  /** Un clic en el mapa abre un globito para confirmar: así no cambiás el destino sin querer. */
  private ofrecerViaje({ lat, lng }: L.LatLng): void {
    this.siguiendo.set(false);
    const boton = document.createElement('button');
    boton.className = 'volar-aca';
    boton.textContent = this.enAuto() ? 'Ir acá' : 'Volar acá';
    boton.onclick = () => {
      this.mapa.closePopup();
      this.viajar.emit({ nombre: `${lat.toFixed(4)}, ${lng.toFixed(4)}`, lat, lon: lng });
    };
    L.popup({ closeButton: false }).setLatLng([lat, lng]).setContent(boton).openOn(this.mapa);
  }

  actualizar(e: { lat: number; lon: number; rumbo: number }): void {
    const donde: L.LatLngTuple = [e.lat, e.lon];
    this.avion.setLatLng(donde);
    const svg = this.avion.getElement()?.firstElementChild as SVGElement | null;
    if (svg) svg.style.transform = `rotate(${e.rumbo}rad)`;

    const puntos = this.rastro.getLatLngs() as L.LatLng[];
    const ultimo = puntos[puntos.length - 1];
    if (!ultimo || ultimo.distanceTo(donde) > (this.enAuto() ? 12 : 60)) {
      this.rastro.setLatLngs([...puntos.slice(-MAX_RASTRO), L.latLng(donde)]);
    }
    const d = this.destino();
    if (d && !this.enAuto()) this.ruta.setLatLngs([donde, [d.lat, d.lon]]);
    if (this.siguiendo()) this.mapa.setView(donde, this.mapa.getZoom(), { animate: false });
  }

  reiniciar(): void {
    this.rastro.setLatLngs([]);
    this.siguiendo.set(true);
  }

  ngOnDestroy(): void {
    this.observador.disconnect();
    this.mapa.remove();
  }
}
