import { sampleBook } from './examples/make-samples.mjs';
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
    [50, 1644, 90, 105, 1260],
  );
  const docs = (name) => readFileSync(new URL('../docs/' + name, import.meta.url));
  const book = await (
    await fetch(url + '/api/import', {
      method: 'POST',
      body: docs('wfm-practice-data.xlsx'),
    })
  ).json();
  assert.deepEqual(x, JSON.parse(docs('Ritm-Demo.json')));
  for (const key of ['departments', 'employees', 'availability', 'baseline', 'dailyNeeds'])
    assert.deepEqual(x[key], book.data[key], key);
  assert.deepEqual(x.importWarnings, book.warnings);
  assert.equal(book.warnings.length, 29);
  const dep = x.departments.find((d) => d.name === 'Отдел А').id;
  const original = await (await post({ ...x, locks: x.baseline })).json();
  const next = await (await post(x)).json();
  x.forecast.find((f) => f.date === '2026-12-15' && f.departmentId === dep && f.hour === '14:00').calls = 110;
  const peak = await (await post(x)).json();
  assert.equal(new Set([original, next, peak].map((r) => r.calculationId)).size, 3);
  for (const [index, r] of [original, next, peak].entries()) {
    const summary = selectionSummary(r, '2026-12-15', dep);
    assert.equal(summary.deficitHours, [4, 0, 3][index]);
    assert.equal(summary.understaffed, [2, 0, 6][index]);
    assert.equal(r.shifts.length, 765);
    assert.equal(r.coverage.length, 2520);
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

import { combineExcel, firstSelection, appendForecast } from './web/model.js';

test('XLSX с другим периодом, дополнение, повтор, конфликт и замена справочника', async (t) => {
  const server = serve();
  await new Promise((ok, fail) => server.once('error', fail).listen(0, '127.0.0.1', ok));
  t.after(() => server.close());
  const url = 'http://127.0.0.1:' + server.address().port + '/api/';
  const post = async (path, body) => {
    const response = await fetch(url + path, { method: 'POST', body });
    const data = await response.json();
    assert.equal(response.status, 200, JSON.stringify(data.errors));
    return data;
  };
  const book = async (name, mode = 'full') => (await post('import?mode=' + mode, sampleBook(name))).data;
  const initial = await book('06-start'),
    incoming = await book('07-append');
  assert.equal(firstSelection(initial).date, '2027-02-10');
  assert.equal(initial.departments[0].name, 'Север');
  assert.equal((await post('calculate', JSON.stringify(initial))).summary.deficitHours, 0.5);
  const { y, summary } = combineExcel(initial, incoming);
  assert.deepEqual([summary.added, summary.days, summary.norms, summary.hours], [1, 2, 1, 3]);
  assert.equal(
    y.baseline.find((s) => s.date === '2027-02-11' && s.breakStart === '10:30').employeeId,
    initial.employees[0].id,
  );
  const r = await post('calculate', JSON.stringify(y));
  assert.deepEqual([r.shifts.length, r.coverage.length, r.summary.deficitHours], [3, 12, 0.5]);
  const repeat = combineExcel(y, incoming);
  assert.equal(repeat.summary.skipped, 6);
  assert.deepEqual(repeat.y.baseline, y.baseline);
  const copy = structuredClone(y);
  const conflict = await book('08-conflict');
  assert.throws(() => combineExcel(y, conflict), /конфликт/);
  const changed = structuredClone(incoming);
  changed.dailyNeeds[0].required++;
  assert.throws(() => combineExcel(y, changed), /нормативы/);
  const staff = await book('09-staff', 'employees');
  const updated = combineExcel(y, staff, true);
  assert.equal(updated.y.employees[0].rate, 400);
  assert.deepEqual(updated.y.baseline, y.baseline);
  assert.deepEqual(y, copy);
  const replacement = await book('10-replace');
  assert.deepEqual(
    [replacement.employees.length, replacement.forecast.length, firstSelection(replacement).date],
    [1, 0, '2027-03-11'],
  );
  const extra = structuredClone(y);
  extra.forecast[0].calls++;
  assert.throws(() => appendForecast(structuredClone(y), extra), /Разное число/);
});

import { generateForecast, updateHours, forecastCSV } from './web/forecast.js';
import { forecastInput } from './web/model.js';
function emptyForecast() {
  return {
    departments: [{ id: 'd', name: 'Север, "Линия"' }],
    employees: [],
    inputRevision: 1,
    baseline: [],
    availability: [],
    forecast: [],
    horizons: [],
    rules: {},
    dailyNeeds: [
      { date: '2027-01-05', departmentId: 'd', required: 12 },
      { date: '2027-01-06', departmentId: 'd', required: 0 },
      { date: '2027-01-07', departmentId: 'd', required: null },
    ],
  };
}
test('Демопрогноз различает нулевую и отсутствующую норму и сохраняет готовый прогноз', () => {
  const initial = emptyForecast();
  const { data, missing } = generateForecast(initial, '2027-01-05');
  assert.equal(missing, 1);
  assert.equal(data.forecast.length, 24);
  assert.equal(data.forecast.find((r) => r.hour === '14:00').calls, 135);
  assert.ok(data.forecast.slice(12).every((r) => r.calls === 0 && r.date === '2027-01-06'));
  assert.equal(initial.forecast.length, 0);
  assert.equal(generateForecast(data), null);
  assert.equal(generateForecast({ ...initial, dailyNeeds: [] }), null);
});
test('Выгрузка CSV и правка одного часа не меняют остальные часы и множитель', () => {
  const { data } = generateForecast(emptyForecast(), '2027-01-05');
  data.rules.loadMultiplier = 1.1;
  const csv = forecastCSV(data);
  const copy = forecastInput(data, csv, 'copy.csv');
  assert.deepEqual(copy.forecast, data.forecast);
  assert.equal(updateHours(data, copy), null);
  const incoming = forecastInput(data, csv.replace('14:00,135', '14:00,210'), 'edit.csv');
  const next = updateHours(data, incoming);
  assert.equal(next.count, 1);
  assert.equal(next.data.forecast[6].calls, 210);
  assert.equal(data.forecast[6].calls, 135);
  assert.equal(next.data.rules.loadMultiplier, 1.1);
  assert.deepEqual(next.data.forecast, incoming.forecast);
  assert.throws(() => forecastInput(data, csv.replace('14:00,135', '14:00,-1'), 'bad.csv'));
  assert.equal(updateHours(data, { forecast: [{ ...incoming.forecast[0], date: '2028-01-05' }] }), null);
});

import { changeDay, shiftWindow } from './web/model.js';
import { validate } from './engine.mjs';
test('Новый перерыв меняет только шаблон выбранной даты, сохраняется после повторного расчёта', () => {
  const x = JSON.parse(readFileSync(new URL('./examples/acceptance/01-base.json', import.meta.url)));
  const t = { start: '09:00', end: '12:00', breakStart: '09:30', breakEnd: '10:00' };
  const original = x.availability[0],
    untouched = structuredClone(x.availability[1]);
  const before = structuredClone(x.rules.templates[0]);
  changeDay(x, ['p1'], original.date, 'A', 'available', t, true, [], shiftWindow(original, t, t), true);
  assert.deepEqual(x.rules.templates[0], before);
  assert.deepEqual(
    x.availability.find((a) => a.employeeId === 'p2'),
    untouched,
  );
  assert.deepEqual(x.employees[0].defaultShift, t);
  assert.equal(x.employees[1].defaultShift, undefined);
  validate(x);
  const r = calculate(JSON.parse(JSON.stringify(x)));
  assert.equal(r.shifts.find((s) => s.employeeId === 'p1').breakStart, '09:30');
  assert.equal(r.coverage.find((c) => c.start === '09:30').onBreak, 1);
  x.availability.find((a) => a.employeeId === 'p1').windows = [['10:00', '12:00']];
  assert.throws(() => validate(x), /вне доступности/);
});
test('Правка смены сохраняет другие окна и учитывает ручное ограничение доступности', () => {
  const origin = {
    windows: [
      ['08:00', '10:00'],
      ['11:00', '16:00'],
    ],
  };
  const current = { start: '11:00', end: '16:00' };
  const changed = { start: '11:30', end: '17:00' };
  assert.deepEqual(shiftWindow(origin, current, changed).windows, [
    ['08:00', '10:00'],
    ['11:30', '17:00'],
  ]);
  assert.deepEqual(shiftWindow(origin, current, { start: '11:30', end: '15:30' }).windows, origin.windows);
  assert.deepEqual(shiftWindow(origin, current, changed, { index: 1, value: ['11:00', '15:00'] }).windows, [
    ['08:00', '10:00'],
    ['11:00', '15:00'],
  ]);
});

import { saveSession, restoreSession, clearSession } from './web/session.js';
test('Восстановление исходника, правок и базы после F5, очистка и отказ хранилища', (t) => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'sessionStorage', previous);
    else delete globalThis.sessionStorage;
  });
  const data = new Map();
  const storage = {
    getItem: (key) => data.get(key),
    setItem: (key, value) => data.set(key, value),
    removeItem: (key) => data.delete(key),
  };
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: storage });
  assert.deepEqual(restoreSession(), {});
  const x = JSON.parse(readFileSync(new URL('./examples/acceptance/01-base.json', import.meta.url)));
  const base = calculate(x);
  const state = JSON.parse(
    JSON.stringify({
      x,
      source: 'test',
      original: { data: x },
      warnings: [],
      base,
      result: base,
      dirty: false,
      dep: x.departments[0].id,
      date: x.horizons[0].date,
      tab: 'Календарь',
      mode: 'День',
    }),
  );
  assert.ok(saveSession(state));
  assert.deepEqual(restoreSession(), state);
  state.dirty = true;
  state.x.inputRevision++;
  assert.ok(saveSession(state));
  assert.deepEqual(restoreSession(), state);
  clearSession();
  assert.deepEqual(restoreSession(), {});
  saveSession(state);
  storage.setItem = () => {
    throw Error('quota');
  };
  assert.equal(saveSession(state), false);
  assert.deepEqual(restoreSession(), {});
});

