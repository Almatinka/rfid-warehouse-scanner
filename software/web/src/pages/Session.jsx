// Живой экран сессии: счётчик меток через Socket.IO. Для режима поиска — индикатор близости.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { ScanLine, Volume2, VolumeX, FileText } from 'lucide-react';
import { api, useApi, useSocket, useDevices, fmtDate } from '../api.js';
import {
  Page, Panel, Section, Button, Metric, TagRow, List, EmptyState, MODES, LedDot, LiveDot, Pill, ErrorText,
  Skeleton, TickNumber, Progress, Epc,
} from '../components/ui.jsx';

export default function Session() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data: session, setData } = useApi(`/sessions/${id}`);
  const devices = useDevices();
  const [error, setError] = useState('');

  useSocket(
    'session:update',
    useCallback((msg) => {
      if (msg.sessionId === Number(id)) setData((s) => (s ? { ...s, stats: msg.stats } : s));
    }, [id, setData])
  );
  useSocket(
    'session:changed',
    useCallback((s) => {
      if (s.id === Number(id)) setData((old) => (old ? { ...old, ...s } : old));
    }, [id, setData])
  );

  if (!session)
    return (
      <Page title="Сессия" back="/scan">
        <Skeleton rows={4} />
      </Page>
    );
  if (session.document_id) return <Navigate to={`/documents/${session.document_id}`} replace />;
  if (session.mode === 'bind') return <Navigate to={`/session/${id}/report`} replace />;

  const mode = MODES[session.mode];
  const finished = session.status === 'finished';
  const device = devices.find((d) => d.id === session.device_id);

  async function finish() {
    try {
      await api.post(`/sessions/${id}/finish`);
      navigate(`/session/${id}/report`);
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <Page
      title={mode.title}
      subtitle={
        <span className="inline-flex items-center gap-2">
          <span className="font-mono">№{id}</span> · {session.device_id} · <LedDot mode={session.mode} /> {mode.ledName}
        </span>
      }
      back="/scan"
      action={finished ? <Pill>завершена</Pill> : <Pill tone="accent"><LiveDot tone="accent" /> идёт</Pill>}
      footer={
        finished ? (
          <Button className="w-full" icon={FileText} onClick={() => navigate(`/session/${id}/report`)}>
            Открыть отчёт
          </Button>
        ) : (
          <Button className="w-full" onClick={finish}>
            Завершить и показать отчёт
          </Button>
        )
      }
    >
      {!finished && <TriggerHint device={device} mode={session.mode} />}
      {session.mode === 'find' ? <FindView session={session} /> : <LiveCounts stats={session.stats} mode={session.mode} />}
      <ErrorText>{error}</ErrorText>
    </Page>
  );
}

// Подсказка, что делает оператор прямо сейчас (по статусу устройства из MQTT).
function TriggerHint({ device, mode }) {
  if (!device) return null;
  if (!device.online) return <ErrorText>Устройство офлайн — метки не придут, пока оно не переподключится.</ErrorText>;
  const text = device.trigger
    ? 'Курок нажат — сканер читает метки'
    : mode === 'find'
      ? 'Зажмите курок и водите сканером вдоль стеллажа'
      : 'Зажмите курок и пройдите вдоль стеллажа';
  return (
    <div className={`flex items-center gap-3 rounded-2xl px-4 min-h-12 text-[14px] ${device.trigger ? 'bg-warn-wash text-warn' : 'bg-zinc-200/50 text-muted'}`}>
      {device.trigger ? <LiveDot tone="warn" /> : <ScanLine size={18} />}
      {text}
    </div>
  );
}

