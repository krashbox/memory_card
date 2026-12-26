import { sfxr } from 'jsfxr';

/** Little musical stings designed with jsfxr (https://github.com/chr15m/jsfxr): soft waves and gentle filters, to sit beside the hand-made sounds. */
const soft = { oldParams: true, wave_type: 2, p_env_attack: .01, p_env_sustain: .06, p_env_punch: .25, p_env_decay: .42, p_freq_limit: 0, p_freq_ramp: 0, p_freq_dramp: 0, p_vib_strength: 0, p_vib_speed: 0, p_arp_mod: 0, p_arp_speed: 0, p_duty: 0, p_duty_ramp: 0, p_repeat_speed: 0, p_pha_offset: 0, p_pha_ramp: 0, p_lpf_freq: .5, p_lpf_ramp: 0, p_lpf_resonance: .1, p_hpf_freq: .02, p_hpf_ramp: 0, sound_vol: .25, sample_rate: 44100, sample_size: 16 };
/** jsfxr's frequency dial for a note in hertz. */
const hz = (f: number) => Math.sqrt(f / 3528 - .001);
const BLIPS = {
  /** A note that hops up a fourth, with a shimmer: something hidden has been found. */
  secret: { ...soft, p_base_freq: hz(587), p_arp_mod: .5, p_arp_speed: .52, p_env_sustain: .14, p_env_decay: .5, p_vib_strength: .07, p_vib_speed: .55 },
  /** One plain bell, played as a rising chord. */
  bell: { ...soft, p_base_freq: hz(523), p_env_decay: .5, p_pha_offset: .12, p_pha_ramp: -.08 },
  /** A bubble that slides upward and trembles. */
  bubble: { ...soft, p_base_freq: hz(300), p_freq_ramp: .19, p_env_sustain: .10, p_env_decay: .28, p_vib_strength: .16, p_vib_speed: .42 },
};
const made = new Map<string, Float32Array>(), kept = new WeakMap<BaseAudioContext, Map<string, AudioBuffer>>();
export function blip(a: BaseAudioContext, out: AudioNode, t: number, name: keyof typeof BLIPS, rate: number, gain: number) {
  let m = kept.get(a); if (!m) kept.set(a, m = new Map()); let b = m.get(name);
  if (!b) { let d = made.get(name); if (!d) made.set(name, d = Float32Array.from(sfxr.toWebAudio(BLIPS[name], a).buffer!.getChannelData(0))); b = a.createBuffer(1, d.length, 44100); b.getChannelData(0).set(d); m.set(name, b); }
  const s = a.createBufferSource(), g = a.createGain(); s.buffer = b; s.playbackRate.value = rate; g.gain.value = gain; s.connect(g).connect(out); s.start(t);
}
