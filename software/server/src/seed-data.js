// Демо-данные пищевого склада. Генерируются детерминированно (без random),
// поэтому сервер, симулятор и mock-ERP получают одинаковые EPC.
// Этот файл импортируют: server/src/seed.js, simulator/, mock-erp/.

const DAY = 24 * 60 * 60 * 1000;

export const PRODUCTS = [
  { id: 1, name: 'Тушёнка говяжья', category: 'Консервы мясные', shelfLifeDays: 1095 },
  { id: 2, name: 'Каша гречневая с говядиной', category: 'Готовые блюда (реторт)', shelfLifeDays: 540 },
  { id: 3, name: 'Плов с бараниной', category: 'Готовые блюда (реторт)', shelfLifeDays: 540 },
  { id: 4, name: 'Рацион ИРП суточный', category: 'Рационы питания', shelfLifeDays: 730 },
  { id: 5, name: 'Молоко сгущённое', category: 'Молочные консервы', shelfLifeDays: 365 },
];

// boxes — сколько коробок этого SKU реально лежит на складе.
// erpDelta — насколько ERP «ошибается» (ERP думает, что коробок boxes + erpDelta).
export const SKUS = [
  { id: 1, productId: 1, code: 'TUSH-325', name: 'Тушёнка говяжья, ж/б 325 г', pack: '36 банок', boxes: 8, erpDelta: 0 },
  { id: 2, productId: 1, code: 'TUSH-525', name: 'Тушёнка говяжья, ж/б 525 г', pack: '24 банки', boxes: 6, erpDelta: 1 },
  { id: 3, productId: 2, code: 'KGR-250', name: 'Каша гречневая с говядиной, пауч 250 г', pack: '40 пакетов', boxes: 7, erpDelta: 0 },
  { id: 4, productId: 2, code: 'KGR-300', name: 'Каша гречневая с говядиной, ламистер 300 г', pack: '30 шт', boxes: 5, erpDelta: 0 },
  { id: 5, productId: 3, code: 'PLV-250', name: 'Плов с бараниной, пауч 250 г', pack: '40 пакетов', boxes: 7, erpDelta: -1 },
  { id: 6, productId: 3, code: 'PLV-350', name: 'Плов с бараниной, ламистер 350 г', pack: '30 шт', boxes: 4, erpDelta: 0 },
  { id: 7, productId: 4, code: 'IRP-1', name: 'ИРП суточный, вариант 1', pack: '6 рационов', boxes: 6, erpDelta: 0 },
  { id: 8, productId: 4, code: 'IRP-2', name: 'ИРП суточный, вариант 2', pack: '6 рационов', boxes: 5, erpDelta: 0 },
  { id: 9, productId: 5, code: 'SGU-380', name: 'Молоко сгущённое, ж/б 380 г', pack: '45 банок', boxes: 7, erpDelta: 0 },
  { id: 10, productId: 5, code: 'SGU-270', name: 'Молоко сгущённое, дой-пак 270 г', pack: '30 шт', boxes: 5, erpDelta: 0 },
];

// EPC — 96 бит = 24 hex-символа. Префикс как у меток Impinj/Alien, хвост — серийник.
export function makeEpc(serial) {
  return 'E2801170' + '2000' + serial.toString(16).toUpperCase().padStart(12, '0');
}

// Коробки, которые физически пропали со склада (их нет на стеллаже,
// но в базе и в ERP они числятся). Симулятор их «не видит».
export const LOST_SERIALS = [203, 507, 902];

// Чужие метки: коробки другого поставщика, тара, метка с соседнего склада.
// Их нет в базе — в отчёте сверки они попадут в «лишнее».
export const FOREIGN_EPCS = [
  'E28011702000FFFF00000001',
  'E28011702000FFFF00000002',
  '300833B2DDD9014000000777',
];

// Список коробок. now передаётся снаружи, чтобы сроки годности всегда
// были «живыми» относительно дня запуска демо.
export function buildBoxes(now = Date.now()) {
  const boxes = [];
  for (const sku of SKUS) {
    const product = PRODUCTS.find((p) => p.id === sku.productId);
    for (let i = 1; i <= sku.boxes; i++) {
      const serial = sku.id * 100 + i;
      // Две партии на SKU: старая (первые коробки) и свежая.
      const old = i <= Math.ceil(sku.boxes / 2);
      // Подбираем даты так, чтобы были просроченные и «скоро истекают» — для FEFO.
      let ageDays = old ? product.shelfLifeDays - 20 - sku.id * 9 : 40 + sku.id * 3;
      if (sku.code === 'SGU-380' && i === 1) ageDays = product.shelfLifeDays + 5; // уже просрочена
      if (sku.code === 'KGR-250' && i <= 2) ageDays = product.shelfLifeDays - 12; // < 2 недель
      const producedAt = new Date(now - ageDays * DAY);
      const expiresAt = new Date(producedAt.getTime() + product.shelfLifeDays * DAY);
      const batchDate = producedAt.toISOString().slice(2, 10).replace(/-/g, '');
      boxes.push({
        epc: makeEpc(serial),
        serial,
        skuId: sku.id,
        batch: `${sku.code}-${batchDate}`,
        producedAt: producedAt.toISOString().slice(0, 10),
        expiresAt: expiresAt.toISOString().slice(0, 10),
        // Стеллаж = номер товара, ярус по SKU. Симулятор раскладывает коробки по этим местам.
        location: `Стеллаж ${String.fromCharCode(64 + sku.productId)}-${((sku.id - 1) % 2) + 1}`,
      });
    }
  }
  return boxes;
}

// Ожидаемые остатки «по ERP»: число коробок по SKU с учётом ошибок учёта.
export function buildErpStock() {
  return SKUS.map((s) => ({ sku: s.code, name: s.name, qty: s.boxes + s.erpDelta, unit: 'кор' }));
}
