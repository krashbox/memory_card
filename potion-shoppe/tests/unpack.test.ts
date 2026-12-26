import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { expect, it } from 'vitest';
import { unpack } from '../src/character/unpack';

const open = (glb: ArrayBuffer) => { const n = new DataView(glb).getUint32(12, true); return { doc: JSON.parse(new TextDecoder().decode(new Uint8Array(glb, 20, n))), bin: 28 + n, glb }; };
const own = (b: Buffer) => new Uint8Array(b).buffer as ArrayBuffer;

it('unpacks to the very model the build tool made', () => {
  const at = (f: string) => readFileSync(new URL(`../src/character/${f}`, import.meta.url));
  const full = open(own(at('tessa.glb'))), small = open(unpack(own(gunzipSync(at('tessa.pack')))));
  expect(small.doc.meshes).toEqual(full.doc.meshes); expect(small.doc.nodes).toEqual(full.doc.nodes); expect(small.doc.skins).toEqual(full.doc.skins); expect(small.doc.bufferViews).toEqual(full.doc.bufferViews);
  let packed = 0;
  full.doc.accessors.forEach((a: { bufferView: number; componentType: number; count: number; type: string }, i: number) => {
    const s = small.doc.accessors[i], size = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[a.type]! * a.count, off = full.doc.bufferViews[a.bufferView].byteOffset ?? 0;
    const read = (f: typeof full) => { const d = f.glb.slice(f.bin + off, f.bin + off + size * (a.componentType === 5121 ? 1 : a.componentType === 5123 ? 2 : 4)); return a.componentType === 5126 ? new Float32Array(d) : a.componentType === 5123 ? new Uint16Array(d) : a.componentType === 5125 ? new Uint32Array(d) : new Uint8Array(d); };
    const was = read(full), is = read(small), step = s.extras?.step ?? 0, room = step ? 2 ** -(step + 1) * 1.001 : 0; let worst = 0; for (let k = 0; k < size; k++) worst = Math.max(worst, Math.abs(was[k]! - is[k]!));
    expect(worst, `list ${i}`).toBeLessThanOrEqual(room); if (s.extras) packed++;
  });
  expect(packed).toBeGreaterThan(100);
});
