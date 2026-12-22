/** Synthesised engine, wind, tyre and impact sounds with the Web Audio API. */
import { clamp } from './util';

export class CarAudio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private engineGain!: GainNode;
  private filter!: BiquadFilterNode;
  private oscillators: { osc: OscillatorNode; ratio: number }[] = [];
  private lfo!: OscillatorNode;
  private wind!: { gain: GainNode; filter: BiquadFilterNode };
  private tyres!: { gain: GainNode };
  private rough!: { gain: GainNode };
  private noise!: AudioBuffer;
  muted = false;

  /** Must be called from a user gesture. Safe to call repeatedly. */
  start() {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    try {
      this.ctx = new AudioContext();
    } catch {
      return;
    }
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.7;
    const compressor = ctx.createDynamicsCompressor();
    this.master.connect(compressor).connect(ctx.destination);

    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.Q.value = 2.2;
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) curve[i] = Math.tanh(((i - 128) / 128) * 2.6);
    shaper.curve = curve;
    const mix = ctx.createGain();
    mix.connect(shaper).connect(this.filter).connect(this.engineGain).connect(this.master);
    for (const [type, ratio, level] of [
      ['sawtooth', 1, 0.5],
      ['square', 0.5, 0.34],
      ['sawtooth', 1.508, 0.16],
      ['triangle', 0.25, 0.5],
    ] as const) {
      const osc = ctx.createOscillator();
      osc.type = type;
      const g = ctx.createGain();
      g.gain.value = level;
      osc.connect(g).connect(mix);
      osc.start();
      this.oscillators.push({ osc, ratio });
    }
    // Cylinder-to-cylinder unevenness.
    this.lfo = ctx.createOscillator();
    const depth = ctx.createGain();
    depth.gain.value = 0.22;
    this.lfo.connect(depth).connect(mix.gain);
    this.lfo.start();

    const loop = (type: BiquadFilterType, frequency: number, q: number) => {
      const source = ctx.createBufferSource();
      source.buffer = this.noise;
      source.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = frequency;
      filter.Q.value = q;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      source.connect(filter).connect(gain).connect(this.master);
      source.start();
      return { gain, filter };
    };
    this.wind = loop('lowpass', 500, 0.4);
    this.tyres = loop('bandpass', 1050, 7);
    this.rough = loop('lowpass', 240, 1);
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (this.ctx) this.master.gain.setTargetAtTime(muted ? 0 : 0.7, this.ctx.currentTime, 0.05);
  }

  suspend() {
    void this.ctx?.suspend();
  }

  update(state: { rpm: number; throttle: number; speed: number; slip: number; rough: number; shifting: boolean }) {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const set = (p: AudioParam, v: number, tau = 0.03) => p.setTargetAtTime(v, now, tau);
    const f = (state.rpm / 60) * 2;
    for (const { osc, ratio } of this.oscillators) set(osc.frequency, f * ratio, 0.025);
    set(this.lfo.frequency, f / 4);
    set(this.filter.frequency, 260 + state.rpm * 0.2 + state.throttle * 1500, 0.05);
    const load = 0.07 + state.throttle * 0.1 + (state.rpm / 7800) * 0.04;
    set(this.engineGain.gain, state.shifting ? load * 0.35 : load, 0.04);
    const speed = clamp(state.speed / 70, 0, 1);
    set(this.wind.filter.frequency, 300 + speed * 900, 0.1);
    set(this.wind.gain.gain, speed * speed * 0.3, 0.1);
    set(this.tyres.gain.gain, clamp(state.slip, 0, 1) * 0.16, 0.06);
    set(this.rough.gain.gain, clamp(state.rough, 0, 1) * 0.55, 0.08);
  }

  impact(strength: number) {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || this.muted) return;
    const now = ctx.currentTime;
    const level = clamp(strength / 14, 0.1, 1);
    const source = ctx.createBufferSource();
    source.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900 + level * 1500;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(level * 0.6, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    source.connect(filter).connect(gain).connect(this.master);
    source.start(now, Math.random());
    source.stop(now + 0.35);
  }

  dispose() {
    void this.ctx?.close();
    this.ctx = null;
    this.oscillators = [];
  }
}
