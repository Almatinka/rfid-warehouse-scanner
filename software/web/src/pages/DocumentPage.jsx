// Документ: что в нём должно быть, что уже отсканировано, проведение.
import { useCallback, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Check, ChevronDown, Keyboard, ListChecks, Plus, ScanLine, Square, Trash2, X } from 'lucide-react';
import { api, useApi, useDevices, useSocket, fmtDate, fmtDateTime, getSavedDevice, saveDevice, boxesText } from '../api.js';
import {
  Page, Panel, Section, Button, ConfirmButton, EmptyState, Epc, ErrorText, FefoBadge, Field, List, LiveDot, Pill, Progress, Skeleton, TagRow, inputClass,
} from '../components/ui.jsx';
import { BatchFields, DOC_TYPES, DocStatus, SkuField, emptyBatch } from '../components/stock.jsx';

export default function DocumentPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data: doc, error: loadError, setData, reload } = useApi(`/documents/${id}`);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [deleted, setDeleted] = useState(false);

  useSocket(
    'document:changed',
    useCallback((m) => {
      if (m.id === Number(id) && !deleted) reload();
    }, [id, reload, deleted])
  );
  useSocket('session:changed', reload); // сканирование могли остановить с другого экрана

  // Любое действие: показать ошибку рядом, а в ответ получить свежий документ.
  async function act(fn) {
    setError('');
    setBusy(true);
    try {
      const next = await fn();
      if (next?.lines) setData(next);
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  if (!doc)
    return (
      <Page title="Документ" back="/documents">
        {loadError ? <ErrorText>{loadError}</ErrorText> : <Skeleton rows={5} />}
      </Page>
    );

  const t = DOC_TYPES[doc.type];
  const draft = doc.status === 'draft';
  const planned = doc.lines.reduce((a, l) => a + l.qty, 0);
  const url = `/documents/${doc.id}`;

  async function remove() {
    setDeleted(true);
    if (await act(() => api.del(url))) navigate('/documents', { replace: true });
    else setDeleted(false);
  }

  return (
    <Page
      title={t.title}
      subtitle={[doc.number, doc.partner && `${t.from} ${doc.partner}`, doc.to_location && `на ${doc.to_location}`, doc.note].filter(Boolean).join(' · ')}
      back="/documents"
      action={<DocStatus status={doc.status} />}
      footer={
        draft && doc.items.length > 0 ? (
          <ConfirmButton
            variant="accent"
            icon={Check}
            className="w-full"
            disabled={busy}
            confirmText={doc.type === 'shipment' && planned > doc.items.length ? `Отгрузить не всё: ${doc.items.length} из ${planned}` : `Да, ${boxesText(doc.items.length)}`}
            onConfirm={() => act(() => api.post(`${url}/post`))}
          >
            {t.post} ({doc.items.length})
          </ConfirmButton>
        ) : null
      }
    >
      <ErrorText>{error}</ErrorText>
      {!draft && <Posted doc={doc} />}
      {doc.type === 'receipt' && <ReceiptLines doc={doc} draft={draft} act={act} url={url} />}
      {doc.type === 'shipment' && <ShipmentLines doc={doc} draft={draft} act={act} url={url} busy={busy} />}
      {draft && doc.warnings.length > 0 && (
        <ul className="rounded-2xl bg-warn-wash text-warn text-[14px] p-3 space-y-1">
          {doc.warnings.map((w) => <li key={w}>{w}</li>)}
        </ul>
      )}
      {draft && <Scan doc={doc} act={act} url={url} busy={busy} />}

      <Section title={`Коробки в документе: ${doc.items.length}`}>
        <Panel className="px-4">
          {doc.items.length === 0 ? (
            <EmptyState icon={ScanLine} title="Пока пусто" hint="Включите сканер или введите EPC вручную." />
          ) : (
            <List>
              {doc.items.map((tag, i) => (
                <TagRow
                  key={tag.epc}
                  tag={tag}
                  index={i}
                  extra={
                    draft && (
                      <button
                        type="button"
                        aria-label={`Убрать метку ${tag.epc.slice(-6)}`}
                        className="w-11 h-11 -my-2 -mr-3 grid place-items-center text-quiet hover:text-bad"
                        onClick={(e) => {
                          e.preventDefault(); // строка — ссылка на карточку коробки
                          act(() => api.del(`${url}/items/${tag.epc}`));
                        }}
                      >
                        <X size={18} />
                      </button>
                    )
                  }
                />
              ))}
            </List>
          )}
        </Panel>
      </Section>

      {draft && (
        <ConfirmButton variant="quiet" icon={Trash2} className="w-full" confirmText="Удалить черновик" onConfirm={remove}>
          Удалить черновик
        </ConfirmButton>
      )}
    </Page>
  );
}

function Posted({ doc }) {
  return (
    <Panel className="p-4 flex items-center gap-3">
      <div className="w-10 h-10 rounded-full bg-ok-wash text-ok grid place-items-center shrink-0">
        <Check size={20} />
      </div>
      <div>
        <div className="font-medium">Проведён {fmtDateTime(doc.posted_at)}</div>
        <div className="text-[13px] text-muted">
          {boxesText(doc.items.length)}
          {doc.erp_doc && (
            <>
              , документ ERP <span className="font-mono text-ink">{doc.erp_doc}</span>
            </>
          )}
        </div>
      </div>
    </Panel>
  );
}

function RemoveLine({ onClick, label }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className="w-11 h-11 -mr-3 grid place-items-center text-quiet hover:text-bad shrink-0">
      <X size={18} />
    </button>
  );
}

