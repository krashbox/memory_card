import { blip } from './blips';

/** Every sound in the shop, made from oscillators and noise as it is needed, with a few stings from jsfxr. Nothing is downloaded. */
export type Effect = 'clink' | 'cork' | 'gulp' | 'pour' | 'splash' | 'puff' | 'rip' | 'snap' | 'buckle' | 'crack' | 'thud' | 'chime' | 'sparkle' | 'page' | 'boing' | 'stone' | 'crystal' | 'flutter' | 'rustle' | 'pop' | 'whoosh' | 'warp' | 'nothing' | 'secret' | 'shelf' | 'brewed';
export interface Options { gain?: number; /** 1 is Tessa's own size; larger sounds lower. */ size?: number; delay?: number }
type Maker = (a: BaseAudioContext, out: AudioNode, t: number, pitch: number) => void;

const noises = new WeakMap<BaseAudioContext, AudioBuffer>();
function noise(a: BaseAudioContext) { let b = noises.get(a); if (!b) { b = a.createBuffer(1, a.sampleRate * 2, a.sampleRate); const d = b.getChannelData(0); let s = 1234567; for (let i = 0; i < d.length; i++) { s = (s * 16807) % 2147483647; d[i] = s / 1073741823.5 - 1; } noises.set(a, b); } return b; }
/** Gain that jumps to `peak` over `up` seconds and dies away over `down`. */
function env(a: BaseAudioContext, out: AudioNode, t: number, peak: number, up: number, down: number) { const g = a.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + up); g.gain.exponentialRampToValueAtTime(.0004, t + up + down); g.gain.linearRampToValueAtTime(0, t + up + down + .01); g.connect(out); return g; }
function tone(a: BaseAudioContext, out: AudioNode, t: number, type: OscillatorType, f0: number, f1: number, peak: number, up: number, down: number) { const o = a.createOscillator(); o.type = type; o.frequency.setValueAtTime(Math.max(20, f0), t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + up + down); o.connect(env(a, out, t, peak, up, down)); o.start(t); o.stop(t + up + down + .03); }
function hiss(a: BaseAudioContext, out: AudioNode, t: number, kind: BiquadFilterType, f0: number, f1: number, q: number, peak: number, up: number, down: number) {
  const n = a.createBufferSource(), f = a.createBiquadFilter(); n.buffer = noise(a); f.type = kind; f.Q.value = q; f.frequency.setValueAtTime(Math.max(30, f0), t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + up + down); n.connect(f).connect(env(a, out, t, peak, up, down)); n.start(t, (t * 7.31) % 1.2); n.stop(t + up + down + .03);
}
const some = (n: number, f: (i: number, r: number) => void) => { for (let i = 0; i < n; i++) f(i, Math.abs(Math.sin(i * 12.9898 + n) * 43758.5453) % 1); };

