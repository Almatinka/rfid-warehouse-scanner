// Карточка коробки: SKU, партия, срок годности с FEFO-подсветкой, история сканирований.
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowRightLeft, CalendarClock, ChevronRight, PackageX, ScanLine, TriangleAlert, Truck, Tag } from 'lucide-react';
import { api, useApi, useStockEvents, fmtDate, fmtDateTime, daysLeft } from '../api.js';
import { Page, Panel, Section, Button, ConfirmButton, ButtonLink, Field, inputClass, ErrorText, MODES, Epc, List, EmptyState, Skeleton, Pill } from '../components/ui.jsx';
import { LocationInput, MovementRow } from '../components/stock.jsx';

const STATUS = { in_stock: ['на складе', 'ok'], shipped: ['отгружена', 'neutral'], written_off: ['списана', 'neutral'], missing: ['не найдена', 'bad'] };

export default function BoxPage() {
  const { epc } = useParams();
  const { data: box, error, reload } = useApi(`/boxes/${epc}`);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [form, setForm] = useState(null); // 'move' | 'writeoff'
  const [value, setValue] = useState('');
  useStockEvents(reload);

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
  }[box.status === 'in_stock' && box.fefo]; // о сроке ушедшей коробки предупреждать поздно
  const [statusText, statusTone] = STATUS[box.status] || [box.status, 'neutral'];

  // issue | move | writeoff — каждое действие оформляется отдельным документом
  async function act(action, body) {
    setBusy(true);
    setErr('');
    try {
      await api.post(`/boxes/${box.epc}/${action}`, body);
      setForm(null);
      reload();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  const openForm = (name, initial) => (setForm(form === name ? null : name), setValue(initial));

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

      {box.status === 'in_stock' && (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" icon={ArrowRightLeft} aria-expanded={form === 'move'} onClick={() => openForm('move', '')}>
              Переместить
            </Button>
            <Button variant="secondary" icon={PackageX} aria-expanded={form === 'writeoff'} onClick={() => openForm('writeoff', box.fefo === 'expired' ? 'Истёк срок годности' : '')}>
              Списать
            </Button>
          </div>
          {form && (
            <Panel className="p-4 space-y-3 rise">
              <Field label={form === 'move' ? 'Новое место' : 'Причина списания'}>
                {form === 'move' ? <LocationInput value={value} onChange={setValue} /> : <input className={inputClass} value={value} onChange={(e) => setValue(e.target.value)} placeholder="Повреждена упаковка" />}
              </Field>
              <ConfirmButton
                className="w-full"
                disabled={busy || !value.trim()}
                confirmText={form === 'move' ? 'Да, переместить' : 'Да, списать'}
                onConfirm={() => act(form, form === 'move' ? { location: value } : { reason: value })}
              >
                {form === 'move' ? 'Переместить' : 'Списать коробку'}
              </ConfirmButton>
            </Panel>
          )}
          {box.fefo !== 'expired' && (
            <ConfirmButton variant="primary" icon={Truck} className="w-full" disabled={busy} confirmText="Да, отгрузить" onConfirm={() => act('issue')}>
              Отгрузить эту коробку
            </ConfirmButton>
          )}
        </div>
      )}
      <ErrorText>{err}</ErrorText>

      <Section title="Движение">
        <Panel className="px-4">
          <List>{box.movements.map((m, i) => <MovementRow key={m.id} m={m} index={i} />)}</List>
        </Panel>
      </Section>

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

    </Page>
  );
}
