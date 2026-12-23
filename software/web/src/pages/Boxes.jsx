// Коробки по сроку годности (FEFO): что отгружать первым, что уже просрочено.
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search, PackageSearch } from 'lucide-react';
import { useApi, useStockEvents } from '../api.js';
import { Page, Panel, TagRow, List, EmptyState, Metric, Segmented, Skeleton } from '../components/ui.jsx';

export default function Boxes() {
  const [params] = useSearchParams();
  const [fefo, setFefo] = useState(params.get('fefo') || '');
  const [q, setQ] = useState(params.get('q') || '');
  const { data: all, reload } = useApi('/boxes');
  useStockEvents(reload);

  const count = (f) => (all || []).filter((b) => b.fefo === f).length;
  const boxes = (all || [])
    .filter((b) => !fefo || b.fefo === fefo)
    .filter((b) => !q || `${b.epc} ${b.sku_code} ${b.sku_name} ${b.batch} ${b.location}`.toLowerCase().includes(q.toLowerCase()));

  return (
    <Page title="Сроки годности" subtitle="FEFO: первым уходит то, что раньше истекает">
      <div className="grid grid-cols-[1.25fr_1fr] gap-3">
        <Metric big label="коробок на складе" value={all?.length ?? '–'} className="row-span-2" />
        <Metric label="≤ 30 дней" value={count('soon')} tone={count('soon') ? 'warn' : 'neutral'} />
        <Metric label="просрочено" value={count('expired')} tone={count('expired') ? 'bad' : 'neutral'} />
      </div>

      <label className="relative block">
        <Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-quiet" />
        <input
          className="w-full min-h-12 rounded-[14px] border border-line bg-surface pl-10 pr-3.5 outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 placeholder:text-quiet"
          placeholder="Артикул, партия, место или EPC"
          aria-label="Поиск"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </label>

      <Segmented
        value={fefo}
        onChange={setFefo}
        options={[
          ['', 'Все', all?.length],
          ['soon', 'Истекают', count('soon')],
          ['expired', 'Просрочено', count('expired')],
        ]}
      />

      {!all ? (
        <Skeleton rows={6} />
      ) : (
        <Panel className="px-4">
          {boxes.length ? (
            <List>
              {boxes.map((b, i) => (
                <TagRow key={b.epc} index={i} tag={{ ...b, box_id: b.id }} />
              ))}
            </List>
          ) : (
            <EmptyState icon={PackageSearch} title="Ничего не найдено" hint="Измените поиск или фильтр." />
          )}
        </Panel>
      )}
    </Page>
  );
}
