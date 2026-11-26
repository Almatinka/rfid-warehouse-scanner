import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// В режиме разработки Vite проксирует API и Socket.IO на сервер (по умолчанию :3300, как в server/src/config.js).
// host: true — чтобы открыть веб с телефона по IP ноутбука в той же Wi-Fi сети.
const server = `http://localhost:${process.env.PORT || 3300}`;

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: true,
    port: 5173,
    proxy: {
      '/api': server,
      '/socket.io': { target: server, ws: true },
    },
  },
});
