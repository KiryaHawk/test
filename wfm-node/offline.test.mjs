import test from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './ritm.mjs';
import { calculate } from './engine.mjs';

test('Офлайн-сборка запускается без npm и совпадает с исходным расчётом', async (t) => {
  const server = serve();
  await new Promise((ok, fail) => server.once('error', fail).listen(0, '127.0.0.1', ok));
  t.after(() => server.close());
  const url = 'http://127.0.0.1:' + server.address().port;
  for (const path of ['/', '/app.js', '/app.css', '/fonts.css', '/demo.csv']) {
    const response = await fetch(url + path);
    assert.equal(response.status, 200, path);
    assert.ok((await response.text()).length > 100, path);
  }
  for (const name of ['auto', 'fixed']) {
    const x = await (await fetch(url + '/api/example?case=' + name)).json();
    const response = await fetch(url + '/api/calculate', { method: 'POST', body: JSON.stringify(x) });
    assert.equal(response.status, 200);
    const result = await response.json(),
      expected = JSON.parse(JSON.stringify(calculate(x)));
    for (const key of ['shifts', 'summary', 'coverage']) assert.deepEqual(result[key], expected[key]);
  }
});
