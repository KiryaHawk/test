import { generateForecast } from './web/forecast.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { calculate, demand, time, validate } from './engine.mjs';
import { readExcel, example, withWeek } from './import.mjs';
import { forecastInput, allowMotion, applyShift } from './web/model.js';
import { serve } from './server.mjs';

const file = (name) => readFileSync(new URL('./examples/' + name, import.meta.url), 'utf8');
const auto = () => JSON.parse(file('auto.json'));
const demo = () => example(JSON.parse(file('dec15.json')));
function short() {
  const x = auto();
  Object.assign(x.rules, { ahtSeconds: 300, occupancy: 1 });
  Object.assign(x.rules.templates[0], { end: '11:00', breakStarts: ['09:30', '10:00'] });
  x.horizons[0].end = '11:00';
  x.forecast.pop();
  x.forecast.forEach((f) => (f.calls = 12));
  return x;
}
test('Потребность, округление вверх, рост на 20% и нулевая нагрузка', () => {
  assert.equal(demand(180, 300, 0.85), 18);
  assert.equal(demand(24, 300, 1), 2);
  assert.equal(demand(180, 300, 0.85, 1.2), 22);
  assert.equal(demand(90, 288, 0.8), 9);
  assert.equal(demand(0, 288, 0.8), 0);
  assert.equal(demand(1, 288, 0.8), 1);
  for (const a of [
    [-1, 300, 0.85],
    [1, 300, 0],
    [1, 0, 1],
    [1, 300, 1.1],
    [1, 300, 0.85, -1],
  ])
    assert.throws(() => demand(...a));
});
test('Автоназначение с нуля и перерывы в разных интервалах', () => {
  const r = calculate(short());
  assert.deepEqual(
    r.coverage.map((c) => c.onLine),
    [2, 1, 1, 2],
  );
  assert.equal(r.summary.coveragePct, 100);
  assert.equal(r.summary.surplusHours, 1);
  assert.equal(r.shifts.length, 2);
  assert.ok(!r.shifts.some((s) => s.employeeId === 'p3'));
  assert.ok(r.employees.every((e) => !('rate' in e)));
});
test('Больничный, сокращённое окно, неизвестная доступность', () => {
  const x = short();
  applyShift(x, ['p2'], x.horizons[0].date, 'A', 'sick');
  const r = calculate(x);
  assert.equal(r.summary.coveragePct, 75);
  assert.equal(r.summary.deficitHours, 0.5);
  x.availability[0].windows = [['09:30', '11:30']];
  assert.equal(calculate(x).shifts.length, 0);
  x.availability = [];
  assert.equal(calculate(x).daily[0].missingRecords, 3);
  assert.equal(calculate(x).summary.deficitHours, 2);
});
test('Нулевая нагрузка и отсутствие дневного норматива не создают ложную оценку', () => {
  const x = auto();
  x.rules.loadMultiplier = 0;
  x.dailyNeeds = [];
  const r = calculate(x);
  assert.equal(r.summary.coveragePct, null);
  assert.equal(r.daily[0].delta, null);
  assert.equal(r.shifts.length, 0);
});
test('15 декабря. Сохранены границы и длительность смен, проверка 4 → 0 → 3 чел.·ч', () => {
  const x = withWeek(demo(), JSON.parse(file('week.json')));
  const before = calculate({ ...x, locks: x.baseline }),
    r = calculate(x);
  assert.equal(before.daily[0].scheduled, 10);
  assert.equal(before.daily[0].required, 12);
  assert.equal(before.summary.deficitHours, 4);
  assert.equal(before.coverage.find((c) => c.start === '14:00').onBreak, 6);
  assert.equal(r.summary.deficitHours, 0);
  assert.equal(r.shifts.length, 10);
  for (const s of r.shifts) {
    const orig = x.baseline.find((o) => o.date === s.date && o.employeeId === s.employeeId);
    assert.deepEqual([s.start, s.end], [orig.start, orig.end]);
    assert.equal(time(s.breakEnd) - time(s.breakStart), 2);
  }
  x.forecast.find((f) => f.hour === '14:00').calls = 110;
  const peak = calculate(x);
  assert.equal(peak.summary.deficitHours, 3);
  assert.equal(peak.summary.peakDeficit, 1);
  assert.notEqual(peak.calculationId, r.calculationId);
});
test('Покрытие восстанавливается из расписания без двойного учёта', () => {
  for (const x of [demo(), short(), auto()]) {
    const r = calculate(x);
    for (const c of r.coverage) {
      const on = r.shifts.filter(
        (s) =>
          s.date === c.date &&
          s.departmentId === c.departmentId &&
          s.start <= c.start &&
          c.start < s.end &&
          !(s.breakStart <= c.start && c.start < s.breakEnd),
      );
      assert.equal(c.onLine, new Set(on.map((s) => s.employeeId)).size);
      assert.equal(c.onLine + c.onBreak, c.scheduled);
      assert.equal(c.required - c.onLine, c.deficit - c.surplus);
      assert.equal(c.deficit * c.surplus, 0);
    }
  }
});
test('Отклонение пропусков, дублей, неверного времени, вымышленных сотрудников и правил', () => {
  for (const mutate of [
    (x) => x.forecast.pop(),
    (x) => x.forecast.push(x.forecast[0]),
    (x) => (x.forecast[1].calls = -2),
    (x) => (x.availability[0].employeeId = 'ghost'),
    (x) => (x.availability[0].windows[0][0] = '09:10'),
    (x) => (x.rules.unknown = 3),
    (x) => (x.rules.templates[0].breakStarts = ['09:00']),
    (x) => x.employees.push(x.employees[0]),
    (x) => (x.rules.occupancy = 0),
  ]) {
    const x = auto();
    mutate(x);
    assert.throws(() => calculate(x));
  }
});
test('Лимит часов, отдых между днями и закрепления', () => {
  const x = auto();
  x.locks = calculate(x).shifts;
  for (const k of ['horizons', 'availability', 'forecast'])
    x[k].push(...x[k].map((o) => ({ ...o, date: '2026-12-16' })));
  x.rules.minRestMinutes = 22 * 60;
  assert.equal(calculate(x).daily[1].scheduled, 0);
  x.rules.minRestMinutes = 0;
  assert.equal(calculate(x).daily[1].scheduled, 2);
  x.rules.maxMinutesPerPeriod = 180;
  assert.equal(calculate(x).daily[1].scheduled, 0);
  x.rules.maxMinutesPerPeriod = 150;
  assert.throws(() => calculate(x));
});
test('Смещение перерыва только по заданным вариантам', () => {
  const x = demo(),
    y = allowMotion(x, 0, 0);
  assert.equal(calculate(y).summary.deficitHours, 4);
  assert.equal(calculate(allowMotion(y, 0, 60)).summary.deficitHours, 0);
  y.locks = [{ ...y.baseline[0], employeeId: 'ghost' }];
  assert.throws(() => calculate(y));
});
test('CSV и JSON дают одинаковый прогноз, пропущенный час отклоняется', () => {
  const x = auto(),
    csv =
      'date,department,hour,calls\n2026-12-15,Отдел А,09:00,20\n2026-12-15,Отдел А,10:00,10\n2026-12-15,Отдел А,11:00,20';
  const y = forecastInput(x, csv, 'Проверка');
  assert.deepEqual(calculate(y).coverage, calculate(x).coverage);
  assert.throws(() => validate(forecastInput(x, csv.replace(/.*10:00,10\n/, ''), 'Проверка')));
});
test('Локальный API и отказ при ошибке ввода', async (t) => {
  const server = serve();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const url = 'http://127.0.0.1:' + server.address().port;
  const post = (x) => fetch(url + '/api/calculate', { method: 'POST', body: JSON.stringify(x) });
  assert.equal((await fetch(url)).status, 200);
  const x = await (await fetch(url + '/api/example')).json();
  const r = await (await post(x)).json();
  assert.equal(r.summary.deficitHours, 0);
  assert.equal((await post({ ...x, forecast: [] })).status, 422);
  assert.throws(() => readExcel(Buffer.from('invalid')));
});
test('Контрольная книга. Сверка трёх листов и 29 замечаний по факту', { skip: !process.env.WFM_XLSX }, () => {
  const { data, counts, warnings } = readExcel(readFileSync(process.env.WFM_XLSX));
  const autoInput = generateForecast(data, '2026-12-15');
  assert.equal(autoInput.missing, 15);
  assert.equal(autoInput.data.forecast.length, 1080);
  assert.equal(calculate(autoInput.data).coverage.length, 2160);
  assert.deepEqual(counts, { employees: 50, scheduleRows: 1644, dailyNeeds: 90 });
  assert.equal(data.departments.length, 3);
  assert.equal(data.employees.filter((e) => e.rate === null).length, 1);
  assert.equal(data.employees.filter((e) => e.rate === 0).length, 1);
  assert.equal(data.dailyNeeds.filter((v) => v.required === 0).length, 8);
  const days = new Set(data.availability.map((v) => v.date));
  assert.equal(days.size * data.departments.length - counts.dailyNeeds, 15);
  assert.equal(days.size * counts.employees - counts.scheduleRows, 106);
  assert.equal(warnings.length, 29);
  assert.equal(warnings.filter((w) => w.message.includes('выше полной')).length, 5);
  assert.equal(data.forecast.length, 0);
  const y = forecastInput(data, file('demo_forecast.csv'), 'Синтетика');
  assert.equal(calculate(y).coverage.length, 144);
});
test('Разные отделы не компенсируют дефицит друг друга, результат воспроизводим', () => {
  const x = short();
  x.departments.push({ id: 'B', name: 'Новый отдел' });
  x.horizons.push({ ...x.horizons[0], departmentId: 'B' });
  x.forecast.push(...x.forecast.map((row) => ({ ...row, departmentId: 'B', calls: 24 })));
  x.locks = calculate(short()).shifts;
  for (const f of x.forecast) if (f.departmentId === 'A') f.calls = 0;
  const r = calculate(x),
    second = calculate(x);
  assert.deepEqual(r.coverage, second.coverage);
  assert.deepEqual(r.shifts, second.shifts);
  assert.equal(r.summary.peakDeficit, 2);
  assert.equal(r.summary.deficitHours, 4);
  assert.equal(r.summary.surplusHours, 3);
  assert.equal(r.summary.coveragePct, 0);
});
