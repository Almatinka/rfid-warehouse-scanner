// Список складских документов и создание нового.
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { FileText, Plus } from 'lucide-react';
import { api, useApi, useStockEvents } from '../api.js';
import { Page, Panel, Button, ButtonLink, EmptyState, ErrorText, Field, List, Section, Segmented, Skeleton, inputClass } from '../components/ui.jsx';
import { DOC_TYPES, DocRow, LocationInput } from '../components/stock.jsx';

export default function Documents() {
  const [params, setParams] = useSearchParams();
  const { data, error, reload } = useApi('/documents?limit=300');
  useStockEvents(reload);
  const type = params.get('type') || '';
  const onlyDrafts = params.get('status') === 'draft';
  const rows = (data || []).filter((d) => (!type || d.type === type) && (!onlyDrafts || d.status === 'draft'));
  const drafts = rows.filter((d) => d.status === 'draft');
  const posted = rows.filter((d) => d.status === 'posted');

  return (
    <Page
      title="Документы"
      subtitle="Приход, отгрузка, списание, перемещение"
      action={
        <ButtonLink to={`/documents/new${type ? `?type=${type}` : ''}`} variant="primary" icon={Plus} className="!min-h-11 !px-3 text-[14px]">
          Новый
        </ButtonLink>
      }
    >
      <Segmented
        value={type}
        onChange={(t) => setParams(t ? { type: t } : {}, { replace: true })}
        options={[['', 'Все'], ['receipt', 'Приход'], ['shipment', 'Отгрузка'], ['writeoff', 'Списание'], ['move', 'Перенос']]}
      />
      <ErrorText>{error}</ErrorText>
      {!data && !error && <Skeleton rows={6} />}
      {data && rows.length === 0 && (
        <Panel>
          <EmptyState icon={FileText} title="Здесь пока пусто" hint="Создайте документ, чтобы изменить остатки." action={<ButtonLink to="/documents/new" icon={Plus}>Новый документ</ButtonLink>} />
        </Panel>
      )}
      {drafts.length > 0 && (
        <Section title="Черновики: ждут сканирования">
          <Panel className="px-4">
            <List>{drafts.map((d, i) => <DocRow key={d.id} doc={d} index={i} />)}</List>
          </Panel>
        </Section>
      )}
      {!onlyDrafts && posted.length > 0 && (
        <Section title="Проведённые">
          <Panel className="px-4">
            <List>{posted.map((d, i) => <DocRow key={d.id} doc={d} index={i} />)}</List>
          </Panel>
        </Section>
      )}
    </Page>
  );
}

const REASONS = ['Истёк срок годности', 'Повреждена упаковка', 'Брак производства', 'Недостача'];

export function NewDocument() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const type = DOC_TYPES[params.get('type')] ? params.get('type') : 'receipt';
  const sku = params.get('sku');
  const t = DOC_TYPES[type];
  const { data: docs } = useApi('/documents?limit=300');
  const [f, setF] = useState({ partner: '', note: '', toLocation: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const partners = [...new Set((docs || []).filter((d) => d.type === type && d.partner).map((d) => d.partner))];

  async function create(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const doc = await api.post('/documents', { type, ...f, partner: t.partner ? f.partner : '' });
      navigate(`/documents/${doc.id}${sku ? `?sku=${sku}` : ''}`, { replace: true });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <Page title="Новый документ" back="/documents">
      <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="Вид документа">
        {Object.entries(DOC_TYPES).map(([key, d]) => (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={type === key}
            onClick={() => setParams({ type: key, ...(sku ? { sku } : {}) }, { replace: true })}
            className={`text-left rounded-[20px] border p-4 min-h-24 transition active:scale-[0.985] ${type === key ? 'border-accent bg-accent-wash' : 'border-line bg-surface hover:border-zinc-300'}`}
          >
            <d.icon size={22} strokeWidth={1.9} className={type === key ? 'text-accent' : 'text-muted'} />
            <div className="font-semibold mt-2">{d.title}</div>
            <div className="text-[13px] text-muted">{d.hint}</div>
          </button>
        ))}
      </div>
      <Panel className="p-4">
        <form onSubmit={create} className="space-y-4">
          {t.partner && (
            <Field label={t.partner} hint="Можно оставить пустым">
              <input className={inputClass} list="partners" value={f.partner} onChange={(e) => setF({ ...f, partner: e.target.value })} />
              <datalist id="partners">{partners.map((p) => <option key={p} value={p} />)}</datalist>
            </Field>
          )}
          {type === 'move' && (
            <Field label="Куда перемещаем">
              <LocationInput value={f.toLocation} onChange={(toLocation) => setF({ ...f, toLocation })} />
            </Field>
          )}
          {type === 'writeoff' ? (
            <Field label="Причина">
              <input className={inputClass} list="reasons" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder={REASONS[0]} />
              <datalist id="reasons">{REASONS.map((r) => <option key={r} value={r} />)}</datalist>
            </Field>
          ) : (
            <Field label="Комментарий" hint="Например, номер накладной">
              <input className={inputClass} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
            </Field>
          )}
          <ErrorText>{error}</ErrorText>
          <Button className="w-full" disabled={busy}>
            Создать черновик
          </Button>
        </form>
      </Panel>
    </Page>
  );
}
