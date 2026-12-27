import { Injectable, inject, signal } from '@angular/core';
import { Destino } from '../modelos/destino';
import { Mapa3dService } from './mapa3d.service';

export interface Lugar { nombre: string; lat: number; lon: number; }

interface Respuesta {
  features: { bbox?: number[]; geometry?: { coordinates: number[] }; properties: { label?: string; display_name?: string } }[];
}

/** Busca direcciones y guarda a dónde estamos yendo. */
@Injectable({ providedIn: 'root' })
export class DestinoService {
  private readonly mapa3d = inject(Mapa3dService);
  readonly destino = signal<Destino | null>(null);

  async elegir({ nombre, lat, lon }: Lugar): Promise<void> {
    const piso = (await this.mapa3d.alturaDelSuelo(lat, lon)) ?? 0;
    this.destino.set({ nombre, lat, lon, piso });
  }

  quitar(): void { this.destino.set(null); }

  /** Acepta una dirección o un par "latitud, longitud" copiado de Google Maps. */
  async buscar(texto: string): Promise<Lugar[]> {
    const par = texto.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
    if (par && Math.abs(+par[1]) <= 85 && Math.abs(+par[2]) <= 180) {
      return [{ nombre: `${(+par[1]).toFixed(4)}, ${(+par[2]).toFixed(4)}`, lat: +par[1], lon: +par[2] }];
    }

    // Con token busca Google (a través de Cesium ion). Sin token, el buscador gratuito de OpenStreetMap.
    const token = this.mapa3d.token;
    const url = token
      ? 'https://api.cesium.com/v1/geocode/search?' + new URLSearchParams({ access_token: token, geocoder: 'google', text: texto })
      : 'https://nominatim.openstreetmap.org/search?' + new URLSearchParams({ format: 'geojson', limit: '5', 'accept-language': 'es', q: texto });
    const r = await fetch(url);
    if (!r.ok) throw new Error(`El buscador respondió ${r.status}`);

    const { features } = (await r.json()) as Respuesta;
    return features.flatMap(({ bbox, geometry, properties }) => {
      const centro = geometry?.coordinates ?? (bbox && [(bbox[0] + bbox[2]) / 2, (bbox[1] + bbox[3]) / 2]);
      return centro ? [{ nombre: properties.label ?? properties.display_name ?? texto, lon: centro[0], lat: centro[1] }] : [];
    }).slice(0, 5);
  }
}
