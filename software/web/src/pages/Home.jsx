// Главная: устройство, выбор режима и старт сессии.
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Battery, ChevronRight, Cpu, Power, Radar, Wifi } from 'lucide-react';
import { api, useApi, useDevices, getSavedDevice, saveDevice, fmtDateTime } from '../api.js';
import {
  Page, Panel, Section, Button, MODES, LedDot, LiveDot, Pill, ErrorText, EmptyState, Field, inputClass, List,
} from '../components/ui.jsx';

export default function Home() {
  const navigate = useNavigate();
  const devices = useDevices();
  const [deviceId, setDeviceId] = useState(getSavedDevice());
  const [findSku, setFindSku] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const { data: skus } = useApi('/skus');
  const { data: active } = useApi('/sessions/active');

  // Если сохранённого устройства нет в списке — берём первое онлайн.
  useEffect(() => {
    if (!devices.length) return;
    if (!devices.some((d) => d.id === deviceId)) {
      const first = devices.find((d) => d.online) || devices[0];
      setDeviceId(first.id);
    }
  }, [devices, deviceId]);

  const device = devices.find((d) => d.id === deviceId);

  async function start(mode) {
    if (mode === 'bind') return navigate('/bind');
    setError('');
    setBusy(mode);
    try {
      saveDevice(deviceId);
      const s = await api.post('/sessions', { mode, deviceId, targetSkuId: mode === 'find' ? Number(findSku) : undefined });
      navigate(`/session/${s.id}`);
    } catch (e) {
      setError(e.message);
      setBusy('');
    }
  }

  const noDevice = !deviceId;

  return (
    <Page title="Сканер" subtitle="Выберите режим — устройство переключится само">
      <DeviceStrip devices={devices} device={device} deviceId={deviceId} onChange={(id) => (setDeviceId(id), saveDevice(id))} />

      {active?.length > 0 && (
        <Link to={active[0].document_id ? `/documents/${active[0].document_id}` : `/session/${active[0].id}`} className="rise flex items-center gap-3 rounded-[20px] bg-accent-wash p-4 active:scale-[0.99] transition">
          <LiveDot tone="accent" />
          <div className="flex-1 min-w-0">
            <div className="font-medium text-accent">
              Идёт {MODES[active[0].mode]?.title.toLowerCase()} №<span className="font-mono">{active[0].id}</span>
            </div>
            <div className="text-[13px] text-muted">на устройстве {active[0].device_id}</div>
          </div>
          <ChevronRight size={20} className="text-accent" />
        </Link>
      )}

      <ErrorText>{error}</ErrorText>

      {/* Асимметричная сетка: главный режим — большая тёмная плитка, вторичные — маленькие */}
      <div className="grid grid-cols-2 gap-3">
        <ModeTile mode="inventory" primary disabled={noDevice || !!busy} busy={busy === 'inventory'} onClick={() => start('inventory')} className="col-span-2" />
        <ModeTile mode="count" disabled={noDevice || !!busy} busy={busy === 'count'} onClick={() => start('count')} />
        <ModeTile mode="bind" disabled={false} onClick={() => start('bind')} />
      </div>

      <Panel className="p-4">
        <div className="flex items-center gap-3 mb-3">
          <div className="w-10 h-10 rounded-xl bg-zinc-100 grid place-items-center">
            <Radar size={20} strokeWidth={1.9} />
          </div>
          <div className="flex-1">
            <div className="font-medium flex items-center gap-2">
              Поиск коробки <LedDot mode="find" />
            </div>
            <div className="text-[13px] text-muted">Сканер пищит тем чаще, чем ближе коробка</div>
          </div>
        </div>
        <div className="grid grid-cols-[1fr_auto] gap-2 items-end">
          <Field label="Что ищем">
            <select className={inputClass} value={findSku} onChange={(e) => setFindSku(e.target.value)}>
              <option value="">Выберите SKU</option>
              {skus?.map((s) => (
                <option key={s.id} value={s.id} disabled={!s.boxes}>
                  {s.code} · {s.boxes} кор.
                </option>
              ))}
            </select>
          </Field>
          <Button variant="primary" disabled={!findSku || !!busy || noDevice} onClick={() => start('find')}>
            Искать
          </Button>
        </div>
      </Panel>

      <RecentSessions />
    </Page>
  );
}

