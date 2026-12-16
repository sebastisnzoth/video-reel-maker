import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import agnesVideosHandler from './api/agnes/videos';

function agnesDevProxyPlugin(): Plugin {
  return {
    name: 'agnes-dev-proxy',
    configureServer(server) {
      server.middlewares.use('/api/agnes/videos', (req, res) => {
        void agnesVideosHandler(req, res);
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), agnesDevProxyPlugin()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    allowedHosts: true,
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
    allowedHosts: true,
  },
  build: {
    target: 'es2022',
    sourcemap: true,
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom'],
          supabase: ['@supabase/supabase-js'],
          icons: ['lucide-react'],
        },
      },
    },
  },
});
