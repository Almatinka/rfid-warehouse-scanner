// Каталог: товары и их SKU. Создание товара и SKU.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, Plus, Tag, X } from 'lucide-react';
import { api, useApi } from '../api.js';
import { Page, Panel, Section, Button, ButtonLink, ErrorText, Pill, Field, inputClass, List, Skeleton } from '../components/ui.jsx';

export default function Catalog() {
  const { data: products, reload } = useApi('/products');
  const { data: skus } = useApi('/skus');
  const [adding, setAdding] = useState(null); // 'product' | 'sku'
  const fefoOf = (id) => skus?.find((s) => s.id === id)?.fefo;
  const toggle = (k) => setAdding(adding === k ? null : k);

  return (
    <Page
      title="Каталог"
      subtitle={products ? `${products.length} товаров · ${skus?.length ?? '…'} SKU` : ' '}
      action={
        <ButtonLink to="/bind" variant="primary" icon={Tag} className="!min-h-11 !px-3 text-[14px]">
          Привязать
        </ButtonLink>
      }
    >
      <div className="grid grid-cols-2 gap-2">
        <Button variant="secondary" icon={adding === 'product' ? X : Plus} onClick={() => toggle('product')}>
          Товар
        </Button>
        <Button variant="secondary" icon={adding === 'sku' ? X : Plus} onClick={() => toggle('sku')}>
          SKU
        </Button>
      </div>
      {adding === 'product' && <ProductForm onDone={() => (setAdding(null), reload())} />}
      {adding === 'sku' && products && <SkuForm products={products} onDone={() => (setAdding(null), reload())} />}

      {!products && <Skeleton rows={4} />}
      {products?.map((p, pi) => (
        <Section key={p.id} title={p.category}>
          <Panel className="px-4 rise" style={{ '--i': pi }}>
            <div className="pt-4 pb-1 font-semibold tracking-[-0.01em]">{p.name}</div>
            {p.skus.length === 0 && <p className="text-[14px] text-muted pb-4">SKU пока нет</p>}
            <List>
              {p.skus.map((k) => (
                <Link key={k.id} to={`/sku/${k.id}`} className="flex items-center gap-3 min-h-16 py-2 -mx-4 px-4 active:bg-zinc-50">
                  <span className="flex-1 min-w-0">
                    <span className="block font-mono font-medium text-[14px]">{k.code}</span>
                    <span className="block text-[12px] text-muted truncate">
                      {k.name} · {k.pack}
                    </span>
                  </span>
                  {fefoOf(k.id) === 'expired' && <Pill tone="bad">просрочка</Pill>}
                  {fefoOf(k.id) === 'soon' && <Pill tone="warn">срок</Pill>}
                  <span className="font-mono text-[18px] tabular-nums">{k.boxes}</span>
                  <ChevronRight size={18} className="text-quiet" />
                </Link>
              ))}
            </List>
          </Panel>
        </Section>
      ))}
    </Page>
  );
}

function ProductForm({ onDone }) {
  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [error, setError] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    try {
      await api.post('/products', { name, category });
      onDone();
    } catch (err) {
      setError(err.message);
    }
  };
  return (
    <Panel className="p-4 rise">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Название товара">
          <input className={inputClass} placeholder="Лагман с говядиной" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Категория">
          <input className={inputClass} placeholder="Готовые блюда (реторт)" value={category} onChange={(e) => setCategory(e.target.value)} />
        </Field>
        <ErrorText>{error}</ErrorText>
        <Button className="w-full">Создать товар</Button>
      </form>
    </Panel>
  );
}

function SkuForm({ products, onDone }) {
  const [f, setF] = useState({ productId: products[0]?.id || '', code: '', name: '', pack: '' });
  const [error, setError] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    try {
      await api.post('/skus', { ...f, productId: Number(f.productId) });
      onDone();
    } catch (err) {
      setError(err.message);
    }
  };
  return (
    <Panel className="p-4 rise">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Товар">
          <select className={inputClass} value={f.productId} onChange={set('productId')}>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Артикул" hint="Должен совпадать с артикулом в ERP">
          <input className={`${inputClass} font-mono`} placeholder="LAG-300" value={f.code} onChange={set('code')} />
        </Field>
        <Field label="Название SKU">
          <input className={inputClass} placeholder="Лагман с говядиной, ламистер 300 г" value={f.name} onChange={set('name')} />
        </Field>
        <Field label="Вложение в коробку">
          <input className={inputClass} placeholder="30 шт" value={f.pack} onChange={set('pack')} />
        </Field>
        <ErrorText>{error}</ErrorText>
        <Button className="w-full">Создать SKU</Button>
      </form>
    </Panel>
  );
}
