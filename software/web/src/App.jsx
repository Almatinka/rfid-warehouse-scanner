import { NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { ArrowLeftRight, CalendarClock, Ellipsis, FileText, History as HistoryIcon, Package, Radio, Tag, Warehouse } from 'lucide-react';
import Dashboard from './pages/Dashboard.jsx';
import Documents, { NewDocument } from './pages/Documents.jsx';
import DocumentPage from './pages/DocumentPage.jsx';
import Tags from './pages/Tags.jsx';
import More from './pages/More.jsx';
import Home from './pages/Home.jsx';
import Session from './pages/Session.jsx';
import Report from './pages/Report.jsx';
import Catalog from './pages/Catalog.jsx';
import SkuPage from './pages/SkuPage.jsx';
import Bind from './pages/Bind.jsx';
import Boxes from './pages/Boxes.jsx';
import BoxPage from './pages/BoxPage.jsx';
import History from './pages/History.jsx';
import Erp from './pages/Erp.jsx';
import { DemoBanner, MockErpPage } from './demo/DemoBits.jsx';

const DEMO = Boolean(import.meta.env.VITE_DEMO);

const main = [
  { to: '/', label: 'Склад', icon: Warehouse },
  { to: '/documents', label: 'Документы', icon: FileText },
  { to: '/scan', label: 'Сканер', icon: Radio, also: ['/session', '/bind'] },
  { to: '/catalog', label: 'Каталог', icon: Package, also: ['/sku'] },
];
const rest = [
  { to: '/boxes', label: 'Сроки', icon: CalendarClock, also: ['/box/'] },
  { to: '/tags', label: 'Метки', icon: Tag },
  { to: '/history', label: 'История', icon: HistoryIcon },
  { to: '/erp', label: 'ERP', icon: ArrowLeftRight, also: ['/mock-erp'] },
];
const sidebar = [...main, ...rest]; // десктоп
const tabs = [...main, { to: '/more', label: 'Ещё', icon: Ellipsis, also: rest.flatMap((r) => [r.to, ...(r.also || [])]) }]; // телефон

export default function App() {
  const { pathname } = useLocation();
  // Раздел подсвечен и на вложенных страницах: карточка SKU — это «Каталог».
  const inside = (t, isActive) => isActive || (t.also || []).some((p) => pathname.startsWith(p));
  return (
    <div className="min-h-[100dvh] lg:pl-60">
      {/* Десктоп: левая колонка навигации */}
      <aside className="hidden lg:flex fixed inset-y-0 left-0 w-60 flex-col border-r border-line bg-surface px-3 py-5">
        <div className="px-3 mb-6">
          <div className="font-semibold tracking-[-0.02em] text-[17px]">RFID Склад</div>
          <div className="text-[12px] text-muted">Учёт коробок по меткам</div>
        </div>
        <nav className="space-y-1">
          {sidebar.map((t) => (
            <NavLink
              key={t.to}
              to={t.to}
              end={t.to === '/'}
              className={({ isActive }) =>
                `flex items-center gap-3 min-h-11 px-3 rounded-xl text-[15px] transition ${
                  inside(t, isActive) ? 'bg-canvas text-ink font-medium' : 'text-muted hover:text-ink hover:bg-canvas/60'
                }`
              }
            >
              <t.icon size={19} strokeWidth={1.9} />
              {t.label}
            </NavLink>
          ))}
        </nav>
      </aside>

      {DEMO && <DemoBanner />}
      <Routes>
        {DEMO && <Route path="/mock-erp" element={<MockErpPage />} />}
        <Route path="/" element={<Dashboard />} />
        <Route path="/scan" element={<Home />} />
        <Route path="/documents" element={<Documents />} />
        <Route path="/documents/new" element={<NewDocument />} />
        <Route path="/documents/:id" element={<DocumentPage />} />
        <Route path="/tags" element={<Tags />} />
        <Route path="/more" element={<More />} />
        <Route path="/session/:id" element={<Session />} />
        <Route path="/session/:id/report" element={<Report />} />
        <Route path="/catalog" element={<Catalog />} />
        <Route path="/sku/:id" element={<SkuPage />} />
        <Route path="/bind" element={<Bind />} />
        <Route path="/boxes" element={<Boxes />} />
        <Route path="/box/:epc" element={<BoxPage />} />
        <Route path="/history" element={<History />} />
        <Route path="/erp" element={<Erp />} />
      </Routes>

      {/* Телефон: нижняя навигация, цели касания ≥ 48px */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 bg-surface/95 backdrop-blur-md border-t border-line safe-bottom z-20">
        <div className="max-w-2xl mx-auto grid grid-cols-5 h-16">
          {tabs.map((t) => (
            <NavLink
              key={t.to}
              to={t.to}
              end={t.to === '/'}
              className={({ isActive }) =>
                `relative flex flex-col items-center justify-center gap-1 text-[11px] transition ${inside(t, isActive) ? 'text-ink font-medium' : 'text-muted'}`
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className={`absolute top-0 h-0.5 w-8 rounded-full bg-accent transition-transform duration-300 ease-[var(--ease-spring)] ${inside(t, isActive) ? 'scale-x-100' : 'scale-x-0'}`}
                  />
                  <t.icon size={22} strokeWidth={inside(t, isActive) ? 2.1 : 1.8} />
                  {t.label}
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
