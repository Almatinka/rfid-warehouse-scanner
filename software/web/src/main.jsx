import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import App from './App.jsx';
import './index.css';

// Демо-сборка (Vercel): сначала поднимаем сервер, mock-ERP и симулятор внутри вкладки
if (import.meta.env.VITE_DEMO) await import('./demo/backend.js');

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>
);
