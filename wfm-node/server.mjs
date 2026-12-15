import { spawn } from 'node:child_process';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { js } from './client.mjs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { calculate, validate, check } from './engine.mjs';
import { workbookDemo } from './workbook-demo.mjs';
import { example, readExcel, withWeek, excelLayout } from './import.mjs';

const read = (path) => readFile(new URL(path, import.meta.url));
function documentView() {
  return (
    '<!doctype html>' +
    renderToStaticMarkup(
      h(
        'html',
        { lang: 'ru' },
        h(
          'head',
          null,
          h('meta', { charSet: 'utf-8' }),
          h('meta', { name: 'viewport', content: 'width=device-width, initial-scale=1' }),
          h('title', null, 'Ритм · Планирование смен'),
          h('link', { rel: 'stylesheet', href: '/fonts.css' }),
          h('link', { rel: 'stylesheet', href: '/app.css' }),
        ),
        h('body', null, h('div', { id: 'root' }), h('script', { src: '/app.js', type: 'module' })),
      ),
    )
  );
}
export function serve() {
  return createServer(async (req, res) => {
    function send(status, data, type = 'application/json') {
      res.writeHead(status, {
        'Content-Type': type + '; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy':
          "default-src 'self'; font-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'",
      });
      res.end(type === 'application/json' ? JSON.stringify(data) : data);
    }
    try {
      if (
        !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host) ||
        (req.headers.origin && req.headers.origin !== 'http://' + req.headers.host)
      )
        return send(403, {});
      const { pathname, searchParams } = new URL(req.url, 'http://localhost');
      if (req.method === 'GET') {
        if (pathname === '/') return send(200, documentView(), 'text/html');
        if (pathname === '/app.js') return send(200, js, 'text/javascript');
        if (pathname === '/demo.csv') return send(200, await read('examples/demo_forecast.csv'), 'text/csv');
        if (pathname === '/fonts.css') return send(200, await read('web/fonts.css'), 'text/css');
        if (pathname === '/app.css') return send(200, await read('web/app.css'), 'text/css');
        if (pathname === '/api/example') {
          if (searchParams.get('case') === 'month') return send(200, await workbookDemo());
          const file = searchParams.get('case') === 'auto' ? 'auto' : 'dec15';
          const data = JSON.parse(await read('examples/' + file + '.json'));
          if (file === 'auto') return send(200, data);
          const week = JSON.parse(await read('examples/week.json'));
          const x = withWeek(example(data), week);
          return send(200, x);
        }
      }
      if (req.method !== 'POST' || !['/api/import', '/api/validate', '/api/calculate'].includes(pathname))
        return send(404, {});
      const chunks = [];
      let size = 0;
      for await (const buf of req) {
        size += buf.length;
        check(size <= 10 * 1024 * 1024, 'Максимальный размер файла 10 МБ');
        chunks.push(buf);
      }
      const bytes = Buffer.concat(chunks);
      if (pathname === '/api/import') {
        const mode = searchParams.get('mode') || 'full';
        if (mode === 'layout') return send(200, excelLayout(bytes));
        check(['employees', 'full'].includes(mode), 'Неизвестный режим загрузки');
        return send(200, readExcel(bytes, mode, JSON.parse(searchParams.get('map') || 'null')));
      }
      const input = JSON.parse(bytes.toString('utf8'));
      if (
        pathname === '/api/validate' &&
        !input?.schemaVersion &&
        input?.rules?.keepImportedShiftBounds &&
        input?.baseline
      ) {
        const data = example(input);
        validate(data);
        return send(200, { data });
      }
      send(200, pathname === '/api/validate' ? validate(input) : calculate(input));
    } catch (e) {
      const status = e.path ? 422 : 400;
      send(status, {
        errors: [
          {
            code: 'INVALID_INPUT',
            path: e.path || 'file',
            sheet: e.sheet,
            row: e.row,
            message: e.path
              ? e.message
              : 'Не удалось разобрать файл. Проверьте формат XLSX или JSON и содержимое данных.',
          },
        ],
      });
    }
  });
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3000);
  const server = serve().on('error', (e) => {
    console.error(
      'Не удалось открыть порт ' + port + '. Завершите другой сервер или задайте PORT. ' + e.message,
    );
    process.exitCode = 1;
  });
  server.listen(port, '127.0.0.1', () => {
    const url = 'http://127.0.0.1:' + server.address().port;
    console.log('WFM · ' + url + '   Для остановки нажмите Ctrl+C');
    if (process.env.RITM_OPEN === '1' && process.platform === 'win32')
      spawn('explorer.exe', [url], { stdio: 'ignore' }).on('error', () => console.log('Откройте ' + url));
  });
}
