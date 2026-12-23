// Синтетический пищевой склад: 24 SKU, 250 коробок, 12 мест и 60 дней истории. Все контрагенты вымышлены. Генерируются детерминированно (без random),
// поэтому сервер, симулятор и mock-ERP получают одинаковые EPC.
// Этот файл импортируют: server/src/seed.js, simulator/, mock-erp/.

const DAY = 24 * 60 * 60 * 1000;

export const PRODUCTS = [
  { id: 1, name: 'Тушёнка говяжья', category: 'Консервы мясные', shelfLifeDays: 1095 },
  { id: 2, name: 'Каша гречневая с говядиной', category: 'Готовые блюда (реторт)', shelfLifeDays: 540 },
  { id: 3, name: 'Плов с бараниной', category: 'Готовые блюда (реторт)', shelfLifeDays: 540 },
  { id: 4, name: 'Рацион ИРП суточный', category: 'Рационы питания', shelfLifeDays: 730 },
  { id: 5, name: 'Молоко сгущённое', category: 'Молочные консервы', shelfLifeDays: 365 },
  { id: 6, name: 'Говядина с овощами', category: 'Готовые блюда (реторт)', shelfLifeDays: 540 },
  { id: 7, name: 'Каша рисовая с курицей', category: 'Готовые блюда (реторт)', shelfLifeDays: 540 },
  { id: 8, name: 'Горошек зелёный', category: 'Овощные консервы', shelfLifeDays: 1095 },
  { id: 9, name: 'Паштет печёночный', category: 'Консервы мясные', shelfLifeDays: 730 },
  { id: 10, name: 'Галеты армейские', category: 'Бакалея', shelfLifeDays: 540 },
  { id: 11, name: 'Повидло яблочное', category: 'Бакалея', shelfLifeDays: 730 },
  { id: 12, name: 'Чай чёрный порционный', category: 'Бакалея', shelfLifeDays: 1095 },
];

// boxes — сколько коробок этого SKU реально лежит на складе.
// erpDelta — насколько ERP «ошибается» (ERP думает, что коробок boxes + erpDelta).
export const SKUS = [
  { id: 1, productId: 1, code: 'TUSH-325', name: 'Тушёнка говяжья, ж/б 325 г', pack: '36 банок', boxes: 8, minQty: 6, erpDelta: 0 },
  { id: 2, productId: 1, code: 'TUSH-525', name: 'Тушёнка говяжья, ж/б 525 г', pack: '24 банки', boxes: 6, minQty: 8, erpDelta: 1 },
  { id: 3, productId: 2, code: 'KGR-250', name: 'Каша гречневая с говядиной, пауч 250 г', pack: '40 пакетов', boxes: 7, minQty: 5, erpDelta: 0 },
  { id: 4, productId: 2, code: 'KGR-300', name: 'Каша гречневая с говядиной, ламистер 300 г', pack: '30 шт', boxes: 5, minQty: 5, erpDelta: 0 },
  { id: 5, productId: 3, code: 'PLV-250', name: 'Плов с бараниной, пауч 250 г', pack: '40 пакетов', boxes: 7, minQty: 6, erpDelta: -1 },
  { id: 6, productId: 3, code: 'PLV-350', name: 'Плов с бараниной, ламистер 350 г', pack: '30 шт', boxes: 4, minQty: 6, erpDelta: 0 },
  { id: 7, productId: 4, code: 'IRP-1', name: 'ИРП суточный, вариант 1', pack: '6 рационов', boxes: 6, minQty: 4, erpDelta: 0 },
  { id: 8, productId: 4, code: 'IRP-2', name: 'ИРП суточный, вариант 2', pack: '6 рационов', boxes: 5, minQty: 4, erpDelta: 0 },
  { id: 9, productId: 5, code: 'SGU-380', name: 'Молоко сгущённое, ж/б 380 г', pack: '45 банок', boxes: 7, minQty: 6, erpDelta: 0 },
  { id: 10, productId: 5, code: 'SGU-270', name: 'Молоко сгущённое, дой-пак 270 г', pack: '30 шт', boxes: 5, minQty: 8, erpDelta: 0 },
  { id: 11, productId: 6, code: 'GOV-250', name: 'Говядина с овощами, пауч 250 г', pack: '40 пакетов', boxes: 14, minQty: 10, erpDelta: 0 },
  { id: 12, productId: 6, code: 'GOV-350', name: 'Говядина с овощами, ламистер 350 г', pack: '30 шт', boxes: 11, minQty: 8, erpDelta: 0 },
  { id: 13, productId: 7, code: 'KRK-250', name: 'Каша рисовая с курицей, пауч 250 г', pack: '40 пакетов', boxes: 16, minQty: 10, erpDelta: 0 },
  { id: 14, productId: 7, code: 'KRK-300', name: 'Каша рисовая с курицей, ламистер 300 г', pack: '30 шт', boxes: 9, minQty: 12, erpDelta: 0 },
  { id: 15, productId: 8, code: 'GOR-400', name: 'Горошек зелёный, ж/б 400 г', pack: '24 банки', boxes: 18, minQty: 10, erpDelta: 0 },
  { id: 16, productId: 8, code: 'GOR-200', name: 'Горошек зелёный, ж/б 200 г', pack: '48 банок', boxes: 12, minQty: 8, erpDelta: 0 },
  { id: 17, productId: 9, code: 'PSH-100', name: 'Паштет печёночный, ж/б 100 г', pack: '60 банок', boxes: 17, minQty: 10, erpDelta: 0 },
  { id: 18, productId: 9, code: 'PSH-250', name: 'Паштет печёночный, ж/б 250 г', pack: '36 банок', boxes: 10, minQty: 8, erpDelta: 0 },
  { id: 19, productId: 10, code: 'GAL-050', name: 'Галеты армейские, 50 г', pack: '120 пачек', boxes: 20, minQty: 12, erpDelta: 0 },
  { id: 20, productId: 10, code: 'GAL-150', name: 'Галеты армейские, 150 г', pack: '60 пачек', boxes: 13, minQty: 8, erpDelta: 0 },
  { id: 21, productId: 11, code: 'POV-020', name: 'Повидло яблочное, порция 20 г', pack: '200 шт', boxes: 15, minQty: 8, erpDelta: 0 },
  { id: 22, productId: 11, code: 'POV-450', name: 'Повидло яблочное, банка 450 г', pack: '12 банок', boxes: 8, minQty: 10, erpDelta: 0 },
  { id: 23, productId: 12, code: 'TEA-002', name: 'Чай чёрный, пакетик 2 г', pack: '1000 шт', boxes: 14, minQty: 6, erpDelta: 0 },
  { id: 24, productId: 12, code: 'TEA-100', name: 'Чай чёрный, пачка 100 г', pack: '50 пачек', boxes: 13, minQty: 6, erpDelta: 0 },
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
        // Стеллажи A–F по товару, ярус по SKU.
        location: `Стеллаж ${String.fromCharCode(65 + ((sku.productId - 1) % 6))}-${((sku.id - 1) % 2) + 1}`,
        old,
      });
    }
  }
  return boxes;
}

