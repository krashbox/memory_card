// Every line Tessa can say, read straight from the source, so that the recordings and the game never drift apart.
// node tools/voice-lines.mjs           prints them as JSON
import { parseSync } from 'vite';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
/** Files whose sentences are spoken. In main.ts only what is handed over as a line counts. */
const FILES = { 'src/character/reactions.ts': true, 'src/main.ts': false, 'src/sim/brews.ts': false };
/** Notices, which are shown and never said. */
const SILENT = /^(cappedNote)$/;

export function lines() {
  const found = new Set(), odd = [];
  for (const [file, all] of Object.entries(FILES)) {
    const text = readFileSync(root + file, 'utf8'), { program, errors } = parseSync(file, text); if (errors.length) throw new Error(`${file}: ${errors[0].message}`);
    const walk = (n, spoken) => {
      if (!n || typeof n !== 'object') return; if (Array.isArray(n)) { for (const x of n) walk(x, spoken); return; }
      if (n.type === 'VariableDeclarator' && SILENT.test(n.id.name)) return;
      if (n.type === 'Literal' && typeof n.value === 'string') { if (spoken && /[a-z]/.test(n.value) && /[.!?…]$/.test(n.value)) found.add(n.value); return; }
      if (n.type === 'TemplateLiteral') { if (spoken) { if (n.quasis.length === 1) found.add(n.quasis[0].value.cooked); else odd.push(`${file}: ${text.slice(n.start, n.end)}`); } }
      if (!all && n.type === 'Property' && n.key.name === 'line') { walk(n.value, true); return; }
      if (!all && n.type === 'CallExpression' && n.callee.name === 'quip') { walk(n.arguments[0], true); walk(n.arguments.slice(1), false); return; }
      if (n.type === 'CallExpression' && n.callee.name === 'brew') { walk(n.arguments.slice(-2), true); return; }
      for (const k in n) if (k !== 'type' && k !== 'start' && k !== 'end') walk(n[k], spoken);
    };
    walk(program, all);
  }
  return { lines: [...found], odd };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) { const { lines: l, odd } = lines(); if (odd.length) console.error('Built from pieces, not recorded:\n' + odd.join('\n')); console.log(JSON.stringify(l, null, 1)); }