function LiveCounts({ stats, mode }) {
  const expected = stats.expectedTotal;
  return (
    <>
      <Panel className="p-5">
        <div className="text-[13px] text-muted">Уникальных меток</div>
        <div className="flex items-baseline gap-3 mt-1">
          <TickNumber value={stats.unique} className="text-[clamp(56px,18vw,88px)] leading-none font-medium tracking-[-0.04em]" />
          {expected != null && <span className="font-mono text-[20px] text-quiet">/ {expected}</span>}
        </div>
        {expected != null && <Progress value={stats.known / expected} className="mt-4" />}
        <div className="text-[13px] text-muted mt-3">
          {expected != null ? 'ожидается по ERP · ' : ''}
          <span className="font-mono">{stats.reads}</span> чтений
        </div>
      </Panel>

      <div className="grid grid-cols-2 gap-3">
        <Metric label="известных коробок" value={stats.known} tone="ok" />
        <Metric label="неизвестных меток" value={stats.unknown} tone={stats.unknown ? 'bad' : 'neutral'} />
      </div>

      <Section title={mode === 'inventory' ? 'По SKU — найдено из ожидаемого' : 'По SKU'}>
        <Panel className="px-4">
          {stats.bySku.length === 0 ? (
            <EmptyState icon={ScanLine} title="Ждём метки" hint="Как только сканер что-то прочитает, здесь появятся SKU." />
          ) : (
            <List>
              {stats.bySku.map((s, i) => {
                const done = s.expected != null && s.count >= s.expected;
                return (
                  <div key={s.code} className="rise py-3" style={{ '--i': i }}>
                    <div className="flex items-baseline gap-2">
                      <span className="font-mono font-medium text-[14px]">{s.code}</span>
                      <span className="text-[13px] text-muted truncate flex-1">{s.name}</span>
                      <span className="font-mono text-[15px] tabular-nums">
                        <span className={done ? 'text-ok' : ''}>{s.count}</span>
                        {s.expected != null && <span className="text-quiet"> / {s.expected}</span>}
                      </span>
                    </div>
                    {s.expected ? <Progress value={s.count / s.expected} tone={done ? 'ok' : 'accent'} className="mt-2" /> : null}
                  </div>
                );
              })}
            </List>
          )}
        </Panel>
      </Section>

      {stats.recent.length > 0 && (
        <Section title="Последние метки">
          <Panel className="px-4">
            <List>
              {stats.recent.slice(0, 8).map((t, i) => (
                <TagRow key={t.epc} tag={t} index={i} extra={<span className="font-mono text-[12px] text-quiet">{t.last_rssi ?? '—'} dBm</span>} />
              ))}
            </List>
          </Panel>
        </Section>
      )}
    </>
  );
}

const RING = 2 * Math.PI * 88; // длина окружности кольца близости

// Индикатор близости + (по желанию) писк прямо в телефоне через Web Audio.
function FindView({ session }) {
  const [hit, setHit] = useState(null);
  const [sound, setSound] = useState(false);
  const audio = useRef(null);

  useSocket(
    'find:update',
    useCallback((m) => {
      if (m.sessionId === session.id) setHit(m);
    }, [session.id])
  );

  const periodMs = hit?.periodMs || 0;
  useEffect(() => {
    if (!sound || !periodMs) return;
    audio.current = audio.current || new AudioContext();
    const ctx = audio.current;
    const t = setInterval(() => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = 2700;
      gain.gain.value = 0.1;
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.03);
    }, periodMs);
    return () => clearInterval(t);
  }, [sound, periodMs]);

  const level = hit?.level || 0;
  const pct = Math.round(level * 100);
  const label = !hit?.epc ? 'Цели нет в эфире' : level > 0.8 ? 'Совсем рядом' : level > 0.5 ? 'Близко' : level > 0.2 ? 'Теплее' : 'Далеко';

  return (
    <>
      <Panel className="p-5">
        <div className="text-[13px] text-muted">Ищем</div>
        <div className="font-medium">
          <span className="font-mono">{session.target_sku_code}</span> <span className="text-muted">{session.target_sku_name}</span>
        </div>

        {/* Кольцо близости. Волна пульсирует с реальным периодом писка. */}
        <div className="relative w-[220px] h-[220px] mx-auto my-6">
          {periodMs > 0 && (
            <span className="beep-wave absolute inset-0 rounded-full border-2 border-accent/50" style={{ '--period': `${periodMs}ms` }} />
          )}
          <svg viewBox="0 0 200 200" className="absolute inset-0 -rotate-90">
            <circle cx="100" cy="100" r="88" fill="none" stroke="#e4e4e7" strokeWidth="10" />
            <circle
              cx="100"
              cy="100"
              r="88"
              fill="none"
              stroke="var(--color-accent)"
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={RING}
              strokeDashoffset={RING * (1 - level)}
              style={{ transition: 'stroke-dashoffset 400ms var(--ease-spring)' }}
            />
          </svg>
          <div className="absolute inset-0 grid place-items-center text-center">
            <div>
              <div className="font-mono text-[52px] leading-none font-medium tracking-[-0.04em]">
                {pct}
                <span className="text-[24px] text-quiet">%</span>
              </div>
              <div className="text-[14px] font-medium mt-1">{label}</div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Metric label="RSSI, dBm" value={hit?.rssi ?? '—'} />
          <Metric label="писк, мс" value={periodMs || '—'} tone={periodMs ? 'accent' : 'neutral'} />
        </div>
      </Panel>

      {hit?.box && (
        <Panel className="p-4 rise">
          <div className="text-[13px] text-muted mb-1">Ближайшая подходящая коробка</div>
          <Epc value={hit.box.epc} />
          <div className="text-[14px] mt-2">
            Партия <span className="font-mono">{hit.box.batch}</span>
          </div>
          <div className="text-[14px] text-muted">
            годен до <span className="font-mono">{fmtDate(hit.box.expires_at)}</span> · {hit.box.location}
          </div>
        </Panel>
      )}

      <Button variant="secondary" className="w-full" icon={sound ? VolumeX : Volume2} onClick={() => setSound((s) => !s)}>
        {sound ? 'Выключить звук в телефоне' : 'Пищать и в телефоне'}
      </Button>
    </>
  );
}
