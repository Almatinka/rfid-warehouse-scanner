// SKU: коробки этого SKU, отсортированные по сроку (FEFO), и привязка новых меток.
import { useParams } from 'react-router-dom';
import { Package, Tag } from 'lucide-react';
import { useApi } from '../api.js';
import { Page, Panel, Section, ButtonLink, TagRow, List, EmptyState, Skeleton, Metric } from '../components/ui.jsx';

export default function SkuPage() {
  const { id } = useParams();
  const { data: sku } = useApi(`/skus/${id}`);
  if (!sku)
    return (
      <Page title="SKU" back="/catalog">
        <Skeleton rows={4} />
      </Page>
    );

  const inStock = sku.boxes.filter((b) => b.status === 'in_stock');
  const gone = sku.boxes.filter((b) => b.status !== 'in_stock');
  const soon = inStock.filter((b) => b.fefo === 'soon' || b.fefo === 'expired').length;
  // В строке показываем партию вместо названия SKU — название и так в заголовке.
  const rows = (list) => list.map((b, i) => <TagRow key={b.epc} index={i} tag={{ ...b, box_id: b.id, sku_code: sku.code, sku_name: b.batch }} />);

  return (
    <Page title={sku.code} subtitle={`${sku.product_name} · ${sku.pack}`} back="/catalog">
      <Panel className="p-4">
        <div className="text-[15px]">{sku.name}</div>
        <div className="grid grid-cols-[1.25fr_1fr] gap-3 mt-4">
          <Metric label="коробок на складе" value={inStock.length} />
          <Metric label="срок ≤ 30 дней" value={soon} tone={soon ? 'warn' : 'neutral'} />
        </div>
        <ButtonLink to={`/bind?sku=${sku.id}`} variant="primary" icon={Tag} className="w-full mt-4">
          Привязать метку к этому SKU
        </ButtonLink>
      </Panel>
      <Section title="На складе · ранний срок сверху">
        <Panel className="px-4">
          {inStock.length ? <List>{rows(inStock)}</List> : <EmptyState icon={Package} title="Коробок нет" hint="Привяжите метки новых коробок к этому SKU." />}
        </Panel>
      </Section>
      {gone.length > 0 && (
        <Section title="Не на складе: отгружены или не найдены">
          <Panel className="px-4 opacity-70">
            <List>{rows(gone)}</List>
          </Panel>
        </Section>
      )}
    </Page>
  );
}