// Ожидаемые остатки «по ERP»: число коробок по SKU с учётом ошибок учёта.
export function buildErpStock() {
  return SKUS.map((s) => ({ sku: s.code, name: s.name, qty: s.boxes + s.erpDelta, unit: 'кор' }));
}

// Живой показ: пять товаров под пять наклеек.
export const LIVE_SKUS = SKUS.filter((s) => ['TUSH-325', 'KGR-250', 'PLV-250', 'IRP-1', 'SGU-380'].includes(s.code));

const SUPPLIERS = ['ТОО «Степной амбар»', 'ТОО «Алатау Консерв»', 'ИП «Жетісу Агро»', 'ТОО «Каскелен Пак»'];
const CLIENTS = ['Сеть «Дастархан»', 'База снабжения «Север»', 'Магазин «Турист»', 'Экспедиция «Хан-Тенгри»', 'Столовая «Қазына»'];

// История за 60 дней: документы и коробки, которых на складе уже нет.
// Возвращает документы по возрастанию даты: { type, partner, note, at, boxes }.
export function buildHistory(now = Date.now()) {
  const at = (daysAgo, n) => {
    const d = new Date(now - daysAgo * DAY);
    d.setHours(9 + (n % 8), (n * 13) % 60, 0, 0); // рабочее время склада
    return d.toISOString();
  };
  const isoDay = (t) => new Date(t).toISOString().slice(0, 10);
  const documents = [];

  // Приход: свежие партии приезжали каждые 4 дня, по два SKU за раз.
  const fresh = buildBoxes(now).filter((b) => !b.old);
  for (let i = 0; i < SKUS.length / 2; i++) {
    documents.push({
      type: 'receipt', partner: SUPPLIERS[i % SUPPLIERS.length], at: at(1 + i * 4, i),
      boxes: fresh.filter((b) => b.skuId === i * 2 + 1 || b.skuId === i * 2 + 2),
    });
  }

  // Коробки, которые уже уехали. Серийники 51+ не пересекаются с теми, что стоят на полках.
  const gone = (sku, n, expiresInDays) => {
    const shelfLife = PRODUCTS.find((p) => p.id === sku.productId).shelfLifeDays;
    const expires = now + expiresInDays * DAY;
    const produced = expires - shelfLife * DAY;
    return {
      epc: makeEpc(sku.id * 100 + 50 + n), skuId: sku.id,
      batch: `${sku.code}-${isoDay(produced).slice(2).replace(/-/g, '')}`,
      producedAt: isoDay(produced), expiresAt: isoDay(expires),
      location: `Стеллаж ${String.fromCharCode(65 + ((sku.productId - 1) % 6))}-${((sku.id - 1) % 2) + 1}`,
    };
  };
  const shipped = [1, 2, 3, 4, 5, 6].flatMap((n) => SKUS.map((sku) => gone(sku, n, 90 + n * 5)));
  for (let i = 0; i * 6 < shipped.length; i++) {
    documents.push({
      type: 'shipment', partner: CLIENTS[i % CLIENTS.length], at: at(58 - i * 2.4, i + 3), boxes: shipped.slice(i * 6, i * 6 + 6),
    });
  }
  documents.push({ type: 'writeoff', note: 'Истёк срок годности', at: at(33, 2), boxes: [gone(SKUS[8], 11, -34), gone(SKUS[8], 12, -34)] });
  documents.push({ type: 'writeoff', note: 'Повреждена упаковка', at: at(8, 5), boxes: [gone(SKUS[14], 11, 200)] });

  return documents.sort((a, b) => a.at.localeCompare(b.at));
}

// Черновики, с которых удобно начать показ: приход и отгрузка ждут сканера.
export function buildDrafts(now = Date.now()) {
  const produced = new Date(now - 5 * DAY).toISOString().slice(0, 10);
  return [
    { type: 'receipt', partner: SUPPLIERS[1], lines: [{ code: 'TUSH-525', qty: 6, batch: `TUSH-525-${produced.slice(2).replace(/-/g, '')}`, producedAt: produced, location: 'Стеллаж A-2' }] },
    { type: 'shipment', partner: CLIENTS[0], lines: [{ code: 'IRP-1', qty: 3 }, { code: 'PLV-250', qty: 2 }] },
  ];
}
