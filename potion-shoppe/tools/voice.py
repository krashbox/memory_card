"""Records every line Tessa can say with Kokoro (https://github.com/hexgrad/kokoro, Apache 2.0).

  pip install 'kokoro>=0.9.4' soundfile praat-parselmouth        ffmpeg and node are also needed
  python tools/voice.py [--voice 'af_heart:.6+jf_alpha:.4'] [--light 1.08] [--pitch 1.1] [--cache DIR] [--only TEXT]

Writes src/voice/tessa.bin (short MP3s, end to end) and src/voice/clips.json (where each one is, how long it lasts, how loud it is).
Lines already in the cache are not recorded again, so changing one line is quick.
"""
import argparse, hashlib, json, pathlib, re, subprocess
import numpy as np, soundfile as sf

ROOT = pathlib.Path(__file__).resolve().parent.parent
ap = argparse.ArgumentParser(); ap.add_argument('--voice', default='af_heart:.6+jf_alpha:.4'); ap.add_argument('--speed', type=float, default=.93); ap.add_argument('--pause', type=float, default=.26)
ap.add_argument('--light', type=float, default=1.08, help='1.06 makes the resonance of her voice 6%% shorter, so lighter'); ap.add_argument('--pitch', type=float, default=1.1)
ap.add_argument('--cache', default=str(ROOT / 'node_modules/.voice')); ap.add_argument('--only'); ap.add_argument('--rate', default='40k'); A = ap.parse_args()
RATE, STEP = 24000, 1 / 20
cache = pathlib.Path(A.cache); cache.mkdir(parents=True, exist_ok=True)
lines = json.loads(subprocess.run(['node', str(ROOT / 'tools/voice-lines.mjs')], check=True, capture_output=True, text=True).stdout)
if A.only: lines = [l for l in lines if A.only.lower() in l.lower()]


# Words it stumbles on, spelled out in its own phonetic alphabet.
SAY = {'mended': 'mˈɛndᵻd', 'Ohhh': 'ˈOː'}


def spoken(line):
    """What the voice is given: plain marks, and pauses it understands."""
    s = line.replace('’', "'").replace('“', '"').replace('”', '"')
    s = re.sub(r'\bUm\b', 'Umm', s)
    for word, sounds in SAY.items(): s = re.sub(rf'\b{word}\b', f'[{word}](/{sounds}/)', s)
    return s


def pace(line):
    """Alarm is quicker; trailing thoughts are slower."""
    return A.speed * (1.09 if '!' in line else 1.0) * (.94 if line.count('...') > 1 else 1.0)


def hesitate(x, tokens):
    """Kokoro hurries over '...'. Opens a real silence at each one inside a line, at the quietest moment near it."""
    at, run = [], []
    for t in list(tokens) + [None]:
        if t is not None and t.text in ('.', '…') and t.start_ts is not None: run.append(t); continue
        if t is not None and run and (len(run) > 1 or run[0].text == '…'): at.append((run[0].start_ts, t.start_ts or run[-1].end_ts))
        run = []
    n = int(.03 * RATE); e = np.convolve(x * x, np.ones(n) / n, 'same'); out, last, f = [], 0, int(.02 * RATE)
    for a, b in at:
        lo, hi = int((a - .06) * RATE), int((b + .06) * RATE); k = lo + int(np.argmin(e[lo:hi])); part = x[last:k].copy()
        part[-f:] *= np.linspace(1, 0, f); out += [part, np.zeros(int(A.pause * RATE))]; last = k; x = x.copy(); x[k:k + f] *= np.linspace(0, 1, f)
    return np.concatenate(out + [x[last:]])


def trim(x):
    n = int(RATE * .01); e = np.sqrt(np.convolve(x * x, np.ones(n) / n, 'same')); on = np.where(e > .008)[0]
    if not len(on): raise SystemExit('silent line')
    x = x[max(0, on[0] - int(.03 * RATE)):on[-1] + int(.10 * RATE)].copy(); f = int(.012 * RATE); x[:f] *= np.linspace(0, 1, f); g = int(.06 * RATE); x[-g:] *= np.linspace(1, 0, g); return x


def level(x):
    n = int(RATE * .02); e = np.sqrt(np.convolve(x * x, np.ones(n) / n, 'same')); loud = np.sqrt(np.mean(x[e > .02] ** 2)) if (e > .02).any() else .05
    x = x * (.11 / loud); return np.tanh(x / .8) * .8


def lighten(x):
    """Moves the resonance and the pitch of the voice without changing how long it takes."""
    if A.light == 1 and A.pitch == 1: return x
    import parselmouth as pm
    s = pm.Sound(np.asarray(x, np.float64), RATE); f = s.to_pitch(.01, 120, 550).selected_array['frequency']; f = f[f > 0]
    return pm.praat.call(s, 'Change gender', 120, 550, A.light, float(np.median(f)) * A.pitch if len(f) else 0, 1, 1).values[0].astype(np.float32)


def blend(pipe, spec):
    """'af_heart:.6+jf_alpha:.4' mixes two of Kokoro's voices into a new one."""
    parts = [(p.split(':') + ['1'])[:2] for p in spec.split('+')]; total = sum(float(w) for _, w in parts)
    return sum(pipe.load_single_voice(v) * (float(w) / total) for v, w in parts)


pipe = None
def record(line, path):
    global pipe
    if pipe is None:
        from kokoro import KPipeline
        pipe = KPipeline(lang_code=A.voice[0], repo_id='hexgrad/Kokoro-82M')
    x = np.concatenate([hesitate(np.asarray(r.audio), r.tokens) for r in pipe(spoken(line), voice=blend(pipe, A.voice), speed=pace(line))]); sf.write(path, level(trim(lighten(x))), RATE)


blob, index = bytearray(), {}
for i, line in enumerate(lines):
    key = hashlib.sha1(f'{A.voice}|{A.light}|{A.pitch}|{pace(line):.3f}|{A.pause}|{spoken(line)}'.encode()).hexdigest()[:16]; wav, mp3 = cache / f'{key}.wav', cache / f'{key}-{A.rate}.mp3'
    if not wav.exists(): record(line, wav); print(f'{i + 1}/{len(lines)} {line}', flush=True)
    if not mp3.exists(): subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(wav), '-ac', '1', '-c:a', 'libmp3lame', '-b:a', A.rate, '-map_metadata', '-1', '-write_xing', '0', '-id3v2_version', '0', str(mp3)], check=True)
    x, _ = sf.read(wav); n = int(RATE * STEP); e = [float(np.sqrt(np.mean(x[k:k + n] ** 2))) for k in range(0, len(x), n)]
    b = mp3.read_bytes(); index[line] = [len(blob), len(b), round(len(x) / RATE, 2), ''.join(str(min(9, round(v / .16 * 9))) for v in e)]; blob += b

if A.only: print(f'{len(lines)} recorded into {cache}; the game files were left alone'); raise SystemExit
out = ROOT / 'src/voice'; out.mkdir(exist_ok=True); (out / 'tessa.bin').write_bytes(blob); (out / 'clips.json').write_text(json.dumps(index, ensure_ascii=False, separators=(',', ':')).replace('],"', '],\n"') + '\n')
print(f'{len(index)} lines, {sum(v[2] for v in index.values()):.0f} seconds, {len(blob) / 1e6:.2f} MB')
