import { Injectable } from '@angular/core';

/**
 * Turbina sintetizada, sin archivos de audio. Son tres capas:
 *  - silbido: dos ondas que suben de tono con las vueltas del motor
 *  - rugido: ruido filtrado, más brillante cuanto más empuje
 *  - grave: un zumbido de fondo que se nota más con el motor bajo
 */
@Injectable({ providedIn: 'root' })
export class SonidoMotorService {
  private ctx?: AudioContext;
  private salida!: GainNode;
  private silbido: OscillatorNode[] = [];
  private volSilbido!: GainNode;
  private filtroRugido!: BiquadFilterNode;
  private volRugido!: GainNode;
  private grave!: OscillatorNode;
  private volGrave!: GainNode;

  /** El navegador solo deja arrancar el audio después de un clic: por eso se llama desde "Volar". */
  arrancar(): void {
    if (this.ctx) { void this.ctx.resume(); return; }
    const ctx = (this.ctx = new AudioContext());
    this.salida = new GainNode(ctx, { gain: 0 });
    this.salida.connect(new DynamicsCompressorNode(ctx)).connect(ctx.destination);

    this.volSilbido = new GainNode(ctx, { gain: 0 });
    this.volSilbido.connect(this.salida);
    this.silbido = (['sine', 'triangle'] as OscillatorType[]).map((type) => {
      const o = new OscillatorNode(ctx, { type });
      o.connect(this.volSilbido);
      o.start();
      return o;
    });

    const ruido = new AudioBuffer({ length: ctx.sampleRate * 3, sampleRate: ctx.sampleRate });
    const datos = ruido.getChannelData(0);
    for (let i = 0; i < datos.length; i++) datos[i] = Math.random() * 2 - 1;
    const fuente = new AudioBufferSourceNode(ctx, { buffer: ruido, loop: true });
    this.filtroRugido = new BiquadFilterNode(ctx, { type: 'lowpass', Q: 0.6 });
    this.volRugido = new GainNode(ctx, { gain: 0 });
    fuente.connect(this.filtroRugido).connect(this.volRugido).connect(this.salida);
    fuente.start();

    this.grave = new OscillatorNode(ctx, { type: 'sawtooth' });
    this.volGrave = new GainNode(ctx, { gain: 0 });
    this.grave.connect(new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 180 }))
      .connect(this.volGrave).connect(this.salida);
    this.grave.start();
  }

  /** motor va de 0 a 1. Más motor = más agudo y más fuerte. */
  actualizar(motor: number, encendido: boolean): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const llevar = (p: AudioParam, valor: number) => p.setTargetAtTime(valor, t, 0.08);

    llevar(this.salida.gain, encendido ? 0.5 : 0);
    const tono = 420 * Math.pow(4.5, motor);          // de 420 Hz a 1890 Hz
    llevar(this.silbido[0].frequency, tono);
    llevar(this.silbido[1].frequency, tono * 1.51);
    llevar(this.volSilbido.gain, 0.035 + 0.045 * motor);
    llevar(this.filtroRugido.frequency, 250 + 2600 * motor * motor);
    llevar(this.volRugido.gain, 0.25 + 0.45 * motor);
    llevar(this.grave.frequency, 48 + 50 * motor);
    llevar(this.volGrave.gain, 0.22 - 0.1 * motor);
  }
}
