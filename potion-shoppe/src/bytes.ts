export async function fetchBytes(url: string): Promise<ArrayBuffer> {
  // Single-file builds inline the model as a data URL; decode it locally because some hosts block fetch(data:).
  if (url.startsWith('data:')) {
    const bin = atob(url.slice(url.indexOf(',') + 1)), out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out.buffer;
  }
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Could not load part of the game (${r.status})`);
  return r.arrayBuffer();
}