function DeviceStrip({ devices, device, deviceId, onChange }) {
  if (!devices.length)
    return (
      <Panel>
        <EmptyState
          icon={Cpu}
          title="Сканер не подключён"
          hint="Включите сканер и проверьте, что он в той же сети Wi-Fi. Без него можно запустить симулятор: npm run sim."
        />
      </Panel>
    );
  return (
    <Panel className="p-4">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-zinc-100 grid place-items-center shrink-0">
          <Cpu size={20} strokeWidth={1.9} />
        </div>
        <select
          className="flex-1 min-w-0 min-h-11 bg-transparent font-medium text-[16px] outline-none"
          value={deviceId}
          onChange={(e) => onChange(e.target.value)}
          aria-label="Устройство"
        >
          {devices.map((d) => (
            <option key={d.id} value={d.id}>
              {d.id}
            </option>
          ))}
        </select>
        {device && (device.online ? <Pill tone="ok"><LiveDot /> онлайн</Pill> : device.sleep ? <Pill>спит</Pill> : <Pill tone="bad">офлайн</Pill>)}
      </div>
      {device && (
        <div className="flex flex-wrap gap-2 mt-3 pl-[52px]">
          {device.reader && <Pill>{device.reader}</Pill>}
          {device.battery != null && (
            <Pill>
              <Battery size={14} /> <span className="font-mono">{device.battery}%</span>
            </Pill>
          )}
          {device.online && device.wifiRssi < 0 && (
            <Pill tone={device.wifiRssi < -75 ? 'bad' : device.wifiRssi < -67 ? 'warn' : undefined}>
              <Wifi size={14} /> {device.wifiRssi < -75 ? 'слабый сигнал' : device.wifiRssi < -67 ? 'средний сигнал' : 'хороший сигнал'}{' '}
              <span className="font-mono">{device.wifiRssi} дБм</span>
            </Pill>
          )}
          {device.trigger && <Pill tone="warn">курок нажат</Pill>}
          {device.mode && device.mode !== 'idle' && (
            <Pill tone="accent">
              <LedDot mode={device.mode} /> {MODES[device.mode]?.title}
            </Pill>
          )}
        </div>
      )}
      {device?.sleep && !device.online && (
        <p className="mt-3 pl-[52px] text-[14px] text-muted">Нажмите курок, чтобы включить сканер.</p>
      )}
      {/* Поле sleep присылает только прошивка, которая умеет засыпать. */}
      {device?.online && device.sleep === false && (
        <div className="mt-3 pl-[52px]">
          <Button variant="secondary" onClick={() => api.post(`/devices/${device.id}/cmd`, { cmd: 'sleep' })}>
            <Power size={16} /> Выключить сканер
          </Button>
        </div>
      )}
    </Panel>
  );
}

function ModeTile({ mode, primary, onClick, disabled, busy, className = '' }) {
  const m = MODES[mode];
  const Icon = m.icon;
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`group text-left rounded-[20px] p-4 transition duration-200 ease-[var(--ease-spring)] active:translate-y-px active:scale-[0.985] disabled:opacity-40 ${
        primary ? 'bg-ink text-white min-h-40 flex flex-col justify-between' : 'bg-surface border border-line shadow-[var(--shadow-panel)] min-h-32 flex flex-col justify-between'
      } ${className}`}
    >
      <div className="flex items-start justify-between">
        <div className={`w-11 h-11 rounded-xl grid place-items-center ${primary ? 'bg-white/10' : 'bg-zinc-100'}`}>
          <Icon size={22} strokeWidth={1.9} />
        </div>
        <LedDot mode={mode} />
      </div>
      <div>
        <div className={`font-semibold tracking-[-0.01em] ${primary ? 'text-[22px]' : 'text-[16px]'}`}>{busy ? 'Запускаем…' : m.title}</div>
        <div className={`text-[13px] ${primary ? 'text-white/60' : 'text-muted'}`}>{m.hint}</div>
      </div>
    </button>
  );
}

function RecentSessions() {
  const { data } = useApi('/sessions?limit=4');
  if (!data?.length) return null;
  return (
    <Section title="Последние сессии" aside={<Link to="/history" className="text-[13px] text-accent min-h-11 inline-flex items-center">Все</Link>}>
      <Panel className="px-4">
        <List>
          {data.map((s, i) => {
            const m = MODES[s.mode];
            return (
              <Link
                key={s.id}
                to={s.document_id ? `/documents/${s.document_id}` : s.status === 'active' ? `/session/${s.id}` : `/session/${s.id}/report`}
                className="rise flex items-center gap-3 min-h-14 py-2"
                style={{ '--i': i }}
              >
                <m.icon size={18} strokeWidth={1.9} className="text-muted shrink-0" />
                <div className="flex-1 min-w-0">
                  <div className="text-[14px] font-medium truncate">
                    {m.title} <span className="font-mono text-muted">№{s.id}</span>
                  </div>
                  <div className="text-[12px] text-muted">{fmtDateTime(s.started_at)}</div>
                </div>
                {s.status === 'active' ? <Pill tone="accent"><LiveDot tone="accent" /> идёт</Pill> : <span className="font-mono text-[14px] text-muted">{s.unique_tags}</span>}
              </Link>
            );
          })}
        </List>
      </Panel>
    </Section>
  );
}
