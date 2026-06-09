import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 3000,
    proxy: {
      '/api/auth': {
        target: 'http://auth-service:3001',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/auth/, ''),
      },
      '/api/permissions': {
        target: 'http://permission-service:3002',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/permissions/, ''),
      },
      '/api/expenses': {
        target: 'http://expense-service:3003',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/expenses/, ''),
      },
      '/api/audit': {
        target: 'http://audit-service:3006',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/audit/, ''),
      },
    },
  },
});
