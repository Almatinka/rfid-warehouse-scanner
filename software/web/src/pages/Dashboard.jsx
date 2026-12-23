// Склад: что есть, что пришло и ушло, на что обратить внимание.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarClock, ChevronRight, ClipboardList, FileText, PackagePlus, TrendingDown, TriangleAlert, Truck } from 'lucide-react';
import { useApi, useStockEvents, boxesText, plural } from '../api.js';
import { Page, Panel, Section, ButtonLink, EmptyState, ErrorText, List, Pill, Progress, Skeleton } from '../components/ui.jsx';
import { DocRow } from '../components/stock.jsx';

export default function Dashboard() {
  const { data, error, reload } = useApi('/dashboard');
  const { data: docs, reload: reloadDocs } = useApi('/documents?limit=6');
  useStockEvents(reload);
  useStockEvents(reloadDocs);

  if (!data)
    return (
      <Page title="Склад" wide>
        {error ? <ErrorText>{error}</ErrorText> : <Skeleton rows={5} />}
      </Page>
    );

  const attention = [
    data.expired && { to: '/boxes?fefo=expired', icon: TriangleAlert, tone: 'text-bad', title: `Просрочено: ${boxesText(data.expired)}`, hint: 'Отгружать нельзя, нужно списать' },
    data.soon && { to: '/boxes?fefo=soon', icon: CalendarClock, tone: 'text-warn', title: `Истекает за 30 дней: ${boxesText(data.soon)}`, hint: 'Отгрузить в первую очередь' },
    data.low.length && { to: '/catalog?show=low', icon: TrendingDown, tone: 'text-warn', title: `Ниже минимума: ${data.low.length} SKU`, hint: data.low.slice(0, 3).map((k) => `${k.code} ${k.boxes}/${k.min_qty}`).join(', ') },
    data.drafts && { to: '/documents?status=draft', icon: ClipboardList, tone: 'text-accent', title: `Не проведено: ${data.drafts} ${plural(data.drafts, 'документ', 'документа', 'документов')}`, hint: 'Черновики не меняют остаток' },
  ].filter(Boolean);

  return (
    <Page title="Склад" subtitle="Остатки и движение товара" wide action={data.live ? <Pill tone="ok">живой показ</Pill> : data.synthetic && <Pill>демо-данные</Pill>}>
      <div className="grid gap-5 lg:grid-cols-[1.25fr_1fr]">
        <Panel className="p-5 flex flex-col">
          <div className="text-[13px] text-muted">Сейчас на складе</div>
          <div className="flex items-baseline gap-3 mt-1">
            <span className="font-mono tabular-nums text-[clamp(52px,14vw,72px)] leading-none font-medium tracking-[-0.04em]">{data.boxes}</span>
            <span className="text-muted">{plural(data.boxes, 'коробка', 'коробки', 'коробок')}, {data.skus} SKU</span>
          </div>
          <div className="grid grid-cols-2 gap-2 mt-auto pt-5">
            <ButtonLink to="/documents/new?type=receipt" variant="accent" icon={PackagePlus}>
              Принять
            </ButtonLink>
            <ButtonLink to="/documents/new?type=shipment" variant="primary" icon={Truck}>
              Отгрузить
            </ButtonLink>
          </div>
        </Panel>

        <Panel className="px-4">
          {attention.length ? (
            <List>
              {attention.map((a, i) => (
                <Link key={a.to} to={a.to} className="rise flex items-center gap-3 min-h-16 py-2 -mx-4 px-4 hover:bg-zinc-50 first:rounded-t-[20px] last:rounded-b-[20px]" style={{ '--i': i }}>
                  <a.icon size={20} className={`${a.tone} shrink-0`} />
                  <span className="flex-1 min-w-0">
                    <span className="block text-[14px] font-medium">{a.title}</span>
                    <span className="block text-[12px] text-muted truncate">{a.hint}</span>
                  </span>
                  <ChevronRight size={18} className="text-quiet" />
                </Link>
              ))}
            </List>
          ) : (
            <EmptyState icon={ClipboardList} title="Всё в порядке" hint="Нет просрочки, нехватки и незакрытых документов." />
          )}
        </Panel>

        <FlowChart days={data.days} />
        <Locations rows={data.locations} noLocation={data.noLocation} />
      </div>

      <Section title="Последние документы" aside={<Link to="/documents" className="text-[13px] text-accent min-h-11 inline-flex items-center">Все</Link>}>
        <Panel className="px-4">
          {docs?.length === 0 && <EmptyState icon={FileText} title="Документов ещё нет" hint="Оформите первый приход: метки можно собрать сканером." />}
          <List>{docs?.map((d, i) => <DocRow key={d.id} doc={d} index={i} />)}</List>
        </Panel>
      </Section>
    </Page>
  );
}

