// Демо-режим: плашка «это демо» и страница mock-ERP (в демо она живёт в той же вкладке).
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, RotateCcw } from 'lucide-react';

export function DemoBanner() {
  // Без импорта backend.js: этот файл попадает и в обычную сборку, где серверного кода быть не должно
  const reset = () => {
    try {
      for (const key of Object.keys(localStorage)) if (key.startsWith('demo:')) localStorage.removeItem(key);
    } catch {
      /* нет доступа к хранилищу */
    }
    location.href = '/';
  };
  return (
    <div className="bg-ink text-white text-[13px] px-4 py-2 flex items-center gap-3 flex-wrap">
      <span className="flex-1 min-w-[220px]">
        Здесь метки считает симулятор, данные выдуманные. Настоящий сканер работает с сайтом на ноутбуке:{' '}
        <a href="http://localhost:5173" className="underline underline-offset-2">открыть живой показ</a>
      </span>
      <button onClick={reset} className="inline-flex items-center gap-1.5 min-h-9 px-3 rounded-lg bg-white/10 hover:bg-white/20">
        <RotateCcw size={14} /> Сбросить данные
      </button>
    </div>
  );
}

const MOCK_ERP = 'http://localhost:4100/';

export function MockErpPage() {
  const [html, setHtml] = useState('');
  useEffect(() => {
    const load = () =>
      fetch(MOCK_ERP)
        .then((r) => r.text())
        .then((t) => setHtml(t.replace(/<meta http-equiv="refresh"[^>]*>/, '')));
    load();
    const timer = setInterval(load, 3000); // как оригинальная страница: обновление раз в 3 секунды
    return () => clearInterval(timer);
  }, []);
  return (
    <div className="min-h-[100dvh] flex flex-col">
      <div className="px-4 py-3 border-b border-line bg-surface">
        <Link to="/erp" className="inline-flex items-center gap-2 min-h-11 text-accent">
          <ArrowLeft size={18} /> Назад к странице ERP
        </Link>
      </div>
      <iframe title="Mock-ERP" srcDoc={html} className="flex-1 w-full min-h-[80dvh] border-0 bg-white" />
    </div>
  );
}

// Скачивание CSV из перехваченного /api — в демо обычная ссылка не работает (статичный хостинг)
export async function downloadFromApi(url) {
  const res = await fetch(url);
  const blob = await res.blob();
  const name = (res.headers.get('content-disposition') || '').match(/filename="([^"]+)"/)?.[1] || 'export.csv';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
