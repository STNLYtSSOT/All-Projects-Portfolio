import { createHash } from 'node:crypto';
import { readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';

/**
 * Real builds must not carry the demo: drop the mock service worker from the output and
 * fail the build if any mock code slipped into the bundle.
 */
function noMocksInRealBuild(): Plugin {
  let outDir = 'dist';
  let mocks = false;
  return {
    name: 'vednan-no-mocks',
    apply: 'build',
    configResolved(c) {
      outDir = c.build.outDir.startsWith('/') ? c.build.outDir : join(c.root, c.build.outDir);
      mocks = loadEnv(c.mode, c.root, 'VITE_').VITE_USE_MOCKS === 'true';
    },
    async closeBundle() {
      if (mocks) return;
      await rm(join(outDir, 'mockServiceWorker.js'), { force: true });
      const assets = join(outDir, 'assets');
      for (const f of await readdir(assets)) {
        if (!f.endsWith('.js')) continue;
        const code = await readFile(join(assets, f), 'utf8');
        if (/mockServiceWorker|setupWorker|Reset demo data/.test(code)) throw new Error(`Mock or demo code found in the real build (${f}). Build the demo with npm run build:demo.`);
      }
    },
  };
}

/** Where the bot check on the sign-in page comes from (only allowed when it is switched on). */
const TURNSTILE = 'https://challenges.cloudflare.com';

/**
 * Security headers for the web app, as the _headers file Cloudflare reads.
 * Only the app's own code may run, it may only talk to its own API, and no other site may show
 * it in a frame. Search engines are asked not to list any of it. The one inline script (the theme, in index.html) is allowed by its hash.
 */
function securityHeaders(): Plugin {
  let outDir = 'dist';
  let api = '';
  let botCheck = false;
  return {
    name: 'vednan-security-headers',
    apply: 'build',
    configResolved(c) {
      outDir = c.build.outDir.startsWith('/') ? c.build.outDir : join(c.root, c.build.outDir);
      const env = loadEnv(c.mode, c.root, 'VITE_');
      const url = env.VITE_API_URL ?? '';
      botCheck = !!env.VITE_TURNSTILE_SITE_KEY;
      api = /^https?:/.test(url) ? ` ${new URL(url).origin}` : '';
    },
    async closeBundle() {
      const html = await readFile(join(outDir, 'index.html'), 'utf8');
      const hashes = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => ` 'sha256-${createHash('sha256').update(m[1]!).digest('base64')}'`);
      const csp = [
        "default-src 'self'",
        `script-src 'self'${hashes.join('')}${botCheck ? ` ${TURNSTILE}` : ''}`,
        ...(botCheck ? [`frame-src ${TURNSTILE}`] : []),
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob:",
        "font-src 'self' data:",
        `connect-src 'self'${api}`,
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "frame-ancestors 'none'",
      ].join('; ');
      await writeFile(
        join(outDir, '_headers'),
        ['/*', `  Content-Security-Policy: ${csp}`, '  X-Frame-Options: DENY', '  X-Content-Type-Options: nosniff', '  Referrer-Policy: no-referrer', '  Permissions-Policy: camera=(), microphone=(), geolocation=()', '  Strict-Transport-Security: max-age=31536000; includeSubDomains', '  Cross-Origin-Opener-Policy: same-origin', '  X-Robots-Tag: noindex, nofollow', '/sw.js', '  Cache-Control: no-cache', ''].join('\n'),
      );
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), noMocksInRealBuild(), securityHeaders()],
  server: {
    port: 5173,
    // The real API (npm run dev -w backend).
    proxy: { '/api': process.env.API_PROXY ?? 'http://localhost:3000' },
  },
});
