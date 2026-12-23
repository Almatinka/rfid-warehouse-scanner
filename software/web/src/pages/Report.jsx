// Отчёт по сессии. Инвентаризация — сверка с ERP. Остальные режимы — подсчёт «что и сколько».
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Check, ChevronDown, Download, Send, Truck, TriangleAlert, Tag, PackageCheck } from 'lucide-react';
import { api, useApi, fmtDateTime } from '../api.js';
import {
  Page, Panel, Section, Button, ButtonLink, ConfirmButton, Metric, TagRow, List, EmptyState, Segmented, Pill,
  MODES, ErrorText, Skeleton,
} from '../components/ui.jsx';

export default function Report() {
  const { id } = useParams();
  const { data, error, reload } = useApi(`/sessions/${id}/report`);
  if (error)
    return (
      <Page title="Отчёт" back="/history">
        <ErrorText>{error}</ErrorText>
      </Page>
    );
  if (!data)
    return (
      <Page title="Отчёт" back="/history">
        <Skeleton rows={5} />
      </Page>
    );

  const s = data.session;
  return (
    <Page
      title={`Отчёт №${id}`}
      subtitle={`${MODES[s.mode]?.title} · ${s.device_id} · ${fmtDateTime(s.started_at)}`}
      back="/history"
      action={
        s.status === 'active' && (
          <Link to={`/session/${id}`}>
            <Pill tone="accent">идёт</Pill>
          </Link>
        )
      }
    >
      {s.mode === 'inventory' ? <InventoryReport data={data} onSent={reload} /> : <CountReport data={data} onIssued={reload} />}
    </Page>
  );
}

function Downloads({ id, data }) {
  const json = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    Object.assign(document.createElement('a'), { href: url, download: `session-${id}.json` }).click();
    URL.revokeObjectURL(url);
  };
  return (
    <div className="grid grid-cols-2 gap-2">
      <ButtonLink to={`/api/sessions/${id}/report.csv`} icon={Download}>
        CSV для Excel
      </ButtonLink>
      <Button variant="secondary" icon={Download} onClick={json}>
        JSON
      </Button>
    </div>
  );
}

function DoneRow({ title, doc }) {
  return (
    <div className="flex items-center gap-3">
      <div className="w-10 h-10 rounded-full bg-ok-wash text-ok grid place-items-center shrink-0">
        <Check size={20} />
      </div>
      <div>
        <div className="font-medium">{title}</div>
        <div className="text-[13px] text-muted">
          документ ERP <span className="font-mono text-ink">{doc}</span>
        </div>
      </div>
    </div>
  );
}

const REASONS = { unknown: 'нет в базе', unbound: 'не привязана', shipped: 'числится отгруженной', missing: 'числилась ненайденной', written_off: 'списана' };

function InventoryReport({ data, onSent }) {
  const [tab, setTab] = useState('sku');
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const { totals, bySku, found, missing, extra, session } = data;

  async function sendToErp() {
    setSending(true);
    setError('');
    try {
      setResult(await api.post(`/sessions/${session.id}/erp`));
      onSent();
    } catch (e) {
      setError(e.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      {/* Сводка: асимметрия — главное число крупно слева */}
      <div className="grid grid-cols-[1.25fr_1fr] gap-3">
        <Metric big label={`найдено из ${totals.expected} по ERP`} value={totals.found} tone="ok" className="row-span-2" />
        <Metric label="не хватает" value={totals.missing} tone={totals.missing ? 'bad' : 'neutral'} />
        <Metric label="лишнее" value={totals.extra} tone={totals.extra ? 'warn' : 'neutral'} />
      </div>

      <Panel className="p-4">
        {session.erp_doc ? (
          <DoneRow title="Отправлено в ERP" doc={session.erp_doc} />
        ) : (
          <>
            <p className="text-[14px] text-muted mb-3">
              Расхождения по <span className="font-mono text-ink">{totals.skuWithDiff}</span> SKU. ERP проведёт инвентаризацию и выставит
              учётный остаток равным факту.
            </p>
            <Button variant="accent" className="w-full" icon={Send} disabled={sending} onClick={sendToErp}>
              {sending ? 'Отправляем…' : 'Отправить результат в ERP'}
            </Button>
          </>
        )}
        {result?.result.changes?.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mt-3">
            {result.result.changes.map((c) => (
              <Pill key={c.sku}>
                <span className="font-mono">{c.sku}</span>
                <span className="font-mono text-muted">
                  {c.from}→{c.to}
                </span>
              </Pill>
            ))}
          </div>
        )}
        {error && (
          <div className="mt-3">
            <ErrorText>{error}</ErrorText>
          </div>
        )}
      </Panel>

      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          ['sku', 'По SKU', bySku.length],
          ['missing', 'Нет', missing.length],
          ['extra', 'Лишнее', extra.length],
          ['found', 'Найдено', found.length],
        ]}
      />

      {tab === 'sku' && (
        <Panel className="overflow-hidden">
          <div className="grid grid-cols-[1fr_3rem_3rem_3.5rem] gap-2 px-4 py-2.5 text-[12px] text-muted border-b border-line">
            <span>SKU</span>
            <span className="text-right">ERP</span>
            <span className="text-right">Факт</span>
            <span className="text-right">±</span>
          </div>
          <List>
            {bySku.map((r, i) => (
              <div key={r.code} className="rise grid grid-cols-[1fr_3rem_3rem_3.5rem] gap-2 px-4 py-3 items-center" style={{ '--i': i }}>
                <div className="min-w-0">
                  <div className="font-mono font-medium text-[14px]">{r.code}</div>
                  <div className="text-[12px] text-muted truncate">{r.name}</div>
                </div>
                <span className="text-right font-mono tabular-nums text-muted">{r.expected}</span>
                <span className="text-right font-mono tabular-nums">{r.found}</span>
                <span className="text-right">
                  {r.diff === 0 ? (
                    <Check size={18} className="inline text-ok" />
                  ) : (
                    <Pill tone={r.diff < 0 ? 'bad' : 'warn'} className="font-mono">
                      {r.diff > 0 ? '+' + r.diff : r.diff}
                    </Pill>
                  )}
                </span>
              </div>
            ))}
          </List>
        </Panel>
      )}
      {tab === 'missing' && (
        <Section title="Числятся на складе, но сканер их не увидел">
          <Panel className="px-4">
            {missing.length ? (
              <List>
                {missing.map((t, i) => (
                  <TagRow key={t.epc} index={i} tag={t} extra={<span className="text-[12px] text-muted">{t.location}</span>} />
                ))}
              </List>
            ) : (
              <EmptyState icon={PackageCheck} title="Всё на месте" />
            )}
          </Panel>
        </Section>
      )}
      {tab === 'extra' && (
        <Section title="Метки, которых не должно быть на складе">
          <Panel className="px-4">
            {extra.length ? (
              <List>
                {extra.map((t, i) => (
                  <TagRow key={t.epc} index={i} tag={t} extra={<span className="text-[12px] text-warn">{REASONS[t.reason] || t.reason}</span>} />
                ))}
              </List>
            ) : (
              <EmptyState icon={PackageCheck} title="Лишнего нет" />
            )}
          </Panel>
          {extra.some((t) => t.reason === 'unknown') && (
            <ButtonLink to="/tags" icon={Tag} className="w-full mt-3">
              Привязать неизвестные метки к SKU
            </ButtonLink>
          )}
        </Section>
      )}
      {tab === 'found' && (
        <Panel className="px-4">
          <List>
            {found.map((t, i) => (
              <TagRow key={t.epc} index={i} tag={t} />
            ))}
          </List>
        </Panel>
      )}

      <Downloads id={session.id} data={data} />
    </>
  );
}

