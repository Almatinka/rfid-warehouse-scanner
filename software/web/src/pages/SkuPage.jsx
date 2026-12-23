// SKU: остаток, коробки по сроку (FEFO), правка и архив.
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { Archive, ArchiveRestore, Package, PackagePlus, Pencil, Tag, Truck } from 'lucide-react';
import { api, useApi, useStockEvents } from '../api.js';
import { Page, Panel, Section, Button, ButtonLink, ConfirmButton, ErrorText, TagRow, List, EmptyState, Skeleton, Metric } from '../components/ui.jsx';
import SkuForm from '../components/SkuForm.jsx';

export default function SkuPage() {
  const { id } = useParams();
  const { data: sku, error: loadError, reload } = useApi(`/skus/${id}`);
  useStockEvents(reload);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');
  if (!sku)
    return (
      <Page title="SKU" back="/catalog">
        {loadError ? <ErrorText>{loadError}</ErrorText> : <Skeleton rows={4} />}
      </Page>
    );

  const inStock = sku.boxes.filter((b) => b.status === 'in_stock');
  const gone = sku.boxes.filter((b) => b.status !== 'in_stock');
  const soon = inStock.filter((b) => b.fefo === 'soon' || b.fefo === 'expired').length;
  const low = inStock.length < sku.min_qty;
  // В строке показываем партию вместо названия SKU — название и так в заголовке.
  const rows = (list) => list.map((b, i) => <TagRow key={b.epc} index={i} tag={{ ...b, box_id: b.id, sku_code: sku.code, sku_name: b.batch }} />);

  const archive = async (archived) => {
    setError('');
    try {
      await api.post(`/skus/${sku.id}/archive`, { archived });
      reload();
    } catch (e) {
      setError(e.message);
    }
  };

  return (
    <Page
      title={sku.code}
      subtitle={[sku.product_name, sku.pack].filter(Boolean).join(' · ')}
      back="/catalog"
      action={
        <Button variant="secondary" icon={Pencil} className="!min-h-11 !px-3 text-[14px]" onClick={() => setEditing(!editing)}>
          Изменить
        </Button>
      }
    >
      {editing && <SkuForm sku={sku} onCancel={() => setEditing(false)} onDone={() => (setEditing(false), reload())} />}
      <ErrorText>{error}</ErrorText>
      <Panel className="p-4">
        <div className="text-[15px]">{sku.name}</div>
        <div className="grid grid-cols-[1.25fr_1fr] gap-3 mt-4">
          <Metric label={sku.min_qty ? `на складе, минимум ${sku.min_qty}` : 'коробок на складе'} value={inStock.length} tone={low ? 'warn' : 'neutral'} />
          <Metric label="срок ≤ 30 дней" value={soon} tone={soon ? 'warn' : 'neutral'} />
        </div>
        {!sku.archived && (
          <div className="grid grid-cols-2 gap-2 mt-4">
            <ButtonLink to={`/documents/new?type=receipt&sku=${sku.id}`} variant="accent" icon={PackagePlus}>
              Принять
            </ButtonLink>
            <ButtonLink to={`/documents/new?type=shipment&sku=${sku.id}`} variant="primary" icon={Truck}>
              Отгрузить
            </ButtonLink>
          </div>
        )}
      </Panel>
      <Section title="На складе · ранний срок сверху">
        <Panel className="px-4">
          {inStock.length ? <List>{rows(inStock)}</List> : <EmptyState icon={Package} title="Коробок нет" hint="Оформите приход или привяжите метки к этому SKU." />}
        </Panel>
      </Section>
      {gone.length > 0 && (
        <Section title="Не на складе: отгружены, списаны или не найдены">
          <Panel className="px-4 opacity-70">
            <List>{rows(gone)}</List>
          </Panel>
        </Section>
      )}
      {sku.archived ? (
        <Button variant="secondary" icon={ArchiveRestore} className="w-full" onClick={() => archive(false)}>
          Вернуть из архива
        </Button>
      ) : (
        <div className="grid gap-2">
          <ButtonLink to={`/bind?sku=${sku.id}`} icon={Tag}>
            Привязать метку без документа
          </ButtonLink>
          <ConfirmButton variant="quiet" icon={Archive} confirmText="Убрать в архив" onConfirm={() => archive(true)}>
            В архив
          </ConfirmButton>
        </div>
      )}
    </Page>
  );
}
