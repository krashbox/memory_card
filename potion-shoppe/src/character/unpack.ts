/** The other half of tools/squeeze.py: turns the small file the game downloads back into an ordinary GLB. */

export async function gunzip(data: ArrayBuffer): Promise<ArrayBuffer> {
  return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

interface List { bufferView: number; byteOffset?: number; componentType: number; count: number; type: string; extras?: { step?: number } }
const COLUMNS: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

/** Rebuilds each packed list in place: byte planes back into whole numbers, differences back into values, steps back into fractions. */
export function unpack(glb: ArrayBuffer): ArrayBuffer {
  const view = new DataView(glb), text = view.getUint32(12, true), bin = 28 + text;
  const doc = JSON.parse(new TextDecoder().decode(new Uint8Array(glb, 20, text))) as { accessors: List[]; bufferViews: { byteOffset?: number }[] };
  for (const a of doc.accessors) {
    const step = a.extras?.step; if (step === undefined) continue;
    const cols = COLUMNS[a.type]!, wide = a.componentType === 5123 ? 2 : 4, total = a.count * cols, at = bin + (doc.bufferViews[a.bufferView]!.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const planes = new Uint8Array(glb, at, total * wide).slice(), whole = 2 ** -step, real = a.componentType === 5126;
    for (let c = 0, i = 0; c < cols; c++) for (let r = 0, sum = 0; r < a.count; r++, i++) {
      let z = planes[i]! | planes[i + total]! << 8; if (wide === 4) z |= planes[i + 2 * total]! << 16 | planes[i + 3 * total]! << 24;
      sum = sum + (z >>> 1 ^ -(z & 1)) | 0; const o = at + (r * cols + c) * wide;
      if (real) view.setFloat32(o, sum * whole, true); else if (wide === 2) view.setUint16(o, sum & 65535, true); else view.setUint32(o, sum >>> 0, true);
    }
  }
  return glb;
}