const dayLabel = (iso) => `${iso.slice(8)}.${iso.slice(5, 7)}`;

// Приход вверх от оси, расход вниз: направление читается и без цвета.
function FlowChart({ days }) {
  const [active, setActive] = useState(null);
  const max = Math.max(1, ...days.flatMap((d) => [d.in, d.out]));
  const total = (k) => days.reduce((a, d) => a + d[k], 0);
  const empty = !total('in') && !total('out');
  const shown = active == null ? null : days[active];
  const bar = 'w-full max-w-5 mx-auto transition-opacity';
  return (
    <Panel className="p-5 flex flex-col">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[13px] font-medium text-muted">Движение за 14 дней, коробок</h2>
        {shown && <span className="font-mono text-[12px] text-muted">{dayLabel(shown.date)}</span>}
      </div>
      <div className="flex gap-5 mt-2 text-[14px]" aria-live="polite">
        <span className="flex items-center gap-2">
          <i className="w-2.5 h-2.5 rounded-[3px] bg-accent" /> Пришло <b className="font-mono font-medium tabular-nums">{shown ? shown.in : total('in')}</b>
        </span>
        <span className="flex items-center gap-2">
          <i className="w-2.5 h-2.5 rounded-[3px] bg-quiet" /> Ушло <b className="font-mono font-medium tabular-nums">{shown ? shown.out : total('out')}</b>
        </span>
      </div>
      {empty && <p className="text-[14px] text-muted mt-3">Приходов и отгрузок за этот период не было.</p>}
      <div className="grid grid-flow-col auto-cols-fr mt-4 flex-1" onPointerLeave={() => setActive(null)}>
        {days.map((d, i) => (
          <button
            key={d.date}
            type="button"
            aria-label={`${dayLabel(d.date)}: пришло ${d.in}, ушло ${d.out}`}
            className="flex flex-col px-[1px] rounded-lg outline-none focus-visible:bg-zinc-100"
            onPointerEnter={() => setActive(i)}
            onFocus={() => setActive(i)}
            onBlur={() => setActive(null)}
          >
            <span className="flex flex-1 min-h-20 items-end border-b border-zinc-300">
              <span className={`${bar} bg-accent rounded-t-[4px] ${active != null && active !== i ? 'opacity-40' : ''}`} style={{ height: `${(d.in / max) * 100}%` }} />
            </span>
            <span className="flex flex-1 min-h-20 items-start">
              <span className={`${bar} bg-quiet rounded-b-[4px] ${active != null && active !== i ? 'opacity-40' : ''}`} style={{ height: `${(d.out / max) * 100}%` }} />
            </span>
          </button>
        ))}
      </div>
      <div className="flex justify-between font-mono text-[11px] text-muted mt-1">
        <span>{dayLabel(days[0].date)}</span>
        <span>сегодня</span>
      </div>
    </Panel>
  );
}

function Locations({ rows, noLocation }) {
  return (
    <Panel className="p-5">
      <h2 className="text-[13px] font-medium text-muted mb-3">Места хранения</h2>
      {rows.length === 0 && <p className="text-[14px] text-muted">Место появится здесь, когда вы укажете его в приходе.</p>}
      <div className="grid grid-cols-2 gap-x-5 gap-y-1">
        {rows.map((l) => (
          <Link key={l.name} to={`/boxes?q=${encodeURIComponent(l.name)}`} className="block py-2 min-h-11 rounded-lg hover:bg-zinc-50">
            <span className="flex justify-between gap-2 text-[13px]">
              <span className="truncate">{l.name}</span>
              <span className="font-mono tabular-nums shrink-0">
                {l.boxes}
                <span className="text-muted">/{l.capacity}</span>
              </span>
            </span>
            <Progress value={l.boxes / l.capacity} tone={l.boxes > l.capacity ? 'bad' : 'accent'} className="mt-1.5" />
          </Link>
        ))}
      </div>
      {noLocation > 0 && <p className="text-[13px] text-warn mt-3">Без места: {boxesText(noLocation)}</p>}
    </Panel>
  );
}
