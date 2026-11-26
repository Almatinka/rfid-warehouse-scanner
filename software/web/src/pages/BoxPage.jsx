// Карточка коробки: SKU, партия, срок годности с FEFO-подсветкой, история сканирований.
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CalendarClock, ChevronRight, ScanLine, TriangleAlert, Truck, Tag } from 'lucide-react';
import { api, useApi, fmtDate, fmtDateTime, daysLeft } from '../api.js';
import { Page, Panel, Section, ConfirmButton, ButtonLink, ErrorText, MODES, Epc, List, EmptyState, Skeleton, Pill } from '../components/ui.jsx';

const STATUS = { in_stock: ['на складе', 'ok'], shipped: ['отгружена', 'neutral'], missing: ['не найдена при инвентаризации', 'bad'] };

export default function BoxPage() {
  const { epc } = useParams();
  const { data: box, error, reload } = useApi(`/boxes/${epc}`);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  if (error)
    return (
      <Page title="Коробка" back="/boxes">
        <ErrorText>{error}</ErrorText>
        <ButtonLink to="/bind" icon={Tag} className="w-full">
          Привязать эту метку
        </ButtonLink>
      </Page>
    );
  if (!box)
    return (
      <Page title="Коробка" back="/boxes">
        <Skeleton rows={4} />
      </Page>
    );

  const d = daysLeft(box.expires_at);
  const banner = {
    expired: ['bg-bad-wash text-bad', TriangleAlert, `Просрочено ${-d} дн назад`, 'Не отгружать клиенту — списать'],
    soon: ['bg-warn-wash text-warn', CalendarClock, `Истекает через ${d} дн`, 'Отгрузить в первую очередь'],
    ok: ['bg-ok-wash text-ok', CalendarClock, `Годен ещё ${d} дн`, 'Срок в порядке'],
  }[box.fefo];
  const [statusText, statusTone] = STATUS[box.status] || [box.status, 'neutral'];

  async function issue() {
    setBusy(true);
    try {
      await api.post(`/boxes/${box.epc}/issue`);
      reload();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  const rows = [
    ['Товар', box.product_name],
    ['Вложение', box.pack],
    ['Партия', <span className="font-mono">{box.batch}</span>],
    ['Произведено', <span className="font-mono">{fmtDate(box.produced_at)}</span>],
    ['Годен до', <span className="font-mono font-medium">{fmtDate(box.expires_at)}</span>],
    ['Место', box.location || '—'],
  ];

  return (
    <Page title={box.sku_code} subtitle={box.sku_name} back={box.sku_id ? `/sku/${box.sku_id}` : '/boxes'} action={<Pill tone={statusTone}>{statusText}</Pill>}>
      {banner && (
        <div className={`flex items-center gap-3 rounded-[20px] p-4 ${banner[0]}`}>
          {(() => {
            const Icon = banner[1];
            return <Icon size={24} strokeWidth={1.9} className="shrink-0" />;
          })()}
          <div>
            <div className="font-semibold">{banner[2]}</div>
            <div className="text-[13px] opacity-80">{banner[3]}</div>
          </div>
        </div>
      )}

      <Panel className="px-4">
        <dl className="divide-y divide-line">
          {rows.map(([k, v]) => (
            <div key={k} className="grid grid-cols-[8rem_1fr] gap-3 py-3 text-[14px]">
              <dt className="text-muted">{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
          <div className="py-3">
            <dt className="text-[13px] text-muted mb-1">EPC</dt>
            <dd>
              <Epc value={box.epc} className="text-[14px]" />
            </dd>
          </div>
        </dl>
      </Panel>

      {box.earlier?.length > 0 && box.status === 'in_stock' && (
        <Section title="FEFO: эти коробки того же SKU истекают раньше">
          <Panel className="px-4">
            <List>
              {box.earlier.map((b) => (
                <Link key={b.epc} to={`/box/${b.epc}`} className="flex items-center gap-3 min-h-14 py-2">
                  <span className="flex-1 min-w-0">
                    <span className="block font-mono text-[14px]">{b.batch}</span>
                    <span className="block text-[12px] text-muted">{b.location}</span>
                  </span>
                  <span className="font-mono text-[13px] text-warn">{fmtDate(b.expires_at)}</span>
                  <ChevronRight size={18} className="text-quiet" />
                </Link>
              ))}
            </List>
          </Panel>
        </Section>
      )}

      <Section title="История сканирований">
        <Panel className="px-4">
          {box.history.length === 0 ? (
            <EmptyState icon={ScanLine} title="Ещё не сканировалась" />
          ) : (
            <List>
              {box.history.map((h, i) => {
                const m = MODES[h.mode];
                return (
                  <Link key={h.session_id} to={`/session/${h.session_id}/report`} className="rise flex items-center gap-3 min-h-14 py-2" style={{ '--i': i }}>
                    <m.icon size={18} strokeWidth={1.9} className="text-muted" />
                    <span className="flex-1 text-[14px]">
                      {m.title} <span className="font-mono text-muted">№{h.session_id}</span>
                    </span>
                    <span className="text-right">
                      <span className="block text-[12px] text-muted">{fmtDateTime(h.last_seen)}</span>
                      <span className="block font-mono text-[12px] text-quiet">{h.max_rssi ?? '—'} dBm</span>
                    </span>
                  </Link>
                );
              })}
            </List>
          )}
        </Panel>
      </Section>

      {box.status === 'in_stock' && (
        <ConfirmButton variant="secondary" icon={Truck} className="w-full" disabled={busy} confirmText="Списать и отправить в ERP" onConfirm={issue}>
          Расход (отгрузка)
        </ConfirmButton>
      )}
      <ErrorText>{err}</ErrorText>
    </Page>
  );
}
