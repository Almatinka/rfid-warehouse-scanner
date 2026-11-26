// Демо-режим: подмена Express. Маршруты сервера и mock-ERP регистрируются как обычно,
// а вызываются не по сети, а из перехваченного fetch() (см. demo/backend.js).
export const apps = new Map(); // порт -> приложение, заполняется в app.listen()

function compile(path) {
  const keys = [];
  const re = path
    .split('/')
    .map((seg) => {
      if (seg.startsWith(':')) {
        keys.push(seg.slice(1));
        return '([^/]+)';
      }
      return seg.replace(/[.+*?^${}()|[\]\\]/g, '\\$&');
    })
    .join('/');
  return { re: new RegExp('^' + re + '/?$'), keys };
}

function createRouter() {
  const stack = [];

  const addRoute = (method) => (path, ...fns) => {
    const { re, keys } = compile(path);
    const match = (p) => {
      const m = p.match(re);
      return m && Object.fromEntries(keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
    };
    for (const fn of fns) stack.push({ method, match, fn });
    return router;
  };

  const router = {
    stack,
    get: addRoute('GET'),
    post: addRoute('POST'),
    put: addRoute('PUT'),
    delete: addRoute('DELETE'),
    use(...args) {
      const prefix = typeof args[0] === 'string' ? args.shift() : '';
      const match = (p) => (!prefix || p === prefix || p.startsWith(prefix + '/') ? {} : null);
      for (const fn of args) stack.push({ method: null, match, fn });
      return router;
    },
    listen(port, cb) {
      apps.set(Number(port), router);
      cb?.();
      return { close() {} };
    },
  };
  return router;
}

// Выполнить запрос через роутер. Возвращает { status, headers, body }.
export function dispatch(router, { method, path, query = {}, body, headers = {} }) {
  return new Promise((resolve) => {
    const res = {
      statusCode: 200,
      headers: {},
      finished: false,
      status(code) {
        this.statusCode = code;
        return this;
      },
      type(t) {
        this.headers['content-type'] = t === 'html' ? 'text/html; charset=utf-8' : t;
        return this;
      },
      set(name, value) {
        this.headers[name.toLowerCase()] = value;
        return this;
      },
      attachment(name) {
        this.headers['content-disposition'] = `attachment; filename="${name}"`;
        return this;
      },
      json(obj) {
        this.headers['content-type'] = 'application/json';
        return this.end(JSON.stringify(obj));
      },
      send(data) {
        if (data !== null && typeof data === 'object') return this.json(data);
        this.headers['content-type'] ||= 'text/html; charset=utf-8';
        return this.end(String(data ?? ''));
      },
      end(text = '') {
        if (this.finished) return this;
        this.finished = true;
        resolve({ status: this.statusCode, headers: this.headers, body: text });
        return this;
      },
    };
    const req = { method, path, url: path, query, body, headers, params: {}, get: (h) => headers[h.toLowerCase()] };

    let i = 0;
    function next(err) {
      if (res.finished) return;
      while (i < router.stack.length) {
        const layer = router.stack[i++];
        if (layer.method && layer.method !== method) continue;
        const params = layer.match(path);
        if (!params) continue;
        const isErrorHandler = layer.fn.length === 4;
        if (Boolean(err) !== isErrorHandler) continue;
        req.params = params;
        try {
          const out = isErrorHandler ? layer.fn(err, req, res, next) : layer.fn(req, res, next);
          if (out && typeof out.catch === 'function') out.catch(next); // как в Express 5: ошибки async-обработчиков
        } catch (e) {
          next(e);
        }
        return;
      }
      if (err) res.status(err.status || 500).json({ error: err.message });
      else res.status(404).json({ error: 'Не найдено: ' + path });
    }
    next();
  });
}

const noopMiddleware = () => (req, res, next) => next();

function express() {
  return createRouter();
}
express.Router = createRouter;
express.json = noopMiddleware; // тело уже разобрано в перехватчике fetch
express.text = noopMiddleware;
express.urlencoded = noopMiddleware;
express.static = noopMiddleware;

export default express;
