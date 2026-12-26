import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import clips from '../src/voice/clips.json';
// @ts-ignore a plain script without types
import { lines } from '../tools/voice-lines.mjs';

describe('Tessa’s recorded voice', () => {
  const all = clips as unknown as Record<string, [number, number, number, string]>, said = lines() as { lines: string[]; odd: string[] };
  it('has a recording of every line she can say, and nothing left over', () => {
    expect(said.odd).toEqual([]); expect(said.lines.length).toBeGreaterThan(390);
    expect(said.lines.filter((l) => !(l in all)), 'run tools/voice.py').toEqual([]); expect(Object.keys(all).filter((l) => !said.lines.includes(l))).toEqual([]);
  });
  it('keeps the clips end to end, with a sensible length and loudness for each', () => {
    let at = 0; for (const [line, [start, bytes, seconds, loud]] of Object.entries(all)) { expect(start, line).toBe(at); at += bytes; expect(seconds, line).toBeGreaterThan(.6); expect(seconds, line).toBeLessThan(8); expect(Math.abs(loud.length / 20 - seconds), line).toBeLessThan(.06); expect(Math.max(...[...loud].map(Number)), line).toBeGreaterThan(4); }
    expect(readFileSync(new URL('../src/voice/tessa.bin', import.meta.url)).length).toBe(at);
  });
});
