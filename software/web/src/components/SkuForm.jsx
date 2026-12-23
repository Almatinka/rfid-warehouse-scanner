// Товар и SKU в одной форме: создание и правка.
import { useState } from 'react';
import { api, useApi } from '../api.js';
import { Button, ErrorText, Field, Panel, inputClass } from './ui.jsx';

export default function SkuForm({ sku, onDone, onCancel }) {
  const { data: products } = useApi('/products');
  const [f, setF] = useState({
    productName: sku?.product_name || '', category: sku?.category || '', code: sku?.code || '', name: sku?.name || '',
    pack: sku?.pack || '', minQty: sku?.min_qty ?? '', shelfLifeDays: sku?.shelf_life_days ?? '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const isNew = f.productName.trim() && products && !products.some((p) => p.name.toLowerCase() === f.productName.trim().toLowerCase());

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      onDone(await (sku ? api.put(`/skus/${sku.id}`, f) : api.post('/skus', f)));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <Panel className="p-4 rise">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Товар" hint={isNew ? 'Такого товара ещё нет, он создастся вместе с SKU' : 'Выберите из списка или введите новый'}>
          <input required className={inputClass} list="products" placeholder="Лагман с говядиной" value={f.productName} onChange={set('productName')} />
          <datalist id="products">{products?.map((p) => <option key={p.id} value={p.name} />)}</datalist>
        </Field>
        {isNew && !sku && (
          <Field label="Категория">
            <input className={inputClass} list="categories" placeholder="Готовые блюда (реторт)" value={f.category} onChange={set('category')} />
            <datalist id="categories">{[...new Set(products.map((p) => p.category).filter(Boolean))].map((c) => <option key={c} value={c} />)}</datalist>
          </Field>
        )}
        <Field label="Артикул" hint={sku ? 'Не меняется: по нему идёт обмен с ERP' : 'Должен совпадать с артикулом в ERP'}>
          <input required disabled={!!sku} className={`${inputClass} font-mono uppercase disabled:text-muted`} placeholder="LAG-300" value={f.code} onChange={set('code')} />
        </Field>
        <Field label="Название SKU">
          <input required className={inputClass} placeholder="Лагман с говядиной, ламистер 300 г" value={f.name} onChange={set('name')} />
        </Field>
        <Field label="Вложение в коробку">
          <input className={inputClass} placeholder="30 шт" value={f.pack} onChange={set('pack')} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Срок годности, дней" hint="Для авторасчёта в приходе">
            <input type="number" min="1" inputMode="numeric" className={`${inputClass} font-mono`} value={f.shelfLifeDays} onChange={set('shelfLifeDays')} />
          </Field>
          <Field label="Минимум, коробок" hint="Ниже него склад предупредит">
            <input type="number" min="0" inputMode="numeric" className={`${inputClass} font-mono`} value={f.minQty} onChange={set('minQty')} />
          </Field>
        </div>
        <ErrorText>{error}</ErrorText>
        <div className="grid grid-cols-[1fr_auto] gap-2">
          <Button disabled={busy}>{sku ? 'Сохранить' : 'Создать'}</Button>
          <Button type="button" variant="secondary" onClick={onCancel}>
            Отмена
          </Button>
        </div>
      </form>
    </Panel>
  );
}
