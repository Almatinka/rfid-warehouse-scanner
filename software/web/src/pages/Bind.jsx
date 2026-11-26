// Привязка метки к SKU: «отсканируй метку → выбери SKU → сохрани».
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Check, ScanLine, TriangleAlert } from 'lucide-react';
import { api, useApi, useSocket, useDevices, getSavedDevice } from '../api.js';
import { Page, Panel, Button, ErrorText, FefoBadge, Field, inputClass, Epc, LiveDot } from '../components/ui.jsx';

const today = () => new Date().toISOString().slice(0, 10);
const plusDays = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

// Шаги сверху: где оператор сейчас.
function Steps({ step }) {
  const items = ['Метка', 'SKU и партия', 'Готово'];
  return (
    <ol className="grid grid-cols-3 gap-2">
      {items.map((label, i) => {
        const state = i < step ? 'done' : i === step ? 'now' : 'next';
        return (
          <li key={label} className="text-[12px]">
            <div className={`h-1 rounded-full mb-2 transition-colors duration-300 ${state === 'next' ? 'bg-line' : 'bg-accent'}`} />
            <span className={state === 'now' ? 'text-ink font-medium' : 'text-muted'}>
              <span className="font-mono">{i + 1}</span> {label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export default function Bind() {
  const [params] = useSearchParams();
  const devices = useDevices();
  const deviceId = getSavedDevice() || devices[0]?.id || 'sim-01';
  const { data: skus } = useApi('/skus');

  const [sessionId, setSessionId] = useState(null);
  const [tag, setTag] = useState(null); // { epc, rssi }
  const [existing, setExisting] = useState(null); // коробка, если метка уже известна
  const [form, setForm] = useState({ skuId: params.get('sku') || '', batch: '', producedAt: today(), expiresAt: plusDays(365), location: '' });
  const [saved, setSaved] = useState(null);
  const [error, setError] = useState('');
  const sessionRef = useRef(null);

  async function scan() {
    setError('');
    setSaved(null);
    setTag(null);
    setExisting(null);
    try {
      const s = await api.post('/sessions', { mode: 'bind', deviceId });
      setSessionId(s.id);
      sessionRef.current = s.id;
    } catch (e) {
      setError(e.message);
    }
  }

  // Уходим со страницы — закрываем сессию привязки.
  useEffect(() => () => sessionRef.current && api.post(`/sessions/${sessionRef.current}/finish`).catch(() => {}), []);

  // Берём метку с самым сильным сигналом — это та, к которой поднесли сканер.
  useSocket(
    'tags:live',
    useCallback(
      (msg) => {
        if (!sessionId || msg.sessionId !== sessionId) return;
        const best = msg.tags.reduce((a, b) => ((b.rssi ?? 0) > (a.rssi ?? -999) ? b : a), { rssi: -999 });
        setTag((cur) => (!cur || best.epc === cur.epc || (best.rssi ?? 0) > cur.rssi + 6 ? { epc: best.epc, rssi: best.rssi ?? 0 } : cur));
      },
      [sessionId]
    )
  );

  // Проверяем, не привязана ли метка уже.
  useEffect(() => {
    if (!tag?.epc) return;
    api.get(`/boxes/${tag.epc}`).then(setExisting, () => setExisting(null));
  }, [tag?.epc]);

  async function save() {
    setError('');
    try {
      const box = await api.post('/boxes', { epc: tag.epc, ...form, skuId: Number(form.skuId) });
      setSaved(box);
      await api.post(`/sessions/${sessionId}/finish`);
      sessionRef.current = null;
      setSessionId(null);
    } catch (e) {
      setError(e.message);
    }
  }

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const step = saved ? 2 : tag ? 1 : 0;
  const waiting = sessionId && !tag;

  return (
    <Page title="Привязка меток" subtitle={`Сканер ${deviceId}`} back="/catalog">
      <Steps step={step} />

      {!tag && !saved && (
        <Panel className="p-5">
          <div className="flex flex-col items-center text-center py-4">
            <div className={`w-20 h-20 rounded-full grid place-items-center mb-4 ${waiting ? 'bg-accent-wash text-accent' : 'bg-zinc-100 text-muted'}`}>
              <ScanLine size={34} strokeWidth={1.6} />
            </div>
            <div className="font-medium text-[17px]">{waiting ? 'Поднесите сканер к коробке' : 'Отсканируйте новую коробку'}</div>
            <p className="text-[14px] text-muted mt-1 max-w-[32ch]">
              {waiting ? 'Возьмём метку с самым сильным сигналом — ту, что ближе всего.' : 'Нажмите кнопку, затем курок на сканере.'}
            </p>
            {waiting && (
              <div className="flex items-center gap-2 text-[13px] text-accent mt-3">
                <LiveDot tone="accent" /> жду метку
              </div>
            )}
          </div>
          <Button className="w-full" icon={ScanLine} onClick={scan}>
            {waiting ? 'Повторить' : 'Сканировать метку'}
          </Button>
        </Panel>
      )}

      {saved && (
        <Panel className="p-5 rise">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-full bg-ok-wash text-ok grid place-items-center shrink-0">
              <Check size={22} />
            </div>
            <div className="min-w-0">
              <div className="font-medium">Метка привязана</div>
              <Epc value={saved.epc} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 mt-4">
            <Link to={`/box/${saved.epc}`} className="min-h-12 rounded-[14px] border border-line grid place-items-center font-medium active:scale-[0.985] transition">
              Карточка
            </Link>
            <Button icon={ScanLine} onClick={scan}>
              Следующая
            </Button>
          </div>
        </Panel>
      )}

      {tag && !saved && (
        <Panel className="p-4 rise space-y-4">
          <div>
            <div className="text-[13px] text-muted mb-1">Метка</div>
            <Epc value={tag.epc} className="text-[14px]" />
            <div className="text-[12px] text-quiet font-mono mt-0.5">{tag.rssi ? `${tag.rssi} dBm` : 'без RSSI (RC522)'}</div>
          </div>
          {existing && (
            <div className="flex gap-2 text-[14px] text-warn bg-warn-wash rounded-2xl p-3">
              <TriangleAlert size={18} className="shrink-0 mt-0.5" />
              <div>
                Уже привязана к <span className="font-mono font-medium">{existing.sku_code}</span>, партия{' '}
                <span className="font-mono">{existing.batch}</span> <FefoBadge fefo={existing.fefo} expiresAt={existing.expires_at} />
                <div className="text-[12px] mt-1">Сохранение перепривяжет её к выбранному SKU.</div>
              </div>
            </div>
          )}

          <Field label="SKU">
            <select className={inputClass} value={form.skuId} onChange={set('skuId')}>
              <option value="">Выберите SKU</option>
              {skus?.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} · {s.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Партия" hint="Как на этикетке коробки">
            <input className={inputClass} value={form.batch} onChange={set('batch')} placeholder="PLV-250-261110" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Произведено">
              <input type="date" className={inputClass} value={form.producedAt} onChange={set('producedAt')} />
            </Field>
            <Field label="Годен до">
              <input type="date" className={inputClass} value={form.expiresAt} onChange={set('expiresAt')} />
            </Field>
          </div>
          <Field label="Место">
            <input className={inputClass} value={form.location} onChange={set('location')} placeholder="Стеллаж C-1" />
          </Field>
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <Button variant="accent" icon={Check} disabled={!form.skuId} onClick={save}>
              Сохранить привязку
            </Button>
            <Button variant="secondary" onClick={scan}>
              Заново
            </Button>
          </div>
        </Panel>
      )}
      <ErrorText>{error}</ErrorText>
    </Page>
  );
}
