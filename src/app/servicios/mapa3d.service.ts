import { Injectable } from '@angular/core';
import {
  Cartesian3, Cartographic, Cesium3DTileset, Color, CesiumTerrainProvider, Credit, Ion, Matrix4, PerspectiveFrustum,
  RequestScheduler, SceneTransforms, Transforms, UrlTemplateImageryProvider, Viewer, createWorldTerrainAsync, sampleTerrain,
} from 'cesium';
import { Destino } from '../modelos/destino';
import { EstadoVuelo } from '../modelos/estado-vuelo';

const GOOGLE_3D = 2275207;     // número del mapa 3D de Google dentro de Cesium ion

// Detalle automático: error permitido en píxeles. Más bajo = más nítido y más pesado.
const DETALLE_LENTO = 8;       // volando despacio, para ver bien las casas
const DETALLE_RAPIDO = 26;     // a Mach 3 no llega a bajar más que esto
const DETALLE_MIN = 44;

/** Todo lo que toca a Cesium: el mapa 3D, la cámara, la altura del suelo y el rendimiento. */
@Injectable({ providedIn: 'root' })
export class Mapa3dService {
  private visor?: Viewer;
  private tileset?: Cesium3DTileset;
  private terreno?: CesiumTerrainProvider;
  private tokenCargado?: string;
  private cuadros = 0;
  private reloj = 0;
  private ultimoMirado?: Destino;
  private peso = 0;            // 0 = mira hacia adelante, 1 = mira al destino
  fps = 0;

  get token(): string { return this.tokenCargado ?? ''; }

  /** Campo visual vertical en radianes: el HUD lo usa para que su horizonte coincida con el real. */
  get campoVertical(): number {
    return (this.visor?.camera.frustum as PerspectiveFrustum | undefined)?.fovy ?? 0.7;
  }

  crear(contenedor: HTMLElement, enCadaCuadro: () => void): void {
    if (this.visor) return;
    // Más descargas en paralelo: a 1000 km/h el mapa tiene que llegar rápido
    RequestScheduler.maximumRequests = 80;
    RequestScheduler.requestsByServer['tile.googleapis.com:443'] = 24;

    const v = (this.visor = new Viewer(contenedor, {
      baseLayer: false, baseLayerPicker: false, geocoder: false, homeButton: false, sceneModePicker: false,
      navigationHelpButton: false, animation: false, timeline: false, fullscreenButton: false,
      infoBox: false, selectionIndicator: false,
      msaaSamples: 1,
      contextOptions: { webgl: { powerPreference: 'high-performance' } },
    }));
    const { scene } = v;
    scene.screenSpaceCameraController.enableInputs = false; // la cámara la maneja el avión
    scene.camera.frustum.near = 1;
    scene.postProcessStages.fxaa.enabled = true;            // suaviza bordes, más liviano que MSAA
    if (scene.sun) scene.sun.show = false;
    if (scene.moon) scene.moon.show = false;
    if (scene.skyBox) scene.skyBox.show = false;
    scene.backgroundColor = Color.fromCssColorString('#7fb2e0');
    scene.globe.baseColor = Color.fromCssColorString('#3d5a45');

    v.imageryLayers.addImageryProvider(new UrlTemplateImageryProvider({
      url: 'https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      maximumLevel: 18,
      credit: new Credit('Imágenes: Esri, Maxar, Earthstar Geographics', true),
    }));
    scene.preUpdate.addEventListener(enCadaCuadro);
  }

  /** Con token carga los edificios 3D de Google; sin token queda la foto satelital plana. */
  async cargar(token: string): Promise<void> {
    if (!this.visor || token === this.tokenCargado) return; // no gasta cupo al cambiar de lugar
    const { scene } = this.visor;
    if (this.tileset) scene.primitives.remove(this.tileset);
    this.tileset = this.terreno = this.tokenCargado = undefined;
    scene.globe.show = true;

    if (token) {
      Ion.defaultAccessToken = token;
      const tileset = await Cesium3DTileset.fromIonAssetId(GOOGLE_3D, {
        maximumScreenSpaceError: 20,
        cacheBytes: 1024 * 1024 * 1024,
        maximumCacheOverflowBytes: 512 * 1024 * 1024,
        dynamicScreenSpaceError: true,    // menos detalle en el horizonte
        foveatedTimeDelay: 0,             // no espera a que la cámara se quede quieta
        showCreditsOnScreen: true,        // Google exige mostrar sus créditos
      });
      this.tileset = scene.primitives.add(tileset);
      scene.globe.show = false;           // Google ya trae su propio suelo
      // El relieve se usa solo para saber la altura del suelo: no se dibuja, así que casi no cuesta
      this.terreno = await createWorldTerrainAsync().catch(() => undefined);
      if (!this.terreno) console.warn('Sin relieve: la altura se mide desde el nivel del mar.');
    }
    this.tokenCargado = token;
  }

