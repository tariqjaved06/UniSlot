import { defineConfig } from 'vite';

// During development the FastAPI backend (port 8000 by default) serves /api and the API docs.
const api = process.env.TIMETABLE_API_TARGET || 'http://127.0.0.1:8000';

export default defineConfig({
  esbuild: { jsx: 'automatic' },
  server: {
    proxy: { '/api': api, '/docs': api, '/openapi.json': api },
  },
});
