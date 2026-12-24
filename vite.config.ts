import { defineConfig, Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { handleBrowse } from './server/egress';

// Development: serves the same reader egress as the Vercel function at /api/browse.
function browseApi(): Plugin {
  return {
    name: 'astra-browse-api',
    configureServer(server) {
      server.middlewares.use('/api/browse', (req, res) => {
        void handleBrowse(req as any, res as any);
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), browseApi()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    // Preview hosts (e.g. *.e2b.app) must be accepted by the dev server.
    allowedHosts: ['.e2b.app', 'localhost'],
  },
});
