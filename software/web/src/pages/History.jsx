// История: журнал движений и сессии сканирования, сгруппированные по дням.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { History as HistoryIcon, ChevronRight } from 'lucide-react';
import { useApi, useStockEvents, fmtDate } from '../api.js';
import { Page, Panel, Section, EmptyState, List, MODES, Segmented, LiveDot, Pill, Skeleton, ButtonLink } from '../components/ui.jsx';
import { MovementRow } from '../components/stock.jsx';

const time = (s) => new Date(s).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });

// Соседние записи одного дня — в одну группу.
function byDay(rows, dateOf) {
  const groups = [];
  for (const r of rows || []) {
    const day = fmtDate(dateOf(r));
    if (groups.at(-1)?.day !== day) groups.push({ day, items: [] });
    groups.at(-1).items.push(r);
  }
  return groups;
}
const dayTitle = (day) => (day === fmtDate(new Date().toISOString()) ? 'Сегодня' : day);

export default function History() {
  const [tab, setTab] = useState('moves');
  return (
    <Page title="История" back="/more">
      <Segmented value={tab} onChange={setTab} options={[['moves', 'Движение коробок'], ['sessions', 'Сканирования']]} />
      {tab === 'moves' ? <Movements /> : <Sessions />}
    </Page>
  );
}

function Movements() {
  const { data, reload } = useApi('/movements?limit=200');
  useStockEvents(reload);
  if (!data) return <Skeleton rows={6} />;
  if (!data.length)
    return (
      <Panel>
        <EmptyState icon={HistoryIcon} title="Движений ещё не было" hint="Они появятся после первого прихода." />
      </Panel>
    );
  return (
    <>
      {byDay(data, (m) => m.at).map((g) => (
        <Section key={g.day} title={dayTitle(g.day)}>
          <Panel className="px-4">
            <List>{g.items.map((m, i) => <MovementRow key={m.id} m={m} showSku index={i} />)}</List>
          </Panel>
        </Section>
      ))}
      {data.length === 200 && <p className="text-[13px] text-muted text-center">Показаны последние 200 движений</p>}
    </>
  );
}

function Sessions() {
  const { data } = useApi('/sessions?limit=100');

  const groups = byDay(data, (x) => x.started_at);

  return (
    <>
      {!data && <Skeleton rows={6} />}
      {data?.length === 0 && (
        <Panel>
          <EmptyState icon={HistoryIcon} title="Сессий ещё не было" hint="Начните инвентаризацию или подсчёт на вкладке «Сканер»." action={<ButtonLink to="/scan">К сканеру</ButtonLink>} />
        </Panel>
      )}
      {groups.map((g) => (
        <Section key={g.day} title={dayTitle(g.day)}>
          <Panel className="px-4">
            <List>
              {g.items.map((s, i) => {
                const m = MODES[s.mode];
                return (
                  <Link
                    key={s.id}
                    to={s.document_id ? `/documents/${s.document_id}` : s.status === 'active' ? `/session/${s.id}` : `/session/${s.id}/report`}
                    className="rise flex items-center gap-3 min-h-16 py-2"
                    style={{ '--i': i }}
                  >
                    <div className="w-10 h-10 rounded-xl bg-zinc-100 grid place-items-center shrink-0">
                      <m.icon size={19} strokeWidth={1.9} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-[14px] font-medium truncate">
                        {m.title} <span className="font-mono text-muted">№{s.id}</span>
                        {s.target_sku_code && <span className="font-mono text-muted"> · {s.target_sku_code}</span>}
                      </div>
                      <div className="text-[12px] text-muted truncate">
                        <span className="font-mono">{time(s.started_at)}</span> · {s.device_id}
                        {s.erp_doc && (
                          <>
                            {' '}
                            · ERP <span className="font-mono text-ok">{s.erp_doc}</span>
                          </>
                        )}
                      </div>
                    </div>
                    {s.status === 'active' ? (
                      <Pill tone="accent">
                        <LiveDot tone="accent" /> идёт
                      </Pill>
                    ) : (
                      <span className="font-mono text-[15px] tabular-nums">{s.unique_tags}</span>
                    )}
                    <ChevronRight size={18} className="text-quiet" />
                  </Link>
                );
              })}
            </List>
          </Panel>
        </Section>
      ))}
    </>
  );
}
