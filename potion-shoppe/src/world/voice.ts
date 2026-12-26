import { fetchBytes } from '../bytes';
import clipsUrl from '../voice/tessa.bin?url';
import clips from '../voice/clips.json';
import type { Sound } from './sound';

/** Where each line sits in the recording, how long it lasts, and how loud it is twenty times a second (0..9). */
type Clip = [start: number, bytes: number, seconds: number, loud: string];
const CLIPS = clips as unknown as Record<string, Clip>, STEP = 1 / 20;
export const recorded = (line: string) => line in CLIPS;

/** Bigger is lower and slower, smaller is higher and quicker, but always easy to understand. */
export const voiceRate = (size: number, tempo = 1) => Math.min(1.5, Math.max(.7, Math.pow(Math.max(size, 1e-3), -.16) * Math.pow(Math.max(tempo, 1e-3), .18)));

/** Tessa's recorded lines. They ship with the game, so nothing is sent anywhere and it works offline. */
export class Voice {
  on = true;
  private data: ArrayBuffer | null = null; private asked = false; private turn = 0;
  private now: { clip: Clip; at: number; rate: number; src: AudioBufferSourceNode | null; gain: GainNode | null } | null = null;
  constructor(private sound: Sound) {}
  load() { if (this.asked) return; this.asked = true; fetchBytes(clipsUrl).then((b) => { this.data = b; }).catch(() => { this.asked = false; }); }
  /** Starts a line, and returns how many seconds it will take, or 0 if it will not be heard. */
  say(line: string, size: number, tempo: number): number {
    this.stop(); const clip = CLIPS[line], port = this.sound.port(); if (!this.on || !clip || !port) return 0; if (!this.data) { this.load(); return 0; }
    const { a, out } = port, rate = voiceRate(size, tempo), me = ++this.turn, now = this.now = { clip, at: 0, rate, src: null as AudioBufferSourceNode | null, gain: null as GainNode | null };
    a.decodeAudioData(this.data.slice(clip[0], clip[0] + clip[1])).then((b) => {
      if (me !== this.turn || this.now !== now) return; const s = a.createBufferSource(), g = a.createGain(); s.buffer = b; s.playbackRate.value = now.rate; g.gain.value = 1.15; s.connect(g).connect(out); s.start(0, Math.min(now.at, b.duration)); now.src = s; now.gain = g;
    }, () => {});
    return clip[2] / rate;
  }
  /** Runs every frame. Her voice slides as she changes size, and the return value (0..1) opens her mouth; null when she is quiet. */
  update(dt: number, size: number, tempo: number): number | null {
    const n = this.now; if (!n) return null; n.at += dt * n.rate; if (n.at > n.clip[2]) { this.now = null; return null; }
    const r = voiceRate(size, tempo), port = this.sound.port(); if (Math.abs(r - n.rate) > .004) { n.rate = r; if (n.src && port) n.src.playbackRate.setTargetAtTime(r, port.a.currentTime, .05); }
    const x = n.at / STEP, i = Math.floor(x), v = (k: number) => Number(n.clip[3][k] ?? 0) / 9; return v(i) + (v(i + 1) - v(i)) * (x - i);
  }
  /** Seconds left of the line being said. */
  get left() { const n = this.now; return n ? Math.max(0, (n.clip[2] - n.at) / n.rate) : 0; }
  stop() { const n = this.now; this.now = null; this.turn++; const port = this.sound.port(); if (!n?.src || !n.gain) return; if (!port) { n.src.stop(); return; } n.gain.gain.setTargetAtTime(0, port.a.currentTime, .02); n.src.stop(port.a.currentTime + .12); }
}