// ---------- Приход ----------

function ReceiptLines({ doc, draft, act, url }) {
  const [params] = useSearchParams();
  const { data: skus } = useApi('/skus');
  const [open, setOpen] = useState(false);
  const [f, setF] = useState(null);
  const form = f || emptyBatch(params.get('sku') || '');
  const showForm = draft && (open || doc.lines.length === 0);

  async function add(e) {
    e.preventDefault();
    if (await act(() => api.post(`${url}/lines`, { ...form, skuId: Number(form.skuId) }))) {
      setOpen(false);
      setF(null);
    }
  }
  // Меняем строку на ходу: если сканер уже работает, он продолжит в новую.
  const select = (l) => act(() => (doc.session ? api.post(`${url}/scan`, { deviceId: doc.session.device_id, lineId: l.id }) : api.post(`${url}/active`, { lineId: l.id })));

  return (
    <Section
      title="Что принимаем"
      aside={draft && doc.lines.length > 0 && (
        <button type="button" className="text-[13px] text-accent min-h-11 inline-flex items-center gap-1" onClick={() => setOpen(!open)}>
          {open ? 'Закрыть' : <><Plus size={15} /> Ещё товар</>}
        </button>
      )}
    >
      {doc.lines.length > 0 && (
        <Panel className="px-4">
          <List>
            {doc.lines.map((l) => {
              const active = draft && l.id === doc.active_line_id;
              return (
                <div key={l.id} className="flex items-center gap-2 min-h-16">
                  <button type="button" disabled={!draft || active} onClick={() => select(l)} aria-pressed={active} className="flex-1 min-w-0 flex items-center gap-3 py-2 text-left">
                    {draft && (
                      <span className={`w-5 h-5 rounded-full border-2 shrink-0 grid place-items-center ${active ? 'border-accent' : 'border-zinc-300'}`}>
                        {active && <span className="w-2.5 h-2.5 rounded-full bg-accent" />}
                      </span>
                    )}
                    <span className="flex-1 min-w-0">
                      <span className="block text-[14px] truncate">
                        <span className="font-mono font-medium">{l.sku_code}</span> <span className="text-muted">{l.sku_name}</span>
                      </span>
                      <span className="block text-[12px] text-muted truncate">
                        {[l.batch, l.expires_at && `до ${fmtDate(l.expires_at)}`, l.location].filter(Boolean).join(' · ') || 'без партии'}
                      </span>
                    </span>
                    <span className="font-mono text-[18px] tabular-nums">
                      {l.done}
                      {l.qty > 0 && <span className="text-quiet text-[14px]">/{l.qty}</span>}
                    </span>
                  </button>
                  {draft && <RemoveLine label={`Убрать строку ${l.sku_code}`} onClick={() => act(() => api.del(`${url}/lines/${l.id}`))} />}
                </div>
              );
            })}
          </List>
          {draft && doc.lines.length > 1 && <p className="text-[12px] text-muted py-3 border-t border-line">Метки попадают в отмеченную строку.</p>}
        </Panel>
      )}
      {showForm && (
        <Panel className="p-4 mt-3">
          <form onSubmit={add} className="space-y-4">
            <BatchFields skus={skus} value={form} onChange={setF} />
            <Button className="w-full" icon={Plus} disabled={!form.skuId}>
              Добавить строку
            </Button>
          </form>
        </Panel>
      )}
    </Section>
  );
}

