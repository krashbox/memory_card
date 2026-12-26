"""Packs tessa.glb into the small file the game downloads.

Usage: python squeeze.py tessa.glb tessa.pack

Every list of numbers is rounded to a step far too fine to see, stored as the difference from the vertex before,
split into byte planes and gzipped. src/character/unpack.ts turns it back into an ordinary GLB. The steps
are powers of two, written beside each list ("extras": {"step": bits}); lists without one are kept exactly.
"""
import gzip, json, struct, sys
import numpy as np

# Bits after the point: positions to 1/65536 m, a sixtieth of a millimetre.
STEP = {'POSITION': 16, 'NORMAL': 10, 'WEIGHTS_0': 11, 'COLOR_0': 10, 'TEXCOORD_0': 14}
SIZE = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}

def squeeze(src):
    n = struct.unpack('<I', src[12:16])[0]; doc = json.loads(src[20:20 + n]); body = bytearray(src[28 + n:]); acc = doc['accessors']; worst = {}
    kind = {i: k for m in doc['meshes'] for p in m['primitives'] for k, i in list(p['attributes'].items()) + [('INDEX', p['indices'])]}
    for i, a in enumerate(acc):
        k = kind.get(i); v = doc['bufferViews'][a['bufferView']]
        if k not in STEP and k != 'INDEX': continue
        at, cols = v.get('byteOffset', 0) + a.get('byteOffset', 0), SIZE[a['type']]; wide = {5126: 4, 5123: 2, 5125: 4}[a['componentType']]; count = a['count'] * cols
        assert 'byteStride' not in v or v['byteStride'] == wide * cols, 'lists must not be interleaved'
        if k == 'INDEX': q = np.frombuffer(body, {2: '<u2', 4: '<u4'}[wide], count, at).astype(np.int64); a['extras'] = {'step': 0}
        else:
            f = np.frombuffer(body, '<f4', count, at).astype(np.float64); q = np.round(f * 2 ** STEP[k]).astype(np.int64); a['extras'] = {'step': STEP[k]}
            worst[k] = max(worst.get(k, 0), float(np.abs(q / 2 ** STEP[k] - f).max()))
        half = 1 << (8 * wide - 1); d = np.diff(q.reshape(-1, cols), axis=0, prepend=0).T.ravel(); d = (d + half) % (2 * half) - half; z = (d << 1) ^ (d >> 63)
        body[at:at + count * wide] = np.frombuffer((z % (2 * half)).astype({2: '<u2', 4: '<u4'}[wide]).tobytes(), np.uint8).reshape(-1, wide).T.tobytes()
    text = json.dumps(doc, separators=(',', ':')).encode(); text += b' ' * (-len(text) % 4)
    out = struct.pack('<III', 0x46546C67, 2, 28 + len(text) + len(body)) + struct.pack('<II', len(text), 0x4E4F534A) + text + struct.pack('<II', len(body), 0x004E4942) + bytes(body)
    return gzip.compress(out, 9, mtime=0), worst

if __name__ == '__main__':
    raw = open(sys.argv[1], 'rb').read(); small, worst = squeeze(raw); open(sys.argv[2], 'wb').write(small)
    print(f'{len(raw) / 1e6:.2f} MB -> {len(small) / 1e6:.2f} MB', {k: float(f'{v:.1e}') for k, v in worst.items()})