/** Each is written for Tessa at her own size; `p` lowers or raises it. */
export const EFFECTS: Record<Effect, Maker> = {
  clink: (a, o, t) => { tone(a, o, t, 'sine', 2350, 2300, .10, .002, .16); tone(a, o, t, 'sine', 3710, 3650, .05, .002, .10); },
  cork: (a, o, t) => { hiss(a, o, t, 'bandpass', 500, 900, 3, .10, .03, .07); tone(a, o, t + .09, 'sine', 380, 900, .30, .003, .07); },
  gulp: (a, o, t, p) => some(3, (i) => { const at = t + i * .19; tone(a, o, at, 'sine', 210 * p, 420 * p, .20, .02, .08); tone(a, o, at + .06, 'sine', 330 * p, 160 * p, .14, .01, .07); }),
  pour: (a, o, t) => { hiss(a, o, t, 'bandpass', 700, 1500, 1.4, .22, .08, .62); some(9, (i, r) => tone(a, o, t + .05 + i * .07, 'sine', 480 + r * 700, 800 + r * 900, .05, .004, .05)); },
  splash: (a, o, t) => { hiss(a, o, t, 'lowpass', 2600, 300, .7, .20, .01, .34); some(14, (i, r) => tone(a, o, t + .1 + i * .11 + r * .06, 'sine', 170 + r * 260, 330 + r * 420, .09, .008, .09)); },
  puff: (a, o, t) => { hiss(a, o, t, 'lowpass', 900, 160, .6, .34, .02, .55); some(5, (i) => tone(a, o, t + .05 + i * .06, 'triangle', [523, 659, 784, 988, 1175][i], [523, 659, 784, 988, 1175][i], .06, .006, .45)); },
  rip: (a, o, t, p) => some(11, (i, r) => hiss(a, o, t + i * .021 + r * .008, 'bandpass', (1500 + r * 1900) * p, (1100 + r * 1500) * p, 1.1, .55 * (1 - i / 16), .002, .028 + r * .02)),
  snap: (a, o, t, p) => { hiss(a, o, t, 'highpass', 1400 * p, 700 * p, .7, .30, .001, .05); tone(a, o, t, 'triangle', 260 * p, 90 * p, .24, .001, .11); },
  buckle: (a, o, t) => { some(4, (i) => { const at = t + [0, .23, .37, .45][i]; tone(a, o, at, 'square', 2900 - i * 160, 2850 - i * 160, .035 / (1 + i * .5), .001, .09); tone(a, o, at, 'sine', 4300 + i * 90, 4280, .06 / (1 + i * .5), .001, .13); }); },
  crack: (a, o, t, p) => { some(6, (i, r) => { const at = t + i * .05 + r * .05; hiss(a, o, at, 'bandpass', (900 + r * 1500) * p, 260 * p, .9, .85 / (1 + i * .35), .001, .08 + r * .08); }); tone(a, o, t, 'sawtooth', 120 * p, 46 * p, .18, .002, .30); },
  thud: (a, o, t, p) => { tone(a, o, t, 'sine', 118 * p, 42 * p, .42, .003, .20); hiss(a, o, t, 'lowpass', 700 * p, 120 * p, .6, .18, .002, .10); },
  chime: (a, o, t) => some(3, (i) => tone(a, o, t + i * .09, 'triangle', [659, 880, 1319][i], [659, 880, 1319][i], .09, .005, .60)),
  sparkle: (a, o, t) => { hiss(a, o, t, 'bandpass', 600, 5200, .8, .08, .10, .50); some(8, (i) => { const f = [1760, 1480, 1319, 1109, 988, 880, 740, 659][i]; tone(a, o, t + i * .055, 'sine', f, f, .06, .004, .40); }); },
  page: (a, o, t) => { hiss(a, o, t, 'bandpass', 1700, 3600, .8, .24, .05, .10); hiss(a, o, t + .13, 'bandpass', 2700, 1300, .8, .22, .02, .11); },
  boing: (a, o, t, p) => { const c = a.createOscillator(), l = a.createOscillator(), d = a.createGain(); c.type = 'triangle'; c.frequency.setValueAtTime(210 * p, t); c.frequency.exponentialRampToValueAtTime(330 * p, t + .5); l.frequency.setValueAtTime(26, t); l.frequency.linearRampToValueAtTime(11, t + .5); d.gain.setValueAtTime(95 * p, t); d.gain.linearRampToValueAtTime(8, t + .5); l.connect(d).connect(c.frequency); c.connect(env(a, o, t, .16, .005, .52)); for (const x of [c, l]) { x.start(t); x.stop(t + .56); } },
  stone: (a, o, t, p) => some(12, (i, r) => hiss(a, o, t + i * .10 + r * .05, 'lowpass', (330 + r * 330) * p, 140 * p, 2.4, .50, .01, .10)),
  crystal: (a, o, t) => some(7, (i, r) => { const f = [1568, 2093, 2637, 3136, 2349, 3520, 4186][i]; tone(a, o, t + i * .11 + r * .04, 'sine', f, f, .055, .002, .55); }),
  flutter: (a, o, t) => some(8, (i) => hiss(a, o, t + i * .062, 'bandpass', 620, 380, 1, .45 * (1 - i / 11), .014, .035)),
  rustle: (a, o, t, p) => some(6, (i, r) => hiss(a, o, t + i * .075 + r * .03, 'bandpass', (1900 + r * 900) * p, 1300 * p, .8, .20, .02, .06)),
  pop: (a, o, t, p) => { tone(a, o, t, 'sine', 300 * p, 820 * p, .22, .002, .055); hiss(a, o, t, 'highpass', 2200, 1500, .7, .06, .001, .03); },
  whoosh: (a, o, t, p) => hiss(a, o, t, 'bandpass', 260 * p, 900 * p, 1.1, .42, .28, .50),
  warp: (a, o, t) => { tone(a, o, t, 'sine', 330, 165, .10, .06, .80); tone(a, o, t, 'sine', 333, 248, .08, .06, .80); },
  nothing: (a, o, t) => tone(a, o, t, 'triangle', 196, 175, .10, .01, .30),
  secret: (a, o, t) => some(3, (i) => blip(a, o, t + i * .17, 'secret', [1, 1.189, 1.498][i], .16 - i * .02)),
  shelf: (a, o, t) => some(4, (i) => blip(a, o, t + i * .10, 'bell', [1, 1.26, 1.498, 2][i], .15)),
  brewed: (a, o, t) => some(4, (i, r) => blip(a, o, t + .15 + i * .15 + r * .04, 'bubble', [1, 1.335, 1.189, 1.782][i], .15)),
};