function CountReport({ data, onIssued }) {
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { session, total, bySku } = data;
  const inStock = bySku.filter((g) => g.code).flatMap((g) => g.boxes).filter((t) => t.box_status === 'in_stock');
  const expired = inStock.filter((t) => t.fefo === 'expired');
  const ready = inStock.length - expired.length;
  const gone = bySku.filter((g) => g.code).reduce((a, g) => a + g.qty, 0) - inStock.length;

  async function issue() {
    setBusy(true);
    setError('');
    try {
      await api.post(`/sessions/${session.id}/issue`);
      onIssued();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="grid grid-cols-[1.25fr_1fr] gap-3">
        <Metric big label="коробок прочитано" value={total} />
        <Metric label="позиций SKU" value={bySku.filter((g) => g.code).length} tone="ok" />
      </div>

      <Section title="Что и сколько">
        <Panel className="px-4">
          {bySku.length === 0 && <EmptyState icon={Tag} title="Метки не прочитаны" />}
          <List>
            {bySku.map((g, i) => (
              <div key={g.code || 'unknown'} className="rise" style={{ '--i': i }}>
                <button className="w-full flex items-center gap-3 min-h-16 text-left" onClick={() => setOpen(open === g.code ? null : g.code)}>
                  <span className="flex-1 min-w-0">
                    <span className={`block font-mono font-medium ${g.code ? '' : 'text-bad'}`}>{g.code || 'Неизвестные'}</span>
                    <span className="block text-[12px] text-muted truncate">{g.name}</span>
                  </span>
                  <span className="font-mono text-[26px] tabular-nums">{g.qty}</span>
                  <ChevronDown
                    size={18}
                    className={`text-quiet transition-transform duration-300 ease-[var(--ease-spring)] ${open === g.code ? 'rotate-180' : ''}`}
                  />
                </button>
                {open === g.code && (
                  <div className="pb-2">
                    <List>
                      {g.boxes.map((t, j) => (
                        <TagRow key={t.epc} index={j} tag={t} />
                      ))}
                    </List>
                  </div>
                )}
              </div>
            ))}
          </List>
        </Panel>
      </Section>

      {session.mode === 'count' && (
        <Panel className="p-4 space-y-3">
          {session.erp_doc ? (
            <DoneRow title="Отгрузка оформлена" doc={session.erp_doc} />
          ) : (
            <>
              {expired.length > 0 && (
                <div className="flex gap-2 text-[14px] text-bad bg-bad-wash rounded-2xl p-3">
                  <TriangleAlert size={18} className="shrink-0 mt-0.5" />
                  <span>
                    Просроченных коробок в паллете: <span className="font-mono">{expired.length}</span>. Они останутся на складе, их нужно списать.
                  </span>
                </div>
              )}
              {gone > 0 && (
                <p className="text-[14px] text-warn">
                  Не числятся на складе и не войдут в отгрузку: <span className="font-mono">{gone}</span>
                </p>
              )}
              <p className="text-[14px] text-muted">Если это паллета на отгрузку — оформите отгрузку: коробки уйдут с остатка у нас и в ERP.</p>
              <ConfirmButton
                variant="primary"
                icon={Truck}
                className="w-full"
                disabled={busy || !ready}
                confirmText={`Отгрузить ${ready} кор.`}
                onConfirm={issue}
              >
                Оформить отгрузку
              </ConfirmButton>
            </>
          )}
          <ErrorText>{error}</ErrorText>
        </Panel>
      )}
      <Downloads id={session.id} data={data} />
    </>
  );
}
