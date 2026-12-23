// UI-примитивы по web/DESIGN.md. Страницы собираются только из них, чтобы стиль был единым.
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, ClipboardCheck, Hash, PackagePlus, PackageCheck, Radar, Tag, TriangleAlert, Check } from 'lucide-react';
import { daysLeft, fmtDate } from '../api.js';
import { downloadFromApi } from '../demo/DemoBits.jsx';

// Режимы сканера. led — цвет светодиода на устройстве (показываем маленькой точкой).
// Цвета как на сканере: три отдельных светодиода, красный, зелёный и жёлтый.
const ALL = 'linear-gradient(90deg, #dc2626 33%, #22c55e 33% 66%, #eab308 66%)';
export const MODES = {
  inventory: { title: 'Инвентаризация', hint: 'Сверка с остатками ERP', icon: ClipboardCheck, led: '#eab308', ledName: 'жёлтый' },
  count: { title: 'Подсчёт', hint: 'Что и сколько', icon: Hash, led: '#22c55e', ledName: 'зелёный' },
  find: { title: 'Поиск коробки', hint: 'Пищит чаще — ближе', icon: Radar, led: 'linear-gradient(90deg, #dc2626 50%, #eab308 50%)', ledName: 'красный и жёлтый' },
  bind: { title: 'Привязка меток', hint: 'Метка → SKU', icon: Tag, led: ALL, ledName: 'все три' },
  // Сканирование в документ. На устройстве это режимы bind и count, поэтому и цвета те же.
  receive: { title: 'Приёмка', hint: 'Метки идут в приход', icon: PackagePlus, led: ALL, ledName: 'все три' },
  pick: { title: 'Сбор по документу', hint: 'Метки идут в документ', icon: PackageCheck, led: '#22c55e', ledName: 'зелёный' },
};

export function LedDot({ mode }) {
  const m = MODES[mode];
  if (!m) return null;
  return (
    <span
      title={`Светодиод: ${m.ledName}`}
      className="inline-block w-2 h-2 rounded-full ring-1 ring-black/10 shrink-0"
      style={{ background: m.led }}
    />
  );
}

export function LiveDot({ tone = 'ok' }) {
  const colors = { ok: 'text-ok', accent: 'text-accent', warn: 'text-warn', bad: 'text-bad' };
  return <span className={`live-dot ${colors[tone]}`} />;
}

// Страница: липкий заголовок + контент. back — куда ведёт стрелка назад. wide — для сводок и таблиц на десктопе.
export function Page({ title, subtitle, back, action, children, footer, wide }) {
  const navigate = useNavigate();
  const width = wide ? 'max-w-2xl lg:max-w-5xl' : 'max-w-2xl';
  return (
    <div className="min-h-[100dvh] pb-32 lg:pb-12">
      <header className="sticky top-0 z-10 bg-canvas/85 backdrop-blur-md border-b border-line/80">
        <div className={`${width} mx-auto px-4 h-16 flex items-center gap-2`}>
          {back && (
            <button
              onClick={() => (window.history.length > 1 ? navigate(-1) : navigate(back))}
              className="-ml-2 w-11 h-11 grid place-items-center rounded-xl text-muted hover:text-ink active:bg-line/60 transition"
              aria-label="Назад"
            >
              <ArrowLeft size={22} strokeWidth={2} />
            </button>
          )}
          <div className="flex-1 min-w-0">
            <h1 className="text-[22px] leading-tight font-semibold tracking-[-0.02em] truncate">{title}</h1>
            {subtitle && <div className="text-[13px] text-muted truncate">{subtitle}</div>}
          </div>
          {action}
        </div>
      </header>
      <main className={`${width} mx-auto px-4 pt-5 space-y-5 ${footer ? 'pb-20' : ''}`}>{children}</main>
      {footer && (
        // Главное действие экрана — над нижней навигацией, чтобы не листать до него.
        <div className="fixed inset-x-0 bottom-[calc(64px+env(safe-area-inset-bottom))] lg:bottom-0 lg:left-60 z-10 pointer-events-none">
          <div className={`${width} mx-auto px-4 pb-3 pt-6 bg-gradient-to-t from-canvas via-canvas/90 to-transparent pointer-events-auto`}>
            {footer}
          </div>
        </div>
      )}
    </div>
  );
}

export function Panel({ children, className = '', ...props }) {
  return (
    <section className={`bg-surface rounded-[20px] border border-line shadow-[var(--shadow-panel)] ${className}`} {...props}>
      {children}
    </section>
  );
}

// Блок с подписью сверху (без карточки) — для списков и групп.
export function Section({ title, aside, children, className = '' }) {
  return (
    <section className={className}>
      {(title || aside) && (
        <div className="flex items-baseline justify-between mb-2 px-1">
          <h2 className="text-[13px] font-medium text-muted">{title}</h2>
          {aside}
        </div>
      )}
      {children}
    </section>
  );
}

