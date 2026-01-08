import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    port: 3000,
    proxy: {
      '/version': 'http://localhost:2567',
      '/health': 'http://localhost:2567',
    }
  },
  build: {
    outDir: '../public',
    emptyOutDir: true,
  }
});