// ---------- Отгрузка ----------

function ShipmentLines({ doc, draft, act, url, busy }) {
  const [params] = useSearchParams();
  const { data: skus } = useApi('/skus');
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(null);
  const [f, setF] = useState({ skuId: params.get('sku') || '', qty: '1' });
  const left = doc.lines.reduce((a, l) => a + Math.max(0, l.qty - l.done), 0);

  async function add(e) {
    e.preventDefault();
    if (await act(() => api.post(`${url}/lines`, { skuId: Number(f.skuId), qty: Number(f.qty) }))) {
      setF({ skuId: '', qty: '1' });
      setOpen(false);
    }
  }

  return (
    <Section
      title="План отгрузки"
      aside={draft && doc.lines.length > 0 && (
        <button type="button" className="text-[13px] text-accent min-h-11 inline-flex items-center gap-1" onClick={() => setOpen(!open)}>
          {open ? 'Закрыть' : <><Plus size={15} /> Ещё товар</>}
        </button>
      )}
    >
      {doc.lines.length > 0 && (
        <Panel className="px-4">
          <List>
            {doc.lines.map((l) => (
              <div key={l.id} className="py-1">
                <div className="flex items-center gap-2 min-h-14">
                  <button type="button" disabled={!l.pick} aria-expanded={expanded === l.id} onClick={() => setExpanded(expanded === l.id ? null : l.id)} className="flex-1 min-w-0 text-left">
                    <span className="flex items-baseline gap-2">
                      <span className="font-mono font-medium text-[14px]">{l.sku_code}</span>
                      <span className="text-[13px] text-muted truncate flex-1">{l.sku_name}</span>
                      <span className="font-mono tabular-nums">
                        <span className={l.done >= l.qty ? 'text-ok' : ''}>{l.done}</span>
                        <span className="text-muted"> / {l.qty}</span>
                      </span>
                      {l.pick && <ChevronDown size={16} className={`text-quiet self-center transition-transform ${expanded === l.id ? 'rotate-180' : ''}`} />}
                    </span>
                    <Progress value={l.done / l.qty} tone={l.done >= l.qty ? 'ok' : 'accent'} className="mt-2" />
                  </button>
                  {draft && <RemoveLine label={`Убрать ${l.sku_code} из плана`} onClick={() => act(() => api.del(`${url}/lines/${l.id}`))} />}
                </div>
                {expanded === l.id && l.pick && (
                  <div className="pb-2">
                    <div className="text-[12px] text-muted mb-1">Что взять: ранний срок первым</div>
                    {l.pick.length === 0 && <p className="text-[13px] text-bad">Годных коробок на складе нет</p>}
                    {l.pick.map((b) => (
                      <div key={b.epc} className="flex items-center gap-3 min-h-10 text-[13px]">
                        {b.picked ? <Check size={16} className="text-ok shrink-0" /> : <span className="w-4 h-4 rounded-full border border-zinc-300 shrink-0" />}
                        <span className="flex-1 truncate">{b.location || 'место не указано'}</span>
                        <Epc value={b.epc.slice(-8)} />
                        <FefoBadge fefo={b.fefo} expiresAt={b.expires_at} />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </List>
        </Panel>
      )}
      {draft && (open || doc.lines.length === 0) && (
        <Panel className="p-4 mt-3">
          <form onSubmit={add} className="space-y-4">
            <SkuField skus={skus} showStock value={f.skuId} onChange={(skuId) => setF({ ...f, skuId })} />
            <Field label="Сколько коробок">
              <input type="number" min="1" inputMode="numeric" className={`${inputClass} font-mono`} value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} />
            </Field>
            <Button className="w-full" icon={Plus} disabled={!f.skuId || !(Number(f.qty) > 0)}>
              Добавить в план
            </Button>
          </form>
        </Panel>
      )}
      {draft && left > 0 && (
        <Button variant="secondary" icon={ListChecks} className="w-full mt-3" disabled={busy} onClick={() => act(() => api.post(`${url}/autopick`))}>
          Подобрать по срокам без сканера
        </Button>
      )}
    </Section>
  );
}

// ---------- Сканирование ----------

function Scan({ doc, act, url, busy }) {
  const devices = useDevices();
  const [chosen, setChosen] = useState(getSavedDevice());
  const [rejected, setRejected] = useState([]);
  const [manual, setManual] = useState(false);
  const [text, setText] = useState('');
  const device =
    devices.find((d) => d.id === (doc.session?.device_id || chosen)) || devices.find((d) => d.online) || devices[0];
  const needLine = doc.type === 'receipt' && !doc.active_line_id;

  // Одна метка читается много раз: причину отказа показываем один раз на метку.
  const note = useCallback((list) => setRejected((old) => [...list, ...old.filter((o) => !list.some((n) => n.epc === o.epc))].slice(0, 6)), []);
  useSocket(
    'document:scan',
    useCallback((m) => {
      if (m.id === doc.id && m.rejected.length) note(m.rejected);
    }, [doc.id, note])
  );

  const start = () => {
    setRejected([]);
    saveDevice(device.id);
    act(() => api.post(`${url}/scan`, { deviceId: device.id }));
  };

  async function addManual(e) {
    e.preventDefault();
    await act(async () => {
      const r = await api.post(`${url}/items`, { epcs: text.split(/[\s,;]+/).filter(Boolean) });
      note(r.rejected);
      setText('');
      return r.document;
    });
  }

  return (
    <Panel className="p-4 space-y-3">
      <div className="flex items-center gap-3">
        <div className={`w-11 h-11 rounded-xl grid place-items-center shrink-0 ${doc.session ? 'bg-accent-wash text-accent' : 'bg-zinc-100'}`}>
          <ScanLine size={22} strokeWidth={1.9} />
        </div>
        <div className="flex-1 min-w-0">
          <div className="font-medium">{doc.session ? (device?.trigger ? 'Читаю метки' : 'Зажмите курок') : 'Сканер'}</div>
          {devices.length > 1 && !doc.session ? (
            <select aria-label="Устройство" className="text-[13px] text-muted bg-transparent min-h-8 outline-none" value={device?.id} onChange={(e) => setChosen(e.target.value)}>
              {devices.map((d) => <option key={d.id} value={d.id}>{d.id}{d.online ? '' : ' (офлайн)'}</option>)}
            </select>
          ) : (
            <div className="text-[13px] text-muted">{device ? `${device.id}${device.online ? '' : ', офлайн'}` : 'не подключён'}</div>
          )}
        </div>
        {doc.session && <Pill tone="accent"><LiveDot tone="accent" /> идёт</Pill>}
      </div>
      {needLine && <p className="text-[13px] text-muted">Сначала добавьте строку: какой товар принимаем.</p>}
      <div className="grid grid-cols-[1fr_auto] gap-2">
        {doc.session ? (
          <Button variant="secondary" icon={Square} disabled={busy} onClick={() => act(() => api.post(`${url}/stop`))}>
            Остановить
          </Button>
        ) : (
          <Button icon={ScanLine} disabled={busy || !device?.online || needLine} onClick={start}>
            Сканировать
          </Button>
        )}
        <Button variant="secondary" icon={Keyboard} aria-expanded={manual} disabled={needLine} onClick={() => setManual(!manual)}>
          Вручную
        </Button>
      </div>
      {manual && (
        <form onSubmit={addManual} className="space-y-2">
          <Field label="EPC меток" hint="Несколько меток: через пробел или с новой строки">
            <textarea rows={2} className={`${inputClass} font-mono py-3`} value={text} onChange={(e) => setText(e.target.value)} placeholder="E28011702000000000000065" />
          </Field>
          <Button variant="secondary" className="w-full" disabled={!text.trim() || busy}>
            Добавить
          </Button>
        </form>
      )}
      {rejected.length > 0 && (
        <div className="rounded-2xl bg-warn-wash text-warn text-[13px] p-3" role="status">
          <div className="flex justify-between items-center">
            <span className="font-medium">Не добавлены</span>
            <button type="button" className="min-h-9 px-2" onClick={() => setRejected([])}>Скрыть</button>
          </div>
          {rejected.map((r) => (
            <div key={r.epc} className="py-0.5">
              <span className="font-mono">…{r.epc.slice(-6)}</span> {r.reason}
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}