const BUTTON = {
  primary: 'bg-ink text-white hover:bg-zinc-800',
  accent: 'bg-accent text-white hover:bg-accent-ink',
  secondary: 'bg-surface text-ink border border-line hover:border-zinc-300',
  danger: 'bg-bad text-white hover:brightness-95',
  quiet: 'bg-transparent text-muted hover:text-ink',
};

export function Button({ children, variant = 'primary', icon: Icon, className = '', ...props }) {
  return (
    <button
      className={`min-h-12 rounded-[14px] px-4 inline-flex items-center justify-center gap-2 font-medium transition duration-200 ease-[var(--ease-spring)] active:translate-y-px active:scale-[0.985] disabled:opacity-40 disabled:pointer-events-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${BUTTON[variant]} ${className}`}
      {...props}
    >
      {Icon && <Icon size={18} strokeWidth={2} />}
      {children}
    </button>
  );
}

export function ButtonLink({ to, children, variant = 'secondary', icon: Icon, className = '', ...props }) {
  // В демо-сборке /api не существует на хостинге: файл берём через перехваченный fetch
  const demoDownload = import.meta.env.VITE_DEMO && to.startsWith('/api');
  const El = demoDownload ? 'button' : to.startsWith('/api') || to.startsWith('http') ? 'a' : Link;
  const linkProps = demoDownload
    ? { type: 'button', onClick: () => downloadFromApi(to) }
    : El === 'a'
      ? { href: to }
      : { to };
  return (
    <El
      {...linkProps}
      className={`min-h-12 rounded-[14px] px-4 inline-flex items-center justify-center gap-2 font-medium transition active:translate-y-px active:scale-[0.985] ${BUTTON[variant]} ${className}`}
      {...props}
    >
      {Icon && <Icon size={18} strokeWidth={2} />}
      {children}
    </El>
  );
}

// Опасное действие подтверждается вторым нажатием (вместо confirm() — он неудобен на телефоне).
export function ConfirmButton({ children, confirmText, onConfirm, variant = 'primary', icon, disabled, className = '' }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 6000); // не подтвердили за 6 с — отменяем
    return () => clearTimeout(t);
  }, [armed]);
  if (!armed)
    return (
      <Button variant={variant} icon={icon} disabled={disabled} className={className} onClick={() => setArmed(true)}>
        {children}
      </Button>
    );
  return (
    <div className={`grid grid-cols-[1fr_auto] gap-2 ${className}`}>
      <Button variant="danger" icon={Check} onClick={() => (setArmed(false), onConfirm())}>
        {confirmText}
      </Button>
      <Button variant="secondary" onClick={() => setArmed(false)}>
        Отмена
      </Button>
    </div>
  );
}

const TONES = {
  neutral: 'bg-zinc-100 text-ink',
  ok: 'bg-ok-wash text-ok',
  warn: 'bg-warn-wash text-warn',
  bad: 'bg-bad-wash text-bad',
  accent: 'bg-accent-wash text-accent',
};

export function Metric({ label, value, tone = 'neutral', big = false, className = '' }) {
  return (
    <div className={`rounded-2xl p-4 flex flex-col justify-between ${TONES[tone]} ${className}`}>
      <div className={`font-mono tabular-nums font-medium tracking-tight ${big ? 'text-5xl' : 'text-[28px]'}`}>{value}</div>
      <div className="text-[13px] opacity-80 mt-1">{label}</div>
    </div>
  );
}

