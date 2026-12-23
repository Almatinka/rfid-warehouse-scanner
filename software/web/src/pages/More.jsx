// Разделы, которые не поместились в нижнюю навигацию телефона, и загрузка демо-данных.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeftRight, CalendarClock, ChevronRight, Database, History, RotateCcw, Tag } from 'lucide-react';
import { api, useApi } from '../api.js';
import { Page, Panel, Section, ConfirmButton, ErrorText, List } from '../components/ui.jsx';

const ITEMS = [
  { to: '/boxes', icon: CalendarClock, title: 'Сроки годности', hint: 'Что отгружать первым, что просрочено' },
  { to: '/tags', icon: Tag, title: 'Метки', hint: 'Привязать неизвестные метки к товару' },
  { to: '/history', icon: History, title: 'История', hint: 'Движение коробок и сканирования' },
  { to: '/erp', icon: ArrowLeftRight, title: 'ERP', hint: 'Обмен остатками и документами' },
];

export default function More() {
  const [state, setState] = useState({});
  const { data: overview } = useApi('/dashboard');
  async function restart() {
    setState({ busy: true });
    try {
      const r = await api.post('/live/restart', { confirm: true });
      setState({ done: 'Склад снова пустой, можно начинать показ', error: r.warning });
    } catch (e) {
      setState({ error: e.message });
    }
  }
  async function load() {
    setState({ busy: true });
    try {
      const r = await api.post('/demo/load', { confirm: true });
      setState({ done: r.backup ? `Склад загружен. Прежние данные сохранены в файл ${r.backup.split('/').pop()}` : 'Склад загружен', error: r.warning });
    } catch (e) {
      setState({ error: e.message });
    }
  }
  return (
    <Page title="Ещё">
      <Panel className="px-4">
        <List>
          {ITEMS.map((x, i) => (
            <Link key={x.to} to={x.to} className="rise flex items-center gap-3 min-h-16 py-2" style={{ '--i': i }}>
              <span className="w-10 h-10 rounded-xl bg-zinc-100 grid place-items-center shrink-0">
                <x.icon size={19} strokeWidth={1.9} />
              </span>
              <span className="flex-1 min-w-0">
                <span className="block font-medium">{x.title}</span>
                <span className="block text-[13px] text-muted">{x.hint}</span>
              </span>
              <ChevronRight size={18} className="text-quiet" />
            </Link>
          ))}
        </List>
      </Panel>
      <Section title="Демонстрация">
        <Panel className="p-4 space-y-3">
          {overview?.live ? (
            <>
              <p className="text-[14px] text-muted">Живой показ: на складе появляется только то, что считал сканер. Рабочая база хранится отдельно.</p>
              <ConfirmButton variant="secondary" icon={RotateCcw} className="w-full" disabled={state.busy} confirmText="Очистить склад" onConfirm={restart}>
                {state.busy ? 'Очищаем…' : 'Начать показ заново'}
              </ConfirmButton>
            </>
          ) : (
            <>
              <p className="text-[14px] text-muted">
                Синтетический склад: 24 SKU, 250 коробок, 60 дней приходов и отгрузок. Заменит все текущие данные, включая привязанные метки.
              </p>
              <ConfirmButton variant="secondary" icon={Database} className="w-full" disabled={state.busy} confirmText="Заменить данные" onConfirm={load}>
                {state.busy ? 'Загружаем…' : 'Загрузить синтетический склад'}
              </ConfirmButton>
            </>
          )}
          {state.done && <p role="status" className="rounded-2xl bg-ok-wash text-ok text-[14px] p-3 break-words">{state.done}</p>}
          <ErrorText>{state.error}</ErrorText>
        </Panel>
      </Section>
    </Page>
  );
}
