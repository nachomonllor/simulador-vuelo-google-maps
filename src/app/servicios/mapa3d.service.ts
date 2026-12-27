import { Injectable } from '@angular/core';
import {
  Billboard, BillboardCollection, BoxGeometry, Cartesian3, Cartographic, Cesium3DTileset,
  CesiumTerrainProvider, ClippingPlane, ClippingPlaneCollection, Color, ColorGeometryInstanceAttribute,
  createWorldTerrainAsync, Credit, DirectionalLight, GeometryInstance, HeadingPitchRoll, Ion, Matrix4, Model,
  PerInstanceColorAppearance, PerspectiveFrustum, PostProcessStage, Primitive, RequestScheduler,
  sampleTerrain, SceneTransforms, Transforms, UrlTemplateImageryProvider, VerticalOrigin, Viewer,
} from 'cesium';
import { Destino } from '../modelos/destino';
import { ES_TACTIL } from './dispositivo';
import { EstadoAuto } from '../modelos/estado-auto';
import { EstadoVuelo } from '../modelos/estado-vuelo';

const MB = 1024 * 1024;
const GOOGLE_3D = 2275207;     // número del mapa 3D de Google dentro de Cesium ion

// Detalle automático: error permitido en píxeles. Más bajo = más nítido y más pesado.
const DETALLE_LENTO = 8;       // volando despacio, para ver bien las casas
const DETALLE_RAPIDO = 26;     // a Mach 3 no llega a bajar más que esto
const DETALLE_MIN = 44;
const DETALLE_AUTO = 7, DETALLE_AUTO_MIN = 16;   // en auto se mira de cerca: antes de perder detalle, baja la resolución

// Cámaras del auto: metros hacia atrás, metros de alto y cuánto más adelante mira
// recorta: desde abajo hay que sacar las copas para ver algo; desde arriba queda mejor el mapa entero
const VISTAS = [
  { atras: 24, alto: 32, mira: 14, recorta: false },        // la que mejor queda: el mapa de Google está hecho con fotos desde arriba
  { atras: 10, alto: 60, mira: 8, recorta: false },
  { atras: 15, alto: 9.5, mira: 18, recorta: true },
  { atras: 8, alto: 3.4, mira: 14, recorta: true },
];
// Alrededor del auto se recorta lo que haya por encima de esta altura (copas de árboles, cables), para que no lo tapen
const RECORTE = { alto: 3.2, costado: 6, adelante: 38, atras: 30 };
// Google no dibuja el suelo que tapan los árboles: al recortarlos queda un agujero. Esta tapa va por debajo de la calle
const TAPA = { color: '#5a5b4e', bajo: 0.6, margen: 5 };

