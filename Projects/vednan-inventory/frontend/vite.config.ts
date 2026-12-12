import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // Used once the real API runs locally (day 8+).
    proxy: { '/api': 'http://localhost:3000' },
  },
});