export function Pill({ tone = 'neutral', children, className = '' }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium whitespace-nowrap ${TONES[tone]} ${className}`}>
      {children}
    </span>
  );
}

// Срок годности для FEFO.
export function FefoBadge({ fefo, expiresAt }) {
  const d = daysLeft(expiresAt);
  if (fefo === 'expired') return <Pill tone="bad">просрочено</Pill>;
  if (fefo === 'soon') return <Pill tone="warn"><span className="font-mono">{d}</span> дн</Pill>;
  if (fefo === 'ok') return <span className="text-[12px] text-muted font-mono">{fmtDate(expiresAt)}</span>;
  return null;
}

// EPC: хвост выделен — оператор сверяет последние символы.
export function Epc({ value, className = '' }) {
  if (!value) return null;
  const tail = value.slice(-6);
  return (
    <span className={`font-mono text-[12px] break-all ${className}`}>
      <span className="text-quiet">{value.slice(0, -6)}</span>
      <span className="text-ink">{tail}</span>
    </span>
  );
}

// Строка метки в списке. Ведёт на карточку коробки, если коробка известна.
export function TagRow({ tag, extra, index = 0 }) {
  const known = !!tag.sku_code;
  // Полоса слева — состояние коробки: неизвестна/просрочена — красная, срок близко — жёлтая.
  const bar = !known || tag.fefo === 'expired' ? 'bg-bad/70' : tag.fefo === 'soon' ? 'bg-warn/70' : 'bg-ok/60';
  const body = (
    <div className="rise flex items-center gap-3 py-3 min-h-14" style={{ '--i': index }}>
      <span className={`w-1.5 h-8 rounded-full shrink-0 ${bar}`} />
      <div className="flex-1 min-w-0">
        <div className="text-[14px] truncate">
          {known ? (
            <>
              <span className="font-mono font-medium">{tag.sku_code}</span> <span className="text-muted">{tag.sku_name}</span>
            </>
          ) : (
            <span className="text-bad font-medium">Неизвестная метка</span>
          )}
        </div>
        <Epc value={tag.epc} />
      </div>
      <div className="text-right shrink-0 flex flex-col items-end gap-1">
        {tag.expires_at && <FefoBadge fefo={tag.fefo} expiresAt={tag.expires_at} />}
        {extra}
      </div>
    </div>
  );
  return tag.box_id ? (
    <Link to={`/box/${tag.epc}`} className="block active:bg-zinc-50 -mx-4 px-4">
      {body}
    </Link>
  ) : (
    <div className="-mx-4 px-4">{body}</div>
  );
}

export function List({ children }) {
  return <div className="divide-y divide-line">{children}</div>;
}

// options: [[key, label, count?], ...] — count выводится моноширинным под подписью.
export function Segmented({ options, value, onChange }) {
  return (
    <div className="flex gap-1 p-1 bg-zinc-200/60 rounded-2xl overflow-x-auto [scrollbar-width:none]">
      {options.map(([key, label, count]) => (
        <button
          key={key}
          type="button"
          aria-pressed={value === key}
          onClick={() => onChange(key)}
          className={`flex-1 shrink-0 min-h-11 rounded-xl px-2 py-1 text-[13px] font-medium leading-tight transition duration-200 ease-[var(--ease-spring)] ${
            value === key ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink'
          }`}
        >
          <span className="block whitespace-nowrap">{label}</span>
          {count != null && <span className="block font-mono text-[12px] opacity-70">{count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Field({ label, hint, children }) {
  return (
    <label className="block">
      <span className="block text-[13px] font-medium text-muted mb-1.5">{label}</span>
      {children}
      {hint && <span className="block text-[12px] text-quiet mt-1">{hint}</span>}
    </label>
  );
}

export const inputClass =
  'w-full min-h-12 rounded-[14px] border border-line bg-surface px-3.5 text-[15px] outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/20 placeholder:text-quiet';

export function Skeleton({ rows = 3, className = '' }) {
  return (
    <div className={`space-y-3 ${className}`} aria-busy="true" aria-label="Загрузка">
      <div className="skeleton h-28 rounded-[20px]" />
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="skeleton h-14" style={{ opacity: 1 - i * 0.18 }} />
      ))}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, hint, action }) {
  return (
    <div className="flex flex-col items-center text-center py-8 px-4">
      {Icon && (
        <div className="w-14 h-14 rounded-full bg-zinc-100 grid place-items-center text-quiet mb-3">
          <Icon size={26} strokeWidth={1.75} />
        </div>
      )}
      <div className="font-medium">{title}</div>
      {hint && <p className="text-[14px] text-muted mt-1 max-w-[34ch]">{hint}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorText({ children }) {
  if (!children) return null;
  return (
    <div className="flex gap-2 items-start text-[14px] text-bad bg-bad-wash rounded-2xl p-3">
      <TriangleAlert size={18} className="shrink-0 mt-0.5" />
      <span>{children}</span>
    </div>
  );
}

// Число, которое «подпрыгивает» при изменении.
export function TickNumber({ value, className = '' }) {
  return (
    <span key={value} className={`tick font-mono tabular-nums ${className}`}>
      {value}
    </span>
  );
}

// Тонкая полоса прогресса (анимируется через transform).
export function Progress({ value, tone = 'accent', className = '' }) {
  const colors = { accent: 'bg-accent', ok: 'bg-ok', warn: 'bg-warn', bad: 'bg-bad', light: 'bg-white' };
  return (
    <div className={`h-1.5 rounded-full bg-black/10 overflow-hidden ${className}`}>
      <div
        className={`h-full origin-left transition-transform duration-500 ease-[var(--ease-spring)] ${colors[tone]}`}
        style={{ transform: `scaleX(${Math.max(0, Math.min(1, value || 0))})` }}
      />
    </div>
  );
}