test('Правка перерыва не удаляет фактические часы и не меняет ставку', () => {
  const x = JSON.parse(readFileSync(new URL('../docs/Ritm-Demo.json', import.meta.url)));
  const shift = x.baseline.find((s) => s.actualHours > 0);
  const v = x.availability.find((a) => a.employeeId === shift.employeeId && a.date === shift.date);
  const employee = structuredClone(x.employees.find((e) => e.id === shift.employeeId));
  const times = {
    start: shift.start,
    end: shift.end,
    breakStart: shift.breakStart,
    breakEnd: shift.breakEnd,
  };
  const time = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
  const clock = (m) => String(Math.floor(m / 60)).padStart(2, '0') + (m % 60 ? ':30' : ':00');
  for (const delta of [30, 90]) {
    times.breakStart = clock(time(shift.breakStart) + delta);
    times.breakEnd = clock(time(shift.breakEnd) + delta);
    changeDay(
      x,
      [shift.employeeId],
      shift.date,
      shift.departmentId,
      'available',
      times,
      true,
      [],
      shiftWindow(v, shift, times),
    );
    validate(x);
    assert.deepEqual(
      x.employees.find((e) => e.id === shift.employeeId),
      employee,
    );
    assert.equal(
      x.baseline.find((b) => b.date === shift.date && b.employeeId === shift.employeeId).actualHours,
      shift.actualHours,
    );
  }
});
