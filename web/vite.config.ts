import { cpSync, existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/**
 * pdf.js reads its font maps, standard fonts, colour profiles and image decoders (a scanned paper's JBIG2 or JPEG 2000 pictures) from
 * a folder while it draws a page: served at /app/pdfjs/ straight from the package here, and copied into the build.
 */
function pdfjsData(): Plugin {
  const root = fileURLToPath(new URL('./node_modules/pdfjs-dist/', import.meta.url));
  const dirs = ['cmaps', 'standard_fonts', 'wasm', 'iccs'];
  const types: Record<string, string> = { '.wasm': 'application/wasm', '.js': 'text/javascript', '.icc': 'application/vnd.iccprofile' };
  let outDir = 'dist';
  return {
    name: 'pdfjs-data',
    configResolved(c) {
      outDir = resolve(c.root, c.build.outDir);
    },
    configureServer(server) {
      server.middlewares.use('/app/pdfjs/', (req, res, next) => {
        const rel = normalize(decodeURIComponent((req.url ?? '').split('?')[0] ?? '')).replace(/^[/\\]+/, '');
        const file = join(root, rel);
        if (!dirs.includes(rel.split(/[/\\]/)[0] ?? '') || !file.startsWith(root + (root.endsWith(sep) ? '' : sep)) || !existsSync(file) || !statSync(file).isFile()) return next();
        res.setHeader('content-type', types[extname(file)] ?? 'application/octet-stream');
        res.end(readFileSync(file));
      });
    },
    writeBundle() {
      for (const d of dirs) cpSync(join(root, d), join(outDir, 'pdfjs', d), { recursive: true });
    },
  };
}

// The server treats a client by the version it names (x-app): the web app names the Android app's (app/pubspec.yaml), so both get
// the same answers (courses, more than four options, the simpler Home). Keep the two apps in step when either changes what it shows.
const version = /^version:\s*(\S+)/m.exec(readFileSync(new URL('../app/pubspec.yaml', import.meta.url), 'utf8'))?.[1];
if (!version) throw new Error('No version in app/pubspec.yaml');

export default defineConfig({
  // Served at /app/ beside the website (.github/workflows/web-app.yml).
  base: '/app/',
  plugins: [react(), tailwindcss(), pdfjsData()],
  define: { __APP_VERSION__: JSON.stringify(version) },
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: {
    host: '127.0.0.1',
    port: 18792,
    strictPort: true,
    // On this PC the API is reached through the stand-in on 18787 (.cache/scratch/api-standin.mjs), server to server.
    proxy: { '/api': { target: 'http://127.0.0.1:18787', rewrite: (p) => p.replace(/^\/api/, '') } },
    // Google's sign-in button, tried over plain http on this PC, needs this (Google's setup guide for the button says so). It also
    // needs the page opened at http://localhost:18792, the address registered with Google, not 127.0.0.1.
    headers: { 'Referrer-Policy': 'no-referrer-when-downgrade' },
  },
  build: { target: 'es2022', sourcemap: false },
  test: { environment: 'jsdom', include: ['src/**/*.test.{ts,tsx}'] },
});
