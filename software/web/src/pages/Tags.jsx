// Метки без товара: сканер их уже видел, осталось сказать, что это. Можно привязать сразу несколько.
import { useState } from 'react';
import { Check, Keyboard, ScanLine, Tag } from 'lucide-react';
import { api, useApi, useStockEvents, fmtDateTime, plural } from '../api.js';
import { Page, Panel, Section, Button, ButtonLink, EmptyState, Epc, ErrorText, Field, List, Skeleton, inputClass } from '../components/ui.jsx';
import { BatchFields, emptyBatch } from '../components/stock.jsx';

const tagsText = (n) => `${n} ${plural(n, 'метка', 'метки', 'меток')}`;

export default function Tags() {
  const { data: tags, error: loadError, reload } = useApi('/tags/unknown');
  useStockEvents(reload);
  const { data: skus } = useApi('/skus');
  const [picked, setPicked] = useState([]);
  const [text, setText] = useState('');
  const [manual, setManual] = useState(false);
  const [batch, setBatch] = useState(emptyBatch());
  const [error, setError] = useState('');
  const [done, setDone] = useState('');

  const typed = text.split(/[\s,;]+/).filter(Boolean);
  const epcs = [...new Set([...picked, ...typed])];
  const toggle = (epc) => setPicked((p) => (p.includes(epc) ? p.filter((x) => x !== epc) : [...p, epc]));

  async function bind(e) {
    e.preventDefault();
    setError('');
    setDone('');
    try {
      const { bound } = await api.post('/boxes/bulk', { ...batch, skuId: Number(batch.skuId), epcs });
      setDone(`Привязано: ${tagsText(bound)}`);
      setPicked([]);
      setText('');
      reload();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <Page title="Метки" subtitle="Привязать к товару без документа" back="/more">
      <div className="grid grid-cols-2 gap-2">
        <ButtonLink to="/bind" icon={ScanLine}>
          Сканировать
        </ButtonLink>
        <Button variant="secondary" icon={Keyboard} aria-expanded={manual} onClick={() => setManual(!manual)}>
          Ввести EPC
        </Button>
      </div>
      {manual && (
        <Panel className="p-4">
          <Field label="EPC меток" hint="Через пробел или с новой строки">
            <textarea rows={3} className={`${inputClass} font-mono py-3`} value={text} onChange={(e) => setText(e.target.value)} />
          </Field>
        </Panel>
      )}
      {done && <p role="status" className="rounded-2xl bg-ok-wash text-ok text-[14px] p-3 flex gap-2 items-center"><Check size={18} /> {done}</p>}
      <ErrorText>{error || loadError}</ErrorText>

      <Section
        title="Сканер видел, но товара нет"
        aside={tags?.length > 1 && (
          <button type="button" className="text-[13px] text-accent min-h-11" onClick={() => setPicked(picked.length === tags.length ? [] : tags.map((t) => t.epc))}>
            {picked.length === tags.length ? 'Снять выбор' : 'Выбрать все'}
          </button>
        )}
      >
        {!tags && !loadError && <Skeleton rows={3} />}
        {tags && (
          <Panel className="px-4">
            {tags.length === 0 ? (
              <EmptyState icon={Tag} title="Неизвестных меток нет" hint="Они появятся здесь после сканирования." />
            ) : (
              <List>
                {tags.map((t) => (
                  <label key={t.epc} className="flex items-center gap-3 min-h-14 py-2 cursor-pointer">
                    <input type="checkbox" className="w-5 h-5 accent-accent shrink-0" checked={picked.includes(t.epc)} onChange={() => toggle(t.epc)} />
                    <span className="flex-1 min-w-0">
                      <Epc value={t.epc} />
                    </span>
                    <span className="text-[12px] text-muted shrink-0">{fmtDateTime(t.last_seen)}</span>
                  </label>
                ))}
              </List>
            )}
          </Panel>
        )}
      </Section>

      {epcs.length > 0 && (
        <Panel className="p-4 rise">
          <form onSubmit={bind} className="space-y-4">
            <BatchFields skus={skus} value={batch} onChange={setBatch} />
            <Button variant="accent" icon={Tag} className="w-full" disabled={!batch.skuId}>
              Привязать {tagsText(epcs.length)}
            </Button>
            <p className="text-[12px] text-muted">Коробки встанут на остаток, но ERP о них не узнает. Если товар приехал от поставщика, оформите приход.</p>
          </form>
        </Panel>
      )}
    </Page>
  );
}
