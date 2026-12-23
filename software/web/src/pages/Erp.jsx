// ERP: подтянуть остатки, отправить результат инвентаризации, CSV, журнал обменов.
import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, ExternalLink, Send, Upload, RefreshCw, Check, X, ChevronDown, ArrowLeftRight } from 'lucide-react';
import { api, useApi, useSocket, fmtDateTime } from '../api.js';
import { Page, Panel, Section, Button, ButtonLink, ErrorText, EmptyState, List, Segmented, Skeleton } from '../components/ui.jsx';

const ACTIONS = {
  fetchStock: 'Получены остатки',
  sendInventory: 'Отправлена инвентаризация',
  sendMovement: 'Отправлен документ',
  webhook: 'Вебхук',
  import: 'Импорт CSV',
};
const ADAPTERS = { mock: 'Mock-ERP', file: 'Файлы CSV', '1c': '1С' };

export default function Erp() {
  const { data: info, reload: reloadInfo } = useApi('/erp');
  const { data: stock, reload: reloadStock } = useApi('/stock');
  const { data: log, setData: setLog } = useApi('/erp/log');
  const { data: sessions, reload: reloadSessions } = useApi('/sessions?limit=50');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [open, setOpen] = useState(null);

  // Новые записи журнала приходят по сокету — обмен виден в реальном времени.
  useSocket('erp:log', useCallback((row) => setLog((l) => [row, ...(l || [])]), [setLog]));

  const run = async (name, fn) => {
    setBusy(name);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy('');
      reloadStock();
      reloadInfo();
      reloadSessions();
    }
  };

  const lastInventory = sessions?.find((s) => s.mode === 'inventory' && s.status === 'finished' && !s.erp_doc);
  const erpUrl = `${location.protocol}//${location.hostname}:4100`;
  const diffs = stock?.filter((r) => r.erp_qty != null && r.erp_qty !== r.boxes).length ?? 0;

  async function importCsv(e) {
    const file = e.target.files[0];
    if (!file) return;
    const text = await file.text();
    run('csv', async () => {
      const res = await fetch('/api/erp/import-csv', { method: 'POST', headers: { 'Content-Type': 'text/csv' }, body: text });
      if (!res.ok) throw new Error((await res.json()).error);
    });
    e.target.value = '';
  }

  return (
    <Page title="Интеграция с ERP" subtitle={info?.lastSync ? `Остатки получены ${fmtDateTime(info.lastSync)}` : 'Остатки ещё не получали'}>
      <Section title="Адаптер">
        {info ? (
          <Segmented
            value={info.adapter}
            onChange={(a) => run('adapter', () => api.post('/erp/adapter', { name: a }))}
            options={info.adapters.map((a) => [a, ADAPTERS[a] || a])}
          />
        ) : (
          <div className="skeleton h-[52px] rounded-2xl" />
        )}
        <p className="text-[13px] text-muted mt-2 px-1">
          {info?.adapter === 'mock' && (
            <>
              Отдельный сервис со своей базой.{' '}
              {import.meta.env.VITE_DEMO ? (
                // В демо mock-ERP живёт в этой же вкладке: новая вкладка начала бы с пустыми данными
                <Link to="/mock-erp" className="text-accent inline-flex items-center gap-1 min-h-11 align-middle">
                  Открыть Mock-ERP <ExternalLink size={14} />
                </Link>
              ) : (
                <a href={erpUrl} target="_blank" rel="noreferrer" className="text-accent inline-flex items-center gap-1 min-h-11 align-middle">
                  Открыть Mock-ERP <ExternalLink size={14} />
                </a>
              )}
            </>
          )}
          {info?.adapter === 'file' && (
            <>
              Остатки из <span className="font-mono">server/data/erp-exchange/in/stock.csv</span>, результаты — в <span className="font-mono">…/out/</span>
            </>
          )}
          {info?.adapter === '1c' && (
            <>
              Заготовка. Нужны <span className="font-mono">ONEC_URL</span>, <span className="font-mono">ONEC_USER</span>,{' '}
              <span className="font-mono">ONEC_PASSWORD</span> — см. server/src/erp/onec.js
            </>
          )}
        </p>
      </Section>

      <div className="grid grid-cols-2 gap-2">
        <Button variant="secondary" icon={RefreshCw} disabled={!!busy} onClick={() => run('pull', () => api.post('/erp/pull'))}>
          {busy === 'pull' ? 'Получаем…' : 'Получить остатки'}
        </Button>
        <Button variant="accent" icon={Send} disabled={!!busy || !lastInventory} onClick={() => run('send', () => api.post(`/sessions/${lastInventory.id}/erp`))}>
          {busy === 'send' ? 'Отправляем…' : lastInventory ? <>Отправить <span className="font-mono">№{lastInventory.id}</span></> : 'Нечего отправлять'}
        </Button>
      </div>
      <ErrorText>{error}</ErrorText>

      <Section title={`ERP против нашей базы${diffs ? ` · расхождений ${diffs}` : ''}`}>
        {!stock ? (
          <Skeleton rows={3} />
        ) : (
          <Panel className="overflow-hidden">
            <div className="grid grid-cols-[1fr_3.5rem_3.5rem_3rem] gap-2 px-4 py-2.5 text-[12px] text-muted border-b border-line">
              <span>SKU</span>
              <span className="text-right">ERP</span>
              <span className="text-right">База</span>
              <span className="text-right">±</span>
            </div>
            <List>
              {stock.map((r) => {
                const diff = r.erp_qty == null ? null : r.boxes - r.erp_qty;
                return (
                  <div key={r.code} className="grid grid-cols-[1fr_3.5rem_3.5rem_3rem] gap-2 px-4 min-h-12 items-center">
                    <span className="font-mono text-[14px] font-medium">{r.code}</span>
                    <span className="text-right font-mono tabular-nums text-muted">{r.erp_qty ?? '—'}</span>
                    <span className="text-right font-mono tabular-nums">{r.boxes}</span>
                    <span className={`text-right font-mono tabular-nums ${diff ? 'text-bad font-medium' : 'text-ok'}`}>
                      {diff == null ? '' : diff ? (diff > 0 ? '+' + diff : diff) : <Check size={16} className="inline" />}
                    </span>
                  </div>
                );
              })}
            </List>
            <p className="text-[12px] text-muted px-4 py-3 border-t border-line">«База» — коробки со статусом «на складе» в нашей системе меток.</p>
          </Panel>
        )}
      </Section>

      <Section title="Обмен файлами CSV">
        <div className="grid grid-cols-2 gap-2">
          <label className="min-h-12 rounded-[14px] px-4 inline-flex items-center justify-center gap-2 font-medium bg-surface border border-line cursor-pointer active:translate-y-px active:scale-[0.985] transition">
            <Upload size={18} /> Импорт
            <input type="file" accept=".csv,text/csv" className="hidden" onChange={importCsv} />
          </label>
          <ButtonLink to="/api/erp/stock.csv" icon={Download}>
            Экспорт
          </ButtonLink>
        </div>
        <p className="text-[12px] text-muted mt-2 px-1">
          Формат: заголовок <span className="font-mono">sku;qty</span>, далее строки вида <span className="font-mono">TUSH-325;8</span>
        </p>
      </Section>

      <Section title="Журнал обменов">
        <Panel className="px-4">
          {!log?.length ? (
            <EmptyState icon={ArrowLeftRight} title="Обменов ещё не было" hint="Получите остатки или отправьте результат инвентаризации." />
          ) : (
            <List>
              {log.map((r, i) => (
                <div key={r.id} className="rise" style={{ '--i': i }}>
                  <button className="w-full text-left flex items-start gap-3 py-3 min-h-14" onClick={() => setOpen(open === r.id ? null : r.id)}>
                    <span className={`mt-0.5 w-6 h-6 rounded-full grid place-items-center shrink-0 ${r.ok ? 'bg-ok-wash text-ok' : 'bg-bad-wash text-bad'}`}>
                      {r.ok ? <Check size={14} /> : <X size={14} />}
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="flex justify-between gap-2 text-[14px]">
                        <span className="font-medium truncate">{ACTIONS[r.action] || r.action}</span>
                        <span className="text-[12px] text-muted font-mono shrink-0">{fmtDateTime(r.created_at)}</span>
                      </span>
                      <span className="block text-[12px] text-muted truncate">
                        {r.adapter} · {r.summary}
                      </span>
                    </span>
                    {(r.request || r.response) && (
                      <ChevronDown size={16} className={`mt-1 text-quiet transition-transform duration-300 ${open === r.id ? 'rotate-180' : ''}`} />
                    )}
                  </button>
                  {open === r.id && (
                    <pre className="mb-3 text-[11px] leading-relaxed font-mono bg-canvas rounded-xl p-3 overflow-x-auto max-h-64">
                      {r.request && `→ ${JSON.stringify(JSON.parse(r.request), null, 2)}\n`}
                      {r.response && `← ${JSON.stringify(JSON.parse(r.response), null, 2)}`}
                    </pre>
                  )}
                </div>
              ))}
            </List>
          )}
        </Panel>
      </Section>
    </Page>
  );
}
