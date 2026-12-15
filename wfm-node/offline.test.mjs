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

import { readFileSync } from 'node:fs';
import { selectionSummary } from './web/model.js';

test('Демо за пять недель. Независимая сверка каждого интервала, перерывов и выгрузки', async (t) => {
  const server = serve();
  await new Promise((ok, fail) => server.once('error', fail).listen(0, '127.0.0.1', ok));
  t.after(() => server.close());
  const url = 'http://127.0.0.1:' + server.address().port;
  const post = (x) => fetch(url + '/api/calculate', { method: 'POST', body: JSON.stringify(x) });
  const x = await (await fetch(url + '/api/example?case=month')).json();
  assert.deepEqual(
    [x.employees.length, x.availability.length, x.dailyNeeds.length, x.horizons.length, x.forecast.length],
    [50, 1644, 90, 105, 1259],
  );
  const original = await (await post({ ...x, locks: x.baseline })).json();
  const next = await (await post(x)).json();
  x.forecast.find((f) => f.date === '2026-12-15' && f.departmentId === 'A' && f.hour === '14:00').calls = 110;
  const peak = await (await post(x)).json();
  assert.equal(new Set([original, next, peak].map((r) => r.calculationId)).size, 3);
  for (const [index, r] of [original, next, peak].entries()) {
    const summary = selectionSummary(r, '2026-12-15', 'A');
    assert.equal(summary.deficitHours, [4, 0, 3][index]);
    assert.equal(summary.understaffed, [2, 0, 6][index]);
    assert.equal(r.shifts.length, 765);
    assert.equal(r.coverage.length, 2518);
    assert.equal(new Set(r.shifts.map((s) => s.date + s.employeeId)).size, 765);
    for (const s of r.shifts) {
      const employee = x.employees.find((e) => e.id === s.employeeId);
      assert.ok(employee?.active && employee.departmentId === s.departmentId);
      const v = x.availability.find((v) => v.date === s.date && v.employeeId === s.employeeId);
      assert.ok(v.status === 'available' && v.windows.some(([a, b]) => a <= s.start && s.end <= b));
      assert.ok(s.start < s.breakStart && s.breakStart < s.breakEnd && s.breakEnd < s.end);
      const minutes = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
      assert.ok(
        x.rules.templates.some(
          (t) =>
            v.templateIds.includes(t.id) &&
            t.start === s.start &&
            t.end === s.end &&
            t.breakStarts.includes(s.breakStart) &&
            minutes(s.breakEnd) - minutes(s.breakStart) === t.breakMinutes,
        ),
      );
    }
    for (const c of r.coverage) {
      const same = (s) => s.departmentId === c.departmentId && s.date === c.date;
      const onDuty = r.shifts.filter((s) => same(s) && s.start <= c.start && c.start < s.end);
      const breaks = onDuty.filter((s) => s.breakStart <= c.start && c.start < s.breakEnd).length;
      const n = onDuty.length - breaks;
      const calls = r.forecast.find((f) => same(f) && f.hour.slice(0, 2) === c.start.slice(0, 2)).calls;
      const required = Math.ceil(calls / 10);
      assert.deepEqual(
        [c.callsExpected, c.required, c.scheduled, c.onBreak, c.onLine, c.deficit, c.surplus, c.covered],
        [
          calls / 2,
          required,
          onDuty.length,
          breaks,
          n,
          Math.max(0, required - n),
          Math.max(0, n - required),
          Math.min(n, required),
        ],
      );
    }
  }
});

test('Пять файлов приёмки, ошибочные данные и изменение периода', async (t) => {
  const server = serve();
  await new Promise((ok, fail) => server.once('error', fail).listen(0, '127.0.0.1', ok));
  t.after(() => server.close());
  const post = (x) =>
    fetch('http://127.0.0.1:' + server.address().port + '/api/calculate', {
      method: 'POST',
      body: JSON.stringify(x),
    });
  const fixture = (name) =>
    JSON.parse(readFileSync(new URL('./examples/acceptance/' + name + '.json', import.meta.url)));
  for (const [name, count, deficit, pct] of [
    ['01-base', 2, 0, 100],
    ['02-peak', 2, 1, 83.33],
    ['03-one-absent', 1, 2.5, 50],
    ['04-all-absent', 0, 5, 0],
  ]) {
    const r = await (await post(fixture(name))).json();
    assert.deepEqual(
      [r.shifts.length, r.summary.deficitHours, Number(r.summary.coveragePct.toFixed(2))],
      [count, deficit, pct],
    );
  }
  const invalid = fixture('05-invalid');
  assert.equal((await post(invalid)).status, 422);
  for (const change of [
    (x) => x.forecast.pop(),
    (x) => x.forecast.push(x.forecast[0]),
    (x) => (x.availability[0].employeeId = 'ghost'),
    (x) => (x.rules.templates[0].breakStarts = ['16:00']),
    (x) => (x.horizons[0].end = '12:12'),
  ]) {
    const y = fixture('01-base');
    change(y);
    const res = await post(y);
    assert.equal(res.status, 422);
    assert.ok((await res.json()).errors[0].message);
  }
  const y = JSON.parse(
    JSON.stringify(fixture('01-base')).replaceAll('2026-12-15', '2027-02-10').replaceAll('"A"', '"new-id"'),
  );
  y.rules.ahtSeconds = 300;
  y.rules.occupancy = 0.85;
  y.forecast[0].calls = 180;
  for (const [k, needed] of [
    [1, 18],
    [1.2, 22],
  ]) {
    y.rules.loadMultiplier = k;
    const r = await (await post(y)).json();
    assert.deepEqual(
      r.coverage.slice(0, 2).map((c) => [c.date, c.departmentId, c.callsExpected, c.required]),
      Array(2).fill(['2027-02-10', 'new-id', 90 * k, needed]),
    );
  }
});