// Las fotos de Google vienen lavadas y borrosas: esto les da nitidez, contraste y color. No inventa detalle
const REALCE = `
  uniform sampler2D colorTexture;
  in vec2 v_textureCoordinates;
  void main() {
    vec2 p = 1.0 / czm_viewport.zw, uv = v_textureCoordinates;
    vec3 c = texture(colorTexture, uv).rgb;
    vec3 vecinos = 0.25 * (texture(colorTexture, uv + vec2(p.x, 0.0)).rgb + texture(colorTexture, uv - vec2(p.x, 0.0)).rgb
      + texture(colorTexture, uv + vec2(0.0, p.y)).rgb + texture(colorTexture, uv - vec2(0.0, p.y)).rgb);
    c = clamp(c + clamp((c - vecinos) * 1.3, -0.12, 0.12), 0.0, 1.0);
    c = pow(c, vec3(0.88));                                  // aclara las sombras
    c = mix(c, c * c * (3.0 - 2.0 * c), 0.45);               // contraste
    float gris = dot(c, vec3(0.299, 0.587, 0.114));
    out_FragColor = vec4(clamp(mix(vec3(gris), c, 1.22), 0.0, 1.0), 1.0);
  }`;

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
  private autito?: Model;
  private tapa?: Primitive;
  private marcas?: BillboardCollection;
  private marca?: Billboard;   // flecha que se ve aunque un árbol tape el auto
  private rechazos: number[] = [];
  private recorte?: ClippingPlaneCollection;
  private midiendoCalle = false;
  private rumboCamara = 0;
  private inclinacion = 0;
  vista = 0;                   // cuál de las VISTAS se usa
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
    scene.postProcessStages.add(new PostProcessStage({ fragmentShader: REALCE }));
    scene.preUpdate.addEventListener(enCadaCuadro);
  }

  /** Con token carga los edificios 3D de Google; sin token queda la foto satelital plana. */
  async cargar(token: string): Promise<void> {
    if (!this.visor || token === this.tokenCargado) return; // no gasta cupo al cambiar de lugar
    const { scene } = this.visor;
    if (this.tileset) scene.primitives.remove(this.tileset);
    this.tileset = this.terreno = this.tokenCargado = this.recorte = undefined;
    scene.globe.show = true;

    if (token) {
      Ion.defaultAccessToken = token;
      const tileset = await Cesium3DTileset.fromIonAssetId(GOOGLE_3D, {
        maximumScreenSpaceError: 20,
        cacheBytes: (ES_TACTIL ? 256 : 1024) * MB,   // con más memoria, el navegador del celular se cierra
        maximumCacheOverflowBytes: (ES_TACTIL ? 128 : 512) * MB,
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

  // ---------- Auto ----------

  /** Muestra u oculta el auto. La primera vez carga el modelo. */
  async mostrarAuto(si: boolean): Promise<void> {
    if (!this.visor) return;
    if (si && !this.autito) {
      this.autito = this.visor.scene.primitives.add(await Model.fromGltfAsync({ url: 'auto.glb' }));
      this.marcas = this.visor.scene.primitives.add(new BillboardCollection({ scene: this.visor.scene })) as BillboardCollection;
      this.marca = this.marcas.add({
        position: Cartesian3.ZERO, image: this.dibujarFlecha(), width: 22, height: 18, verticalOrigin: VerticalOrigin.BOTTOM,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      });
    }
    this.visor.resolutionScale = 1;
    if (this.tileset) this.tileset.maximumScreenSpaceError = si ? 12 : 20;
    if (this.autito) this.autito.show = si;
    if (this.marcas) this.marcas.show = si;
    if (this.tapa) this.tapa.show = si;
    if (this.recorte) this.recorte.enabled = si;
  }

  /** Lo que dibuja el juego y no es del mapa: no se cuenta al medir alturas. */
  private propios(): object[] {
    return [this.autito, this.tapa, this.marcas].filter((x) => x !== undefined);
  }

  /** Altura de la calle al arrancar: mide varios puntos y se queda con el más bajo, para no arrancar arriba de un árbol. */
  async alturaInicial(lat: number, lon: number, rumbo: number, metrosLon: number): Promise<number> {
    if (!this.visor || !this.tileset) return 0;
    if (this.recorte) this.recorte.enabled = false;
    this.rechazos = [];
    const puntos = [-14, -7, 0, 7, 14].map((d) =>
      Cartographic.fromDegrees(lon + (Math.sin(rumbo) * d) / metrosLon, lat + (Math.cos(rumbo) * d) / 111320));
    const medidos = await this.visor.scene.sampleHeightMostDetailed(puntos, this.propios());
    const alturas = medidos.map((p) => p?.height).filter((h) => h !== undefined);
    if (!alturas.length) throw new Error('No se pudo medir la altura de la calle');
    return Math.min(...alturas);
  }

  /** Altura de la calle un poco adelante del auto; undefined si todavía está midiendo o si dio un techo o un árbol. */
  async medirCalle(e: EstadoAuto, metrosLon: number): Promise<number | undefined> {
    if (!this.visor || !this.tileset || this.midiendoCalle) return undefined;
    this.midiendoCalle = true;
    const d = e.vel * 0.25;
    try {
      const p = Cartographic.fromDegrees(e.lon + (Math.sin(e.rumbo) * d) / metrosLon, e.lat + (Math.cos(e.rumbo) * d) / 111320);
      const [m] = await this.visor.scene.sampleHeightMostDetailed([p], this.propios());
      if (m?.height === undefined) return undefined;
      if (m.height - e.piso < 2.5) {
        this.rechazos = [];
        return m.height;
      }
      // Un techo o un árbol. Pero si pasa andando 10 segundos seguidos, el que quedó bajo tierra es el auto
      if (e.vel > 3) this.rechazos.push(m.height);
      if (this.rechazos.length < 40) return undefined;
      const h = Math.min(...this.rechazos);
      this.rechazos = [];
      return h;
    } catch {
      return undefined;
    } finally {
      this.midiendoCalle = false;
    }
  }

  /** Dibuja el auto, mueve el recorte con él y ubica la cámara atrás. */
  ubicarAuto(e: EstadoAuto, dt: number, arrancar = false): void {
    if (!this.visor || !this.autito) return;
    const { scene } = this.visor;
    const pos = Cartesian3.fromDegrees(e.lon, e.lat, e.piso + 0.08);
    this.inclinacion += ((e.vel > 1 ? -0.02 * e.acelerador : 0) - this.inclinacion) * Math.min(1, 5 * dt);
    // En Cesium el frente de un modelo mira al este: por eso se le resta un cuarto de vuelta
    this.autito.modelMatrix = Transforms.headingPitchRollToFixedFrame(pos, new HeadingPitchRoll(e.rumbo - Math.PI / 2, -this.inclinacion, 0));

    if (arrancar) {
      this.rumboCamara = e.rumbo;
      // Luz fija desde arriba y un costado, para que el auto se vea igual a cualquier hora
      const luz = Matrix4.multiplyByPointAsVector(Transforms.eastNorthUpToFixedFrame(pos), new Cartesian3(0.45, 0.35, -0.82), new Cartesian3());
      scene.light = new DirectionalLight({ direction: Cartesian3.normalize(luz, luz), intensity: 2.6 });
    }
    const v = VISTAS[this.vista % VISTAS.length];
    if (v.recorta) this.moverRecorte(pos, e.rumbo);
    else {
      if (this.recorte) this.recorte.enabled = false;
      if (this.tapa) this.tapa.show = false;
    }
    if (this.marca) {
      this.marca.show = !v.recorta;
      this.marca.position = Cartesian3.fromDegrees(e.lon, e.lat, e.piso + 3);
    }

    const dif = Math.atan2(Math.sin(e.rumbo - this.rumboCamara), Math.cos(e.rumbo - this.rumboCamara));
    this.rumboCamara += dif * (1 - Math.exp(-3.5 * dt));
    const [s, c] = [Math.sin(this.rumboCamara), Math.cos(this.rumboCamara)];
    const local = Transforms.eastNorthUpToFixedFrame(pos);
    const punto = (x: number, y: number, z: number) => Matrix4.multiplyByPoint(local, new Cartesian3(x, y, z), new Cartesian3());
    const lejos = v.atras + Math.abs(e.vel) * 0.06;
    const destino = punto(-s * lejos, -c * lejos, v.alto);
    const direction = Cartesian3.subtract(punto(s * v.mira, c * v.mira, 0.8), destino, new Cartesian3());
    Cartesian3.normalize(direction, direction);
    const derecha = Cartesian3.cross(direction, Matrix4.multiplyByPointAsVector(local, new Cartesian3(0, 0, 1), new Cartesian3()), new Cartesian3());
    Cartesian3.normalize(derecha, derecha);
    this.visor.camera.setView({ destination: destino, orientation: { direction, up: Cartesian3.cross(derecha, direction, new Cartesian3()) } });
  }

  private dibujarFlecha(): HTMLCanvasElement {
    const lienzo = document.createElement('canvas');
    [lienzo.width, lienzo.height] = [44, 36];
    const x = lienzo.getContext('2d')!;
    x.fillStyle = '#ffd34d';
    x.strokeStyle = '#1b1b1b';
    x.lineWidth = 4;
    x.lineJoin = 'round';
    x.beginPath();
    x.moveTo(4, 4); x.lineTo(40, 4); x.lineTo(22, 32);
    x.closePath();
    x.fill();
    x.stroke();
    return lienzo;
  }

  private crearTapa(): Primitive {
    const { costado, adelante, atras } = RECORTE, { bajo, margen } = TAPA;
    return new Primitive({
      asynchronous: false,
      appearance: new PerInstanceColorAppearance({ flat: true, translucent: false }),
      geometryInstances: new GeometryInstance({
        geometry: new BoxGeometry({
          minimum: new Cartesian3(-costado - margen, -atras - margen, -bajo - 0.1),
          maximum: new Cartesian3(costado + margen, adelante + margen, -bajo),
          vertexFormat: PerInstanceColorAppearance.FLAT_VERTEX_FORMAT,
        }),
        attributes: { color: ColorGeometryInstanceAttribute.fromColor(Color.fromCssColorString(TAPA.color)) },
      }),
    });
  }

  private moverRecorte(pos: Cartesian3, rumbo: number): void {
    if (!this.tileset) return;
    if (!this.recorte) {
      // Con unionClippingRegions en false se recorta solo lo que queda adentro de la caja que forman los cinco planos
      const r = RECORTE;
      this.recorte = new ClippingPlaneCollection({
        unionClippingRegions: false,
        planes: [
          new ClippingPlane(new Cartesian3(0, 0, -1), r.alto),
          new ClippingPlane(new Cartesian3(1, 0, 0), -r.costado), new ClippingPlane(new Cartesian3(-1, 0, 0), -r.costado),
          new ClippingPlane(new Cartesian3(0, 1, 0), -r.adelante), new ClippingPlane(new Cartesian3(0, -1, 0), -r.atras),
        ],
      });
      this.tileset.clippingPlanes = this.recorte;
    }
    this.recorte.enabled = true;
    const caja = Transforms.headingPitchRollToFixedFrame(pos, new HeadingPitchRoll(rumbo, 0, 0));
    this.tapa ??= this.visor!.scene.primitives.add(this.crearTapa()) as Primitive;
    this.tapa.show = true;
    this.tapa.modelMatrix = caja;
    const origen = (this.tileset as unknown as { clippingPlanesOriginMatrix: Matrix4 }).clippingPlanesOriginMatrix;
    this.recorte.modelMatrix = Matrix4.multiply(Matrix4.inverse(origen, new Matrix4()), caja, new Matrix4());
  }

  /** Dónde cae el destino en la pantalla, en píxeles; undefined si queda atrás. */
  enPantalla(d: Destino): { x: number; y: number } | undefined {
    if (!this.visor) return undefined;
    return SceneTransforms.worldToWindowCoordinates(this.visor.scene, Cartesian3.fromDegrees(d.lon, d.lat, d.piso + 5));
  }

  /** Mide los FPS una vez por segundo y ajusta el detalle para que el vuelo sea fluido. */
  regular(ahora: number, vel: number, auto = false): void {
    this.cuadros++;
    const pasaron = ahora - this.reloj;
    if (pasaron < 1000) return;
    this.fps = Math.round((this.cuadros * 1000) / pasaron);
    this.cuadros = 0;
    this.reloj = ahora;
    if (!this.tileset || pasaron > 3000) return;  // la pestaña estuvo oculta: esa medición no sirve
    const t = this.tileset;
    if (auto) {
      const v = this.visor!;
      if (this.fps < 28) {
        if (v.resolutionScale > 0.7) v.resolutionScale = Math.max(0.7, v.resolutionScale - 0.1);
        else t.maximumScreenSpaceError = Math.min(DETALLE_AUTO_MIN, t.maximumScreenSpaceError + 2);
      } else if (this.fps > 42) {
        if (t.maximumScreenSpaceError > DETALLE_AUTO) t.maximumScreenSpaceError = Math.max(DETALLE_AUTO, t.maximumScreenSpaceError - 1);
        else if (v.resolutionScale < 1) v.resolutionScale = Math.min(1, v.resolutionScale + 0.1);
      }
      return;
    }
    if (this.fps < 35) t.maximumScreenSpaceError = Math.min(DETALLE_MIN, t.maximumScreenSpaceError + 4);
    else {
      const rapidez = Math.min(1, Math.max(0, (vel - 60) / 600));
      const nitido = DETALLE_LENTO + (DETALLE_RAPIDO - DETALLE_LENTO) * rapidez;
      if (t.maximumScreenSpaceError < nitido) t.maximumScreenSpaceError = nitido;
      else if (this.fps > 50) t.maximumScreenSpaceError = Math.max(nitido, t.maximumScreenSpaceError - 2);
    }
  }
}