  /** Altura absoluta del suelo (sin edificios) en ese punto, o undefined si no se pudo saber. */
  async alturaDelSuelo(lat: number, lon: number): Promise<number | undefined> {
    if (!this.terreno) return 0;
    try {
      const [p] = await sampleTerrain(this.terreno, 11, [Cartographic.fromDegrees(lon, lat)]);
      return p.height;
    } catch {
      return undefined;
    }
  }

  /** Si se pasa un destino, la cámara gira suavemente hasta mirarlo. */
  ubicarCamara(e: EstadoVuelo, dt: number, mirar: Destino | null): void {
    if (!this.visor) return;
    const pos = Cartesian3.fromDegrees(e.lon, e.lat, e.alt);
    const local = Transforms.eastNorthUpToFixedFrame(pos);
    const alMundo = (x: number, y: number, z: number) =>
      Matrix4.multiplyByPointAsVector(local, new Cartesian3(x, y, z), new Cartesian3());

    // Ejes locales: x = este, y = norte, z = arriba
    const [sr, cr, sc, cc] = [Math.sin(e.rumbo), Math.cos(e.rumbo), Math.sin(e.cabeceo), Math.cos(e.cabeceo)];
    const [sa, ca] = [Math.sin(e.alabeo), Math.cos(e.alabeo)];
    let direction = alMundo(sr * cc, cr * cc, sc);
    // "Arriba" sin inclinar = (-sr·sc, -cr·sc, cc); se rota hacia la derecha (cr, -sr, 0) según el alabeo
    let up = alMundo(-sr * sc * ca + cr * sa, -cr * sc * ca - sr * sa, cc * ca);

    this.peso += ((mirar ? 1 : 0) - this.peso) * (1 - Math.exp(-2.5 * dt));
    if (mirar) this.ultimoMirado = mirar;
    if (this.peso > 0.002 && this.ultimoMirado) {
      const w = this.peso, { lat, lon, piso } = this.ultimoMirado;
      const hacia = Cartesian3.subtract(Cartesian3.fromDegrees(lon, lat, piso + 5), pos, new Cartesian3());
      Cartesian3.normalize(hacia, hacia);
      const mezcla = (a: Cartesian3, b: Cartesian3) =>
        Cartesian3.normalize(Cartesian3.lerp(a, b, w, new Cartesian3()), new Cartesian3());
      direction = mezcla(direction, hacia);
      // "Arriba" tiene que quedar perpendicular a la nueva dirección
      const derecha = Cartesian3.cross(direction, mezcla(up, alMundo(0, 0, 1)), new Cartesian3());
      Cartesian3.normalize(derecha, derecha);
      up = Cartesian3.cross(derecha, direction, new Cartesian3());
    }
    this.visor.camera.setView({ destination: pos, orientation: { direction, up } });
  }

  /** Dónde cae el destino en la pantalla, en píxeles; undefined si queda atrás. */
  enPantalla(d: Destino): { x: number; y: number } | undefined {
    if (!this.visor) return undefined;
    return SceneTransforms.worldToWindowCoordinates(this.visor.scene, Cartesian3.fromDegrees(d.lon, d.lat, d.piso + 5));
  }

  /** Mide los FPS una vez por segundo y ajusta el detalle para que el vuelo sea fluido. */
  regular(ahora: number, vel: number): void {
    this.cuadros++;
    const pasaron = ahora - this.reloj;
    if (pasaron < 1000) return;
    this.fps = Math.round((this.cuadros * 1000) / pasaron);
    this.cuadros = 0;
    this.reloj = ahora;
    if (!this.tileset || pasaron > 3000) return;  // la pestaña estuvo oculta: esa medición no sirve
    const t = this.tileset;
    if (this.fps < 35) t.maximumScreenSpaceError = Math.min(DETALLE_MIN, t.maximumScreenSpaceError + 4);
    else {
      const rapidez = Math.min(1, Math.max(0, (vel - 60) / 600));
      const nitido = DETALLE_LENTO + (DETALLE_RAPIDO - DETALLE_LENTO) * rapidez;
      if (t.maximumScreenSpaceError < nitido) t.maximumScreenSpaceError = nitido;
      else if (this.fps > 50) t.maximumScreenSpaceError = Math.max(nitido, t.maximumScreenSpaceError - 2);
    }
  }
}
