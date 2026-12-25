import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `vite build` emits a normal static site; `vite build --mode single` emits one self-contained HTML file.
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: mode === 'single' ? [viteSingleFile()] : [],
  build: mode === 'single'
    ? { outDir: 'dist-single', assetsInlineLimit: 1e8, chunkSizeWarningLimit: 1e5 }
    : { chunkSizeWarningLimit: 1500 },
}));
