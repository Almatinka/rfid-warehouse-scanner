// История сессий сканирования, сгруппированная по дням.
import { Link } from 'react-router-dom';
import { History as HistoryIcon, ChevronRight } from 'lucide-react';
import { useApi, fmtDate } from '../api.js';
import { Page, Panel, Section, EmptyState, List, MODES, LiveDot, Pill, Skeleton, ButtonLink } from '../components/ui.jsx';

const time = (s) => new Date(s).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });

export default function History() {
  const { data } = useApi('/sessions?limit=100');

  // Группируем по дате начала.
  const groups = [];
  for (const s of data || []) {
    const day = fmtDate(s.started_at);
    if (groups.at(-1)?.day !== day) groups.push({ day, items: [] });
    groups.at(-1).items.push(s);
  }
  const today = fmtDate(new Date().toISOString());

  return (
    <Page title="История" subtitle={data ? `${data.length} сессий` : ' '}>
      {!data && <Skeleton rows={6} />}
      {data?.length === 0 && (
        <Panel>
          <EmptyState icon={HistoryIcon} title="Сессий ещё не было" hint="Начните инвентаризацию или подсчёт на вкладке «Сканер»." action={<ButtonLink to="/">К сканеру</ButtonLink>} />
        </Panel>
      )}
      {groups.map((g) => (
        <Section key={g.day} title={g.day === today ? 'Сегодня' : g.day}>
          <Panel className="px-4">
            <List>
              {g.items.map((s, i) => {
                const m = MODES[s.mode];
                return (
                  <Link
                    key={s.id}
                    to={s.status === 'active' ? `/session/${s.id}` : `/session/${s.id}/report`}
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
    </Page>
  );
}
