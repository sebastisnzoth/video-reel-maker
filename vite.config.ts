import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import agnesVideosHandler from './api/agnes/videos';
import authHandler from './api/auth';
import mediaHandler from './api/media';
import projectsHandler from './api/projects';

function localApiDevPlugin(): Plugin {
  return {
    name: 'reelforge-local-api',
    configureServer(server) {
      server.middlewares.use('/api/agnes/videos', (req, res) => {
        void agnesVideosHandler(req, res);
      });
      server.middlewares.use('/api/auth', (req, res) => {
        void authHandler(req, res);
      });
      server.middlewares.use('/api/projects', (req, res) => {
        void projectsHandler(req, res);
      });
      server.middlewares.use('/api/media', (req, res) => {
        void mediaHandler(req, res);
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), localApiDevPlugin()],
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
          icons: ['lucide-react'],
        },
      },
    },
  },
});
