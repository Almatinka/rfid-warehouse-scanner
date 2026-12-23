import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// В режиме разработки Vite проксирует API и Socket.IO на сервер (по умолчанию :3300, как в server/src/config.js).
// host: true — чтобы открыть веб с телефона по IP ноутбука в той же Wi-Fi сети.
const server = `http://localhost:${process.env.PORT || 3300}`;

// Демо-режим (vite build --mode demo, для Vercel): сервер, mock-ERP и симулятор собираются в бандл
// и работают в браузере. Node-зависимости серверного кода подменяются на заглушки из src/demo/shims.
const shim = (f) => fileURLToPath(new URL(`./src/demo/shims/${f}`, import.meta.url));
const demoAliases = {
  'better-sqlite3': shim('sqlite.js'),
  express: shim('express.js'),
  mqtt: shim('mqtt.js'),
  'socket.io-client': shim('socket-io-client.js'),
  'node:fs': shim('node-fs.js'),
  'node:path': shim('node-path.js'),
  'node:url': shim('node-url.js'),
  'node:readline': shim('node-readline.js'),
};

export default defineConfig(({ mode }) => {
  const demo = mode === 'demo';
  return {
    // Метка в index.html: по ней сервер на ноутбуке отличает сборку с симулятором от обычной.
    plugins: [react(), tailwindcss(), demo && { name: 'demo-mark', transformIndexHtml: () => [{ tag: 'meta', attrs: { name: 'rfid-demo', content: '1' }, injectTo: 'head' }] }],
    resolve: demo ? { alias: demoAliases } : {},
    build: demo ? { target: 'es2022' } : {},
    server: {
      host: true,
      port: 5173,
      fs: { allow: ['..'] },
      proxy: demo
        ? undefined
        : {
            '/api': server,
            '/socket.io': { target: server, ws: true },
          },
    },
  };
});
