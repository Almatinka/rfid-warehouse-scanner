// Каталог: поиск по товарам и SKU, создание, импорт из CSV.
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronRight, PackageSearch, Plus, Search, Upload, X } from 'lucide-react';
import { api, useApi, useStockEvents, plural } from '../api.js';
import { Page, Panel, Section, Button, EmptyState, ErrorText, List, Pill, Segmented, Skeleton, inputClass } from '../components/ui.jsx';
import SkuForm from '../components/SkuForm.jsx';

const FILTERS = {
  all: (s) => !s.archived,
  low: (s) => !s.archived && s.low,
  expiry: (s) => !s.archived && (s.fefo === 'expired' || s.fefo === 'soon'),
  archive: (s) => s.archived,
};

export default function Catalog() {
  const { data: skus, error: loadError, reload } = useApi('/skus?archived=1');
  useStockEvents(reload);
  const [params, setParams] = useSearchParams();
  const show = FILTERS[params.get('show')] ? params.get('show') : 'all';
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const count = (k) => skus?.filter(FILTERS[k]).length;
  const rows = (skus || [])
    .filter(FILTERS[show])
    .filter((s) => `${s.code} ${s.name} ${s.product_name} ${s.category}`.toLowerCase().includes(q.trim().toLowerCase()));
  const groups = Map.groupBy ? Map.groupBy(rows, (s) => s.category || 'Без категории') : rows.reduce((m, s) => m.set(s.category || 'Без категории', [...(m.get(s.category || 'Без категории') || []), s]), new Map());

  async function importCsv(e) {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setMessage('');
    try {
      const r = await api.post('/skus/import', { csv: await file.text() });
      setMessage(`Создано ${r.created}, обновлено ${r.updated}`);
      reload();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <Page
      title="Каталог"
      subtitle={skus ? `${count('all')} SKU` : ' '}
      wide
      action={
        <Button className="!min-h-11 !px-3 text-[14px]" icon={adding ? X : Plus} onClick={() => setAdding(!adding)}>
          {adding ? 'Закрыть' : 'Добавить'}
        </Button>
      }
    >
      {adding && <SkuForm onCancel={() => setAdding(false)} onDone={() => (setAdding(false), reload())} />}
      <div className="grid grid-cols-[1fr_auto] gap-2">
        <label className="relative block">
          <Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-quiet" />
          <input className={`${inputClass} pl-10`} aria-label="Поиск" placeholder="Артикул или название" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <label className="min-h-12 rounded-[14px] px-4 inline-flex items-center gap-2 font-medium bg-surface border border-line cursor-pointer hover:border-zinc-300" title="Колонки: sku;name;product;category;pack;min_qty;shelf_life_days">
          <Upload size={18} /> CSV
          <input type="file" accept=".csv,text/csv" className="sr-only" onChange={importCsv} />
        </label>
      </div>
      {message && <p role="status" className="rounded-2xl bg-ok-wash text-ok text-[14px] p-3">{message}</p>}
      <ErrorText>{error || loadError}</ErrorText>
      <Segmented
        value={show}
        onChange={(k) => setParams(k === 'all' ? {} : { show: k }, { replace: true })}
        options={[['all', 'Все', count('all')], ['low', 'Мало', count('low')], ['expiry', 'Сроки', count('expiry')], ['archive', 'Архив', count('archive')]]}
      />
      {!skus && !loadError && <Skeleton rows={6} />}
      {skus && rows.length === 0 && (
        <Panel>
          <EmptyState icon={PackageSearch} title="Ничего не найдено" hint="Измените поиск или фильтр." />
        </Panel>
      )}
      <div className="lg:columns-2 lg:gap-5">
        {[...groups].map(([category, list]) => (
          <Section key={category} title={`${category} · ${list.length}`} className="mb-5 break-inside-avoid">
            <Panel className="px-4">
              <List>
                {list.map((k) => (
                  <Link key={k.id} to={`/sku/${k.id}`} className="flex items-center gap-3 min-h-16 py-2 -mx-4 px-4 hover:bg-zinc-50 active:bg-zinc-50 first:rounded-t-[20px] last:rounded-b-[20px]">
                    <span className="flex-1 min-w-0">
                      <span className="block font-mono font-medium text-[14px]">{k.code}</span>
                      <span className="block text-[12px] text-muted truncate">{[k.name, k.pack].filter(Boolean).join(' · ')}</span>
                    </span>
                    {k.fefo === 'expired' ? <Pill tone="bad">просрочка</Pill> : k.fefo === 'soon' ? <Pill tone="warn">срок</Pill> : null}
                    {k.low && !k.archived && <Pill tone="warn">мало</Pill>}
                    <span className="font-mono text-[18px] tabular-nums" title={plural(k.boxes, 'коробка', 'коробки', 'коробок')}>{k.boxes}</span>
                    <ChevronRight size={18} className="text-quiet" />
                  </Link>
                ))}
              </List>
            </Panel>
          </Section>
        ))}
      </div>
    </Page>
  );
}
