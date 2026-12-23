// Все настройки — через переменные окружения, со значениями по умолчанию для демо.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Живой показ (npm run live): отдельная база, пустой склад, только настоящий сканер.
const live = Boolean(process.env.LIVE || process.argv?.includes('--live'));

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const config = {
  live,
  httpPort: Number(process.env.PORT || 3300),
  mqttPort: Number(process.env.MQTT_PORT || 1883),
  dbFile: process.env.DB_FILE || path.join(root, 'data', live ? 'live.db' : 'inventory.db'),
  dataDir: path.join(root, 'data'),
  warehouse: process.env.WAREHOUSE || 'Склад №1',

  // Какой ERP-адаптер использовать: mock | file | 1c
  erpAdapter: process.env.ERP_ADAPTER || 'mock',
  mockErpUrl: process.env.MOCK_ERP_URL || 'http://localhost:4100',

  // Куда слать вебхук «сессия завершена». Пустая строка — не слать.
  webhookUrl: process.env.WEBHOOK_URL ?? 'http://localhost:4100/api/webhooks/session-finished',

  // Настройки 1С (см. server/src/erp/onec.js)
  onec: {
    baseUrl: process.env.ONEC_URL || '', // напр. http://1c-server/base/odata/standard.odata
    user: process.env.ONEC_USER || '',
    password: process.env.ONEC_PASSWORD || '',
  },
};