/** Faint sounds are brought up to the others, and a low, heavy sound is made louder, since ears and small speakers lose the bottom of it. Her voice stays above all of them. */
const FAINT: Partial<Record<Effect, number>> = { pop: 1.9, buckle: 1.7, flutter: 1.6, stone: 1.35, nothing: 1.4, clink: 1.3, pour: 1.3, splash: 1.2 };
export const loudness = (name: Effect, pitch: number) => (FAINT[name] ?? 1) * Math.min(1.8, Math.pow(Math.min(1, pitch), -.75));

export class Sound {
  private a: AudioContext | null = null; private out!: GainNode; private stretch: { o: OscillatorNode; o2: OscillatorNode; n: BiquadFilterNode; g: GainNode; ng: GainNode } | null = null; private air: { f: BiquadFilterNode; g: GainNode } | null = null; private simmer = 0; private last = new Map<Effect, number>();
  on = true;
  /** Browsers only allow sound after the first touch or key press. */
  wake() {
    if (!this.on || typeof AudioContext === 'undefined') return; if (this.a) { if (this.a.state === 'suspended') void this.a.resume(); return; }
    try {
      const a = this.a = new AudioContext(), squash = a.createDynamicsCompressor(); squash.threshold.value = -16; squash.ratio.value = 5; this.out = a.createGain(); this.out.gain.value = .75; this.out.connect(squash).connect(a.destination);
      const loop = () => { const n = a.createBufferSource(); n.buffer = noise(a); n.loop = true; n.start(); return n; }, mute = () => { const g = a.createGain(); g.gain.value = 0; g.connect(this.out); return g; };
      { const o = a.createOscillator(), o2 = a.createOscillator(), g = mute(), ng = mute(), n = a.createBiquadFilter(), soft = a.createBiquadFilter(); o.type = 'triangle'; o2.type = 'sine'; soft.type = 'lowpass'; soft.frequency.value = 900; n.type = 'bandpass'; n.Q.value = 6; o.connect(soft); o2.connect(soft); soft.connect(g); loop().connect(n).connect(ng); o.start(); o2.start(); this.stretch = { o, o2, n, g, ng }; }
      { const f = a.createBiquadFilter(), g = mute(); f.type = 'bandpass'; f.Q.value = 1.6; loop().connect(f).connect(g); this.air = { f, g }; }
    } catch { this.a = null; }
  }
  set(on: boolean) { this.on = on; if (on) this.wake(); else if (this.a) void this.a.suspend(); }
  /** Where the voice plugs in; null while nothing can be heard. */
  port() { return this.a && this.on && this.a.state === 'running' ? { a: this.a, out: this.out } : null; }
  play(name: Effect, { gain = 1, size = 1, delay = 0 }: Options = {}) {
    const a = this.a; if (!a || !this.on || a.state !== 'running') return; const t = a.currentTime + .005 + delay; if (t - (this.last.get(name) ?? -9) < .05) return; this.last.set(name, t);
    const g = a.createGain(), pitch = Math.min(2.2, Math.max(.28, Math.pow(Math.max(size, 1e-3), -.32))); g.gain.value = Math.min(1.5, gain) * loudness(name, pitch); g.connect(this.out); EFFECTS[name](a, g, t, pitch); setTimeout(() => g.disconnect(), (delay + 3) * 1000);
  }
  /** Runs every frame. `grow`: how fast her size changes, in doublings a second. `swell`: how fast she fills out. `boil`: 0..1. */
  update(dt: number, size: number, grow: number, swell: number, boil: number) {
    const a = this.a; if (!a || !this.on || a.state !== 'running' || !this.stretch || !this.air) return; const t = a.currentTime, s = this.stretch, k = Math.min(1, Math.abs(grow) * 1.6), low = Math.min(3, Math.max(.22, Math.pow(Math.max(size, 1e-3), -.45)));
    const f = 150 * low * Math.pow(2, Math.max(-.6, Math.min(.6, grow * .35))); s.o.frequency.setTargetAtTime(f, t, .08); s.o2.frequency.setTargetAtTime(f * 1.503, t, .08); s.n.frequency.setTargetAtTime(f * 3.1 * (1 + .25 * Math.sin(t * 9)), t, .05); s.g.gain.setTargetAtTime(k < .02 ? 0 : .055 * k, t, .10); s.ng.gain.setTargetAtTime(k < .02 ? 0 : .10 * k, t, .10);
    const w = Math.min(1, Math.abs(swell) * 2.2); this.air.f.frequency.setTargetAtTime(420 + 500 * w + (swell < 0 ? 900 : 0), t, .1); this.air.g.gain.setTargetAtTime(w < .02 ? 0 : .10 * w, t, .12);
    this.simmer -= dt * (.7 + boil * 9); if (this.simmer <= 0) { this.simmer = .4 + Math.random() * 1.1; const g = a.createGain(); g.gain.value = .10 + boil * .45; g.connect(this.out); const r = 150 + Math.random() * 190; tone(a, g, t + .01, 'sine', r, r * 1.9, .14, .012, .08); setTimeout(() => g.disconnect(), 500); }
  }
}
