// Общие части складских экранов: виды документов, строки движений, поля партии.
import { Link } from 'react-router-dom';
import { Archive, ArrowRightLeft, PackagePlus, PackageX, Pencil, SearchX, Truck } from 'lucide-react';
import { useApi, fmtDateTime, isoDate, addDays } from '../api.js';
import { Field, Pill, inputClass } from './ui.jsx';

export const DOC_TYPES = {
  receipt: { title: 'Приход', hint: 'Товар приехал', icon: PackagePlus, partner: 'Поставщик', from: 'от', post: 'Оприходовать' },
  shipment: { title: 'Отгрузка', hint: 'Товар уезжает', icon: Truck, partner: 'Клиент', from: 'для', post: 'Отгрузить' },
  writeoff: { title: 'Списание', hint: 'Просрочка, брак', icon: PackageX, post: 'Списать' },
  move: { title: 'Перемещение', hint: 'На другое место', icon: ArrowRightLeft, post: 'Переместить' },
};

const MOVES = {
  opening: ['Начальный остаток', Archive],
  receipt: ['Приход', PackagePlus],
  shipment: ['Отгрузка', Truck],
  writeoff: ['Списание', PackageX],
  missing: ['Не найдена', SearchX],
  move: ['Перемещение', ArrowRightLeft],
  correction: ['Исправление', Pencil],
};

export function DocStatus({ status }) {
  return status === 'posted' ? <Pill tone="ok">проведён</Pill> : <Pill tone="warn">черновик</Pill>;
}

// Строка документа в списке.
export function DocRow({ doc, index = 0 }) {
  const t = DOC_TYPES[doc.type];
  const details = doc.type === 'move' ? `на ${doc.to_location}` : doc.partner || doc.note || 'без контрагента';
  return (
    <Link to={`/documents/${doc.id}`} className="rise flex items-center gap-3 min-h-16 py-2 -mx-4 px-4 hover:bg-zinc-50 active:bg-zinc-50" style={{ '--i': index }}>
      <span className="w-10 h-10 rounded-xl bg-zinc-100 grid place-items-center shrink-0">
        <t.icon size={19} strokeWidth={1.9} />
      </span>
      <span className="flex-1 min-w-0">
        <span className="block text-[14px] font-medium truncate">
          {t.title} <span className="font-mono text-muted">{doc.number}</span>
        </span>
        <span className="block text-[12px] text-muted truncate">
          {doc.status === 'draft' && <span className="sm:hidden text-warn">черновик · </span>}
          {details} · {fmtDateTime(doc.posted_at || doc.created_at)}
        </span>
      </span>
      {doc.status === 'draft' && (
        <span className="hidden sm:block">
          <DocStatus status="draft" />
        </span>
      )}
      <span className="font-mono text-[15px] tabular-nums shrink-0">
        {doc.boxes}
        {doc.status === 'draft' && doc.planned > 0 && <span className="text-quiet">/{doc.planned}</span>}
      </span>
    </Link>
  );
}

// Строка журнала движений. showSku — в общем журнале; в карточке коробки товар и так известен.
export function MovementRow({ m, showSku, index = 0 }) {
  const [title, Icon] = MOVES[m.type] || [m.type, Pencil];
  const place = m.type === 'move' ? `${m.from_location || '—'} → ${m.to_location}` : m.to_location || m.from_location;
  const body = (
    <>
      <Icon size={18} strokeWidth={1.9} className="text-muted shrink-0" />
      <span className="flex-1 min-w-0">
        <span className="block text-[14px] truncate">
          {title}
          {showSku && <span className="font-mono text-muted"> · {m.sku_code}</span>}
          {m.document_number && <span className="font-mono text-muted"> · {m.document_number}</span>}
        </span>
        <span className="block text-[12px] text-muted truncate">{[m.partner, place, m.note].filter(Boolean).join(' · ')}</span>
      </span>
      <span className="text-right shrink-0">
        <span className="block font-mono text-[14px] tabular-nums">{m.delta > 0 ? '+1' : m.delta < 0 ? '−1' : ''}</span>
        <span className="block text-[12px] text-muted">{fmtDateTime(m.at)}</span>
      </span>
    </>
  );
  const cls = 'rise flex items-center gap-3 min-h-14 py-2 -mx-4 px-4';
  const to = showSku ? `/box/${m.epc}` : m.document_id ? `/documents/${m.document_id}` : null;
  return to ? (
    <Link to={to} className={`${cls} hover:bg-zinc-50 active:bg-zinc-50`} style={{ '--i': index }}>
      {body}
    </Link>
  ) : (
    <div className={cls} style={{ '--i': index }}>
      {body}
    </div>
  );
}

export function LocationInput({ value, onChange, placeholder = 'Стеллаж A-1' }) {
  const { data } = useApi('/locations');
  return (
    <>
      <input className={inputClass} list="locations" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
      <datalist id="locations">
        {data?.map((l) => (
          <option key={l.name} value={l.name}>
            {l.boxes} из {l.capacity}
          </option>
        ))}
      </datalist>
    </>
  );
}

export const emptyBatch = (skuId = '') => ({ skuId: String(skuId), batch: '', producedAt: isoDate(), expiresAt: '', location: '' });

// SKU, партия, даты, место. Партия и срок подставляются сами, их можно поправить.
export function BatchFields({ skus, value: f, onChange }) {
  function change(patch) {
    const next = { ...f, ...patch };
    const sku = skus?.find((s) => String(s.id) === next.skuId);
    if (('skuId' in patch || 'producedAt' in patch) && sku && next.producedAt) {
      const auto = (s, date) => (s && date ? `${s.code}-${date.slice(2).replace(/-/g, '')}` : '');
      const before = skus.find((s) => String(s.id) === f.skuId);
      // Номер партии, введённый руками, не трогаем.
      if (!f.batch || f.batch === auto(before, f.producedAt)) next.batch = auto(sku, next.producedAt);
      if (sku.shelf_life_days) next.expiresAt = addDays(next.producedAt, sku.shelf_life_days);
      else if ('skuId' in patch) next.expiresAt = '';
    }
    onChange(next);
  }
  const sku = skus?.find((s) => String(s.id) === f.skuId);
  return (
    <>
      <SkuField skus={skus} value={f.skuId} onChange={(skuId) => change({ skuId })} />
      <Field label="Партия" hint="Как на этикетке коробки">
        <input className={`${inputClass} font-mono`} value={f.batch} onChange={(e) => change({ batch: e.target.value })} placeholder="PLV-250-261110" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Произведено">
          <input type="date" className={inputClass} value={f.producedAt} max={isoDate()} onChange={(e) => change({ producedAt: e.target.value })} />
        </Field>
        <Field label="Годен до" hint={sku?.shelf_life_days ? `Срок ${sku.shelf_life_days} дн` : undefined}>
          <input type="date" className={inputClass} value={f.expiresAt} onChange={(e) => change({ expiresAt: e.target.value })} />
        </Field>
      </div>
      <Field label="Место">
        <LocationInput value={f.location} onChange={(location) => change({ location })} />
      </Field>
    </>
  );
}

export function SkuField({ skus, value, onChange, showStock }) {
  return (
    <Field label="Товар (SKU)">
      <select className={inputClass} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Выберите SKU</option>
        {skus?.map((s) => (
          <option key={s.id} value={s.id} disabled={showStock && !s.boxes}>
            {s.code} · {showStock ? `${s.boxes} кор. · ` : ''}
            {s.name}
          </option>
        ))}
      </select>
    </Field>
  );
}
