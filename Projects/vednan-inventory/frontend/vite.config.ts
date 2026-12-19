import { readdir, readFile, rm } from 'node:fs/promises';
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

export default defineConfig({
  plugins: [react(), tailwindcss(), noMocksInRealBuild()],
  server: {
    port: 5173,
    // The real API (npm run dev -w backend).
    proxy: { '/api': process.env.API_PROXY ?? 'http://localhost:3000' },
  },
});
