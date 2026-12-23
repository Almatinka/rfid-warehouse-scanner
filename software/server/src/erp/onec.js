// ЗАГОТОВКА адаптера к 1С:Предприятие (УТ 11 / ERP 2 / КА 2).
//
// У 1С два пути интеграции:
//   1) Стандартный OData-интерфейс (/odata/standard.odata). Включается в конфигураторе:
//      «Администрирование -> Настройки синхронизации -> Интерфейс OData», нужно
//      отметить объекты, к которым даём доступ. Ничего программировать в 1С не надо.
//   2) Свой HTTP-сервис в расширении конфигурации (например /hs/rfid/...).
//      Гибче: 1С-программист сам принимает наш JSON и создаёт документы. Обычно в итоге выбирают его.
//
// Ниже — запросы в стиле OData. Имена объектов зависят от конфигурации компании,
// поэтому всё помеченное TODO нужно согласовать с 1С-программистом.
import { config } from '../config.js';

function authHeader() {
  return 'Basic ' + Buffer.from(`${config.onec.user}:${config.onec.password}`).toString('base64');
}

async function odata(method, path, body) {
  if (!config.onec.baseUrl) {
    throw new Error('Адаптер 1С не настроен: задайте ONEC_URL, ONEC_USER, ONEC_PASSWORD (см. README)');
  }
  const res = await fetch(config.onec.baseUrl + path, {
    method,
    headers: { Authorization: authHeader(), 'Content-Type': 'application/json', Accept: 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`1С ответила ${res.status}: ${await res.text()}`);
  return res.json();
}

export const onecAdapter = {
  async fetchExpectedStock() {
    // TODO: имя регистра накопления. В УТ 11 — «ТоварыНаСкладах», в других конфигурациях может отличаться.
    // TODO: фильтр по складу: $filter=Склад_Key eq guid'...'
    // TODO: 1С хранит остаток в штуках/упаковках, а мы считаем коробки — нужен коэффициент из упаковки номенклатуры.
    const data = await odata(
      'GET',
      "/AccumulationRegister_ТоварыНаСкладах/Balance?$format=json&$expand=Номенклатура&$select=Номенклатура/Артикул,ВНаличииBalance"
    );
    return data.value.map((row) => ({
      sku: row.Номенклатура?.Артикул, // TODO: артикул в 1С должен совпадать с skus.code у нас
      qty: Number(row.ВНаличииBalance) || 0,
    }));
  },

  async sendInventoryResult(payload) {
    // TODO: в 1С это документ «Пересчёт товаров» (ПересчетТоваров) или «Инвентаризация товаров на складе».
    // TODO: Номенклатура_Key и Склад_Key — это GUID'ы. Их надо один раз получить из
    //       Catalog_Номенклатура / Catalog_Склады и хранить соответствие sku -> GUID.
    const doc = await odata('POST', '/Document_ПересчетТоваров?$format=json', {
      Date: new Date().toISOString().slice(0, 19),
      Комментарий: `RFID-инвентаризация, сессия №${payload.sessionId}`,
      Товары: payload.lines.map((l, i) => ({
        LineNumber: i + 1,
        Номенклатура_Key: 'TODO-GUID-' + l.sku,
        КоличествоФакт: l.counted,
        Количество: l.expected,
      })),
    });
    return { docNumber: doc.Number, ref: doc.Ref_Key };
  },

  async sendMovement(movement) {
    // Приход и списание — другие документы 1С. Пока они не согласованы, честно отказываем,
    // чтобы не создать расход вместо прихода.
    // TODO: приход — «Приходный ордер на товары», списание — «Списание недостач товаров».
    if (movement.docType !== 'issue') throw new Error('В адаптере 1С пока настроена только отгрузка');
    // TODO: расход — документ «Расходный ордер на товары» (РасходныйОрдерНаТовары)
    //       или «Реализация товаров и услуг», если отгрузка сразу клиенту.
    const doc = await odata('POST', '/Document_РасходныйОрдерНаТовары?$format=json', {
      Date: new Date().toISOString().slice(0, 19),
      Комментарий: `RFID-отгрузка ${movement.ref}`,
      Товары: movement.lines.map((l, i) => ({ LineNumber: i + 1, Номенклатура_Key: 'TODO-GUID-' + l.sku, Количество: l.qty })),
    });
    return { docNumber: doc.Number, ref: doc.Ref_Key };
  },
};
