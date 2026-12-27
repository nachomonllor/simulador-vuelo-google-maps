import { Injectable } from '@angular/core';
import { EstadoAuto } from '../modelos/estado-auto';

/** Motor, chirrido de gomas, golpes y bocina, todo sintetizado (sin archivos de audio). */
@Injectable({ providedIn: 'root' })
export class SonidoAutoService {
  private ctx?: AudioContext;
  private salida!: GainNode;
  private motor: OscillatorNode[] = [];
  private volMotor!: GainNode;
  private filtroMotor!: BiquadFilterNode;
  private volGomas!: GainNode;
  private volViento!: GainNode;
  private volBocina!: GainNode;
  private ruido!: AudioBuffer;

  /** El navegador solo deja arrancar el audio después de un clic. */
  arrancar(): void {
    if (this.ctx) { void this.ctx.resume(); return; }
    const x = (this.ctx = new AudioContext());
    this.salida = new GainNode(x, { gain: 0 });
    this.salida.connect(new DynamicsCompressorNode(x)).connect(x.destination);

    this.filtroMotor = new BiquadFilterNode(x, { type: 'lowpass', frequency: 500, Q: 1.2 });
    this.volMotor = new GainNode(x, { gain: 0 });
    this.filtroMotor.connect(this.volMotor).connect(this.salida);
    this.motor = (['sawtooth', 'square', 'sawtooth'] as OscillatorType[]).map((type) => {
      const o = new OscillatorNode(x, { type });
      o.connect(this.filtroMotor);
      o.start();
      return o;
    });

    this.ruido = new AudioBuffer({ length: x.sampleRate * 2, sampleRate: x.sampleRate });
    const d = this.ruido.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const capa = (type: BiquadFilterType, frequency: number, Q: number) => {
      const f = new AudioBufferSourceNode(x, { buffer: this.ruido, loop: true }), g = new GainNode(x, { gain: 0 });
      f.connect(new BiquadFilterNode(x, { type, frequency, Q })).connect(g).connect(this.salida);
      f.start();
      return g;
    };
    this.volGomas = capa('bandpass', 1150, 5);
    this.volViento = capa('lowpass', 420, 0.5);

    this.volBocina = new GainNode(x, { gain: 0 });
    for (const frequency of [392, 494]) {
      const o = new OscillatorNode(x, { type: 'square', frequency });
      o.connect(this.volBocina);
      o.start();
    }
    this.volBocina.connect(new BiquadFilterNode(x, { type: 'lowpass', frequency: 1800 })).connect(this.salida);
  }

  actualizar(e: EstadoAuto, bocina: boolean, encendido: boolean): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const llevar = (p: AudioParam, v: number, k = 0.05) => p.setTargetAtTime(v, t, k);
    llevar(this.salida.gain, encendido ? 0.5 : 0);
    const f = 34 + 150 * e.rpm;                       // más vueltas = más agudo
    llevar(this.motor[0].frequency, f);
    llevar(this.motor[1].frequency, f * 0.5);
    llevar(this.motor[2].frequency, f * 2.01);
    llevar(this.filtroMotor.frequency, 260 + 1500 * e.rpm * (0.45 + 0.55 * e.acelerador));
    llevar(this.volMotor.gain, 0.12 + 0.16 * e.acelerador + 0.06 * e.rpm);
    llevar(this.volGomas.gain, e.derrape * 0.9);
    llevar(this.volViento.gain, Math.min(0.5, (e.vel / 60) ** 2));
    llevar(this.volBocina.gain, bocina ? 0.16 : 0, 0.01);

    const { golpe } = e;
    if (golpe > 0.03 && encendido) {
      const s = new AudioBufferSourceNode(this.ctx, { buffer: this.ruido }), g = new GainNode(this.ctx, { gain: Math.min(1.4, golpe * 2) });
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      s.connect(new BiquadFilterNode(this.ctx, { type: 'lowpass', frequency: 500 + 1800 * golpe })).connect(g).connect(this.salida);
      s.start(t, Math.random(), 0.4);
    }
  }
}
