import { randomUUID } from 'node:crypto';

export function check(ok, message, path = 'input') {
  if (!ok) throw Object.assign(new Error(message), { path });
}
const number = (v) => typeof v === 'number' && Number.isFinite(v);
const nat = (v) => Number.isSafeInteger(v) && v >= 0;
const text = (v) => typeof v === 'string' && v.trim().length > 0;
const day = (v) =>
  typeof v === 'string' &&
  /^\d{4}-\d\d-\d\d$/.test(v) &&
  Number.isFinite(Date.parse(v)) &&
  new Date(v).toISOString().slice(0, 10) === v;
export function time(t) {
  if (t === '24:00') return 48;
  check(
    typeof t === 'string' && /^([01]\d|2[0-3]):(00|30)$/.test(t),
    'Ожидается время ЧЧ:00 или ЧЧ:30. Получено ' + t,
  );
  return Number(t.slice(0, 2)) * 2 + (t.endsWith('30') ? 1 : 0);
}
export const clock = (t) => String(Math.floor(t / 2)).padStart(2, '0') + ':' + (t % 2 ? '30' : '00');
const key = (a, b) => a + '|' + b;
const dk = (r) => key(r.date, r.departmentId);
const ek = (r) => key(r.date, r.employeeId);
const same = (a, b) => a.start === b.start && a.end === b.end;
const shiftSame = (a, b) => same(a, b) && a.breakStart === b.breakStart && a.breakEnd === b.breakEnd;
function fraction(n) {
  const [digits, exp = 0] = String(n).split('e'),
    k = (digits.split('.')[1]?.length || 0) - Number(exp);
  return [BigInt(digits.replace('.', '')) * 10n ** BigInt(Math.max(-k, 0)), 10n ** BigInt(Math.max(k, 0))];
}
export function demand(calls, aht, occ, multiplier = 1) {
  check(number(multiplier) && multiplier >= 0, 'Множитель должен быть неотрицательным');
  check(
    nat(calls) && number(aht) && aht > 0 && number(occ) && occ > 0 && occ <= 1,
    'Проверьте звонки, длительность и занятость',
  );
  const [a, b] = fraction(aht),
    [c, d] = fraction(occ),
    [m, z] = fraction(multiplier),
    den = 3600n * b * c * z;
  const n = Number((BigInt(calls) * a * d * m + den - 1n) / den);
  check(nat(n) && n <= 1e9, 'Слишком большая нагрузка');
  return n;
}
function index(rows, fn, label) {
  const out = new Map();
  for (const [i, row] of rows.entries()) {
    check(row && typeof row === 'object', 'Некорректная запись', label + '[' + i + ']');
    const k = fn(row);
    check(text(k) && !out.has(k), 'Повтор или пустой ключ ' + k, label + '[' + i + ']');
    out.set(k, row);
  }
  return out;
}
function bounds(s) {
  const [a, b, l, u] = [s.start, s.end, s.breakStart, s.breakEnd].map(time);
  check(
    a < l && l < u && u < b,
    'Перерыв должен быть внутри смены у ' + (s.employeeId || 'сотрудника') + ' ' + (s.date || ''),
  );
  return [a, b, l, u];
}
function inspect(x, preview) {
  check(
    x && x.schemaVersion === 1 && nat(x.inputRevision) && ['auto', 'fixed'].includes(x.mode),
    'Нужен InputV1 с версией, режимом и ревизией',
  );
  for (const k of [
    'employees',
    'departments',
    'availability',
    'dailyNeeds',
    'horizons',
    'forecast',
    'baseline',
    'locks',
  ])
    check(Array.isArray(x[k]), 'Ожидается массив ' + k, k);
  const r = x.rules;
  check(
    r && r.slotMinutes === 30 && r.maxShiftsPerDay === 1 && Array.isArray(r.templates),
    'Правила v1 требуют шаг 30 минут и одну смену в день',
    'rules',
  );
  for (const k of Object.keys(r))
    check(
      [
        'slotMinutes',
        'maxShiftsPerDay',
        'templates',
        'ahtSeconds',
        'occupancy',
        'maxMinutesPerPeriod',
        'minRestMinutes',
        'loadMultiplier',
      ].includes(k),
      'Неизвестное правило ' + k,
      'rules',
    );
  for (const k of ['maxMinutesPerPeriod', 'minRestMinutes'])
    if (k in r) check(nat(r[k]), 'Некорректный лимит ' + k);
  if (!preview || x.horizons.length) demand(0, r.ahtSeconds, r.occupancy, r.loadMultiplier);
  if ('source' in x) check(text(x.source), 'Укажите источник текстом');
  const deps = index(x.departments, (v) => v.id, 'departments'),
    staff = index(x.employees, (v) => v.id, 'employees');
  check(deps.size && [...deps.values()].every((d) => text(d.name)), 'Укажите хотя бы один отдел с названием');
  for (const e of staff.values()) {
    if (e.defaultShift) bounds(e.defaultShift);
    check(
      text(e.name) && typeof e.active === 'boolean' && deps.has(e.departmentId),
      'Проверьте сотрудника и его отдел ' + e.id,
    );
    check(e.rate == null || (number(e.rate) && e.rate >= 0), 'Проверьте ставку ' + e.name);
  }
  const templates = index(r.templates, (v) => v.id, 'rules.templates');
  for (const t of templates.values()) {
    const a = time(t.start),
      b = time(t.end);
    check(
      a < b &&
        nat(t.breakMinutes) &&
        t.breakMinutes > 0 &&
        t.breakMinutes % 30 === 0 &&
        Array.isArray(t.breakStarts) &&
        t.breakStarts.length,
      'Проверьте шаблон ' + t.id,
    );
    for (const f of t.breakStarts)
      check(time(f) > a && time(f) + t.breakMinutes / 30 < b, 'Перерыв за границами шаблона ' + t.id);
  }
  const avail = index(x.availability, ek, 'availability');
  for (const v of avail.values()) {
    check(day(v.date) && staff.has(v.employeeId), 'Неизвестный сотрудник или дата ' + ek(v));
    check(
      ['available', 'sick', 'vacation', 'off'].includes(v.status) &&
        Array.isArray(v.windows) &&
        Array.isArray(v.templateIds),
      'Ошибочный статус или окна ' + ek(v),
    );
    if (v.status === 'available') {
      check(
        v.windows.length && v.templateIds.length && v.templateIds.every((id) => templates.has(id)),
        'Не заданы окна или шаблоны ' + ek(v),
      );
      for (const win of v.windows)
        check(
          Array.isArray(win) && win.length === 2 && time(win[0]) < time(win[1]),
          'Проверьте окно ' + ek(v),
        );
    } else
      check(
        !v.windows.length && !v.templateIds.length,
        'Удалите окна и шаблоны отсутствующего сотрудника ' + ek(v),
      );
  }
  const needs = index(x.dailyNeeds, dk, 'dailyNeeds'),
    hs = index(x.horizons, dk, 'horizons');
  for (const v of [...needs.values(), ...hs.values()])
    check(day(v.date) && deps.has(v.departmentId), 'Неизвестный отдел или дата ' + dk(v));
  for (const v of needs.values())
    check(v.required === null || nat(v.required), 'Дневной норматив должен быть целым и неотрицательным');
  const forecast = index(x.forecast, (v) => key(dk(v), v.hour), 'forecast');
  if (!preview) check(hs.size, 'Задайте период и почасовой прогноз');
  for (const [i, f] of x.forecast.entries()) {
    const h = hs.get(dk(f));
    check(
      h && time(f.hour) % 2 === 0 && f.hour >= h.start && f.hour < h.end,
      'Звонки вне периода ' + dk(f) + ' ' + f.hour,
      'forecast[' + i + ']',
    );
    check(
      nat(f.calls),
      'Звонки за ' + f.hour + ' должны быть целыми и неотрицательными',
      'forecast[' + i + '].calls',
    );
  }
  for (const h of hs.values()) {
    const a = time(h.start),
      b = time(h.end);
    check(a < b && !(a % 2 || b % 2), 'Период прогноза задаётся в полных часах');
    for (let i = a; i < b; i += 2)
      check(forecast.has(key(dk(h), clock(i))), 'Пропущен прогноз ' + dk(h) + ' ' + clock(i), 'forecast');
  }
  const baseline = index(x.baseline, ek, 'baseline'),
    locks = index(x.locks, ek, 'locks');
  function legal(s) {
    const e = staff.get(s.employeeId),
      v = avail.get(ek(s));
    check(
      day(s.date) && e?.active && e.departmentId === s.departmentId && v?.status === 'available',
      'Нельзя назначить ' + ek(s) + '. Проверьте отдел, доступность и активность',
    );
    bounds(s);
    check(
      v.windows.some(([a, b]) => a <= s.start && s.end <= b),
      'Смена вне доступности ' + ek(s),
    );
    check(
      v.templateIds.some((id) => {
        const t = templates.get(id);
        return (
          same(t, s) &&
          t.breakStarts.includes(s.breakStart) &&
          t.breakMinutes === 30 * (time(s.breakEnd) - time(s.breakStart))
        );
      }),
      'Не разрешена смена или перерыв ' + ek(s),
    );
    check(s.actualHours == null || (number(s.actualHours) && s.actualHours >= 0), 'Проверьте факт ' + ek(s));
  }
  for (const s of [...baseline.values(), ...locks.values()]) {
    legal(s);
    const h = hs.get(dk(s));
    if (h)
      check(
        s.start >= h.start && s.end <= h.end,
        'Смена ' + ek(s) + ' выходит за границы прогноза. Расширьте часы планирования.',
      );
  }
  function fits(s, others) {
    const start = Date.parse(s.date) / 60000 + time(s.start) * 30,
      end = start + 30 * (time(s.end) - time(s.start));
    let total = end - start;
    for (const o of others) {
      if (o.employeeId !== s.employeeId) continue;
      if (o.date === s.date) return false;
      const a = Date.parse(o.date) / 60000 + time(o.start) * 30,
        b = a + 30 * (time(o.end) - time(o.start));
      total += b - a;
      if (Math.max(start - b, a - end) < (r.minRestMinutes || 0)) return false;
    }
    return total <= (r.maxMinutesPerPeriod ?? Infinity);
  }
  const verify = (list) => {
    const checked = [];
    for (const s of list) {
      legal(s);
      check(fits(s, checked), 'Конфликт смен, лимита или отдыха ' + ek(s));
      checked.push(s);
    }
  };
  if (preview || x.mode === 'fixed') verify([...baseline.values()]);
  verify([...locks.values()]);
  if (x.mode === 'fixed')
    for (const s of locks.values())
      check(
        baseline.has(ek(s)) && same(baseline.get(ek(s)), s),
        'Закрепление меняет границы фиксированной смены ' + ek(s),
      );
  return { r, staff, avail, needs, hs, forecast, baseline, locks, templates, fits, verify };
}
export function validate(x) {
  inspect(x, true);
  return { errors: [] };
}
function choices(v, t, e) {
  if (!v.windows.some(([a, b]) => a <= t.start && b >= t.end)) return [];
  return t.breakStarts.map((start) => ({
    employeeId: e.id,
    departmentId: e.departmentId,
    date: v.date,
    start: t.start,
    end: t.end,
    breakStart: start,
    breakEnd: clock(time(start) + t.breakMinutes / 30),
  }));
}
const less = (a, b) => a.some((n, i) => n < b[i] && a.slice(0, i).every((v, k) => v === b[k]));
function optimize(groups, required, a, b) {
  const counts = required.map(() => 0);
  const cache = new Map();
  for (const g of groups)
    for (const s of g.options) {
      const [start, end, l, u] = bounds(s),
        slots = [];
      for (let t = Math.max(start, a); t < Math.min(end, b); t++) if (t < l || t >= u) slots.push(t - a);
      cache.set(s, slots);
    }
  function mark(s, d) {
    if (s) for (const j of cache.get(s)) counts[j] += d;
  }
  function score() {
    let loss = 0,
      peak = 0,
      extra = 0;
    for (let i = 0; i < counts.length; i++) {
      const delta = required[i] - counts[i];
      if (delta > 0) {
        loss += delta;
        peak = Math.max(peak, delta);
      } else extra -= delta;
    }
    return [loss, peak, extra];
  }
  const pool = groups.map((g) => (g.optional ? [null, ...g.options] : g.options));
  let best = null,
    solution = [];
  if (pool.length < 60 && pool.reduce((a, g) => a * g.length, 1) <= 40000) {
    const plan = [];
    function visit(i) {
      if (i === pool.length) {
        const s = score();
        if (!best || less(s, best)) {
          best = s;
          solution = plan.filter(Boolean);
        }
        return;
      }
      for (const v of pool[i]) {
        plan[i] = v;
        mark(v, 1);
        visit(i + 1);
        mark(v, -1);
      }
    }
    visit(0);
  } else {
    // Bounded coordinate descent for larger instances. Never relax hard rules.
    for (let pass = 0; pass < 6; pass++) {
      let changed = false;
      for (const [i, opts] of pool.entries()) {
        const old = solution[i];
        mark(old, -1);
        let chosen = null;
        best = null;
        for (const v of opts) {
          mark(v, 1);
          const s = score();
          mark(v, -1);
          if (!best || less(s, best)) {
            chosen = v;
            best = s;
          }
        }
        changed ||= old !== chosen;
        solution[i] = chosen;
        mark(chosen, 1);
      }
      if (!changed) break;
    }
  }
  return solution.filter(Boolean);
}
export function calculate(x) {
  const { r, staff, avail, needs, hs, forecast, baseline, locks, templates, fits, verify } = inspect(
    x,
    false,
  );
  const shifts = [],
    coverage = [],
    daily = [],
    warnings = [];
  const selected = new Map([...locks].filter(([k, s]) => !hs.has(dk(s))));
  for (const s of baseline.values()) if (!hs.has(dk(s)) && !selected.has(ek(s))) selected.set(ek(s), s);
  const reserved = [...selected.values(), ...locks.values()].filter((s, i, all) => all.indexOf(s) === i);
  verify(reserved);
  for (const h of [...hs.values()].sort((a, b) => dk(a).localeCompare(dk(b)))) {
    const a = time(h.start),
      b = time(h.end);
    const required = Array.from({ length: b - a }, (_, i) =>
      demand(
        forecast.get(key(dk(h), clock(a + i - (i % 2)))).calls,
        r.ahtSeconds,
        r.occupancy,
        r.loadMultiplier,
      ),
    );
    const groups = [];
    let missingRecords = 0;
    for (const e of [...staff.values()].sort((a, b) => a.id.localeCompare(b.id))) {
      if (e.departmentId !== h.departmentId || !e.active) continue;
      const k = key(h.date, e.id),
        v = avail.get(k),
        base = baseline.get(k),
        lock = locks.get(k);
      if (!v) {
        missingRecords++;
        continue;
      }
      if (v.status !== 'available') continue;
      if (lock) {
        groups.push({ options: [lock] });
        continue;
      }
      const fixed = x.mode === 'fixed';
      if (fixed && !base) continue;
      const options = v.templateIds
        .flatMap((id) => choices(v, templates.get(id), e))
        .filter(
          (s) => s.start >= h.start && s.end <= h.end && (!fixed || same(base, s)) && fits(s, reserved),
        );
      options.sort((a, b) => {
        const cost = (s) =>
          base
            ? Math.abs(time(s.start) - time(base.start)) +
              Math.abs(time(s.breakStart) - time(base.breakStart))
            : 0;
        return (
          cost(a) - cost(b) || a.start.localeCompare(b.start) || a.breakStart.localeCompare(b.breakStart)
        );
      });
      if (fixed) check(options.length, 'Невозможно сохранить обязательную смену ' + k);
      if (options.length) groups.push({ options, optional: !fixed });
    }
    const plan = optimize(groups, required, a, b);
    for (const s of plan) {
      if (!locks.has(ek(s))) reserved.push(s);
      shifts.push({ ...s, actualHours: undefined });
    }
    const norm = needs.get(dk(h))?.required ?? null;
    daily.push({
      date: h.date,
      departmentId: h.departmentId,
      scheduled: plan.length,
      required: norm,
      delta: norm == null ? null : plan.length - norm,
      missingRecords,
    });
    if (missingRecords)
      warnings.push({ code: 'MISSING', message: dk(h) + ' · нет записей у ' + missingRecords + ' чел.' });
  }
  verify([...selected.values(), ...shifts]);
  for (const lock of locks.values())
    if (hs.has(dk(lock)))
      check(
        shifts.some((s) => ek(s) === ek(lock) && shiftSame(s, lock)),
        'Потеряно закрепление',
      );
  const joint = new Map(),
    demandAt = new Map();
  let loss = 0,
    extra = 0,
    peak = 0,
    total = 0,
    peakRequired = 0,
    understaffed = 0;
  for (const h of hs.values()) {
    const intervals = shifts.filter((s) => dk(s) === dk(h)).map(bounds);
    for (let t = time(h.start); t < time(h.end); t++) {
      const required = demand(
        forecast.get(key(dk(h), clock(t - (t % 2)))).calls,
        r.ahtSeconds,
        r.occupancy,
        r.loadMultiplier,
      );
      const onLine = intervals.filter(([a, b, l, u]) => a <= t && t < b && (t < l || t >= u)).length;
      const deficit = Math.max(0, required - onLine),
        surplus = Math.max(0, onLine - required);
      const scheduled = intervals.filter(([a, b]) => a <= t && t < b).length;
      const callsExpected =
        (forecast.get(key(dk(h), clock(t - (t % 2)))).calls * (r.loadMultiplier ?? 1)) / 2;
      coverage.push({
        date: h.date,
        departmentId: h.departmentId,
        start: clock(t),
        end: clock(t + 1),
        required,
        onLine,
        deficit,
        surplus,
        scheduled,
        onBreak: scheduled - onLine,
        gap: onLine - required,
        covered: Math.min(onLine, required),
        callsExpected,
      });
      const k = key(h.date, t);
      joint.set(k, (joint.get(k) || 0) + deficit);
      peak = Math.max(peak, joint.get(k));
      demandAt.set(k, (demandAt.get(k) || 0) + required);
      peakRequired = Math.max(peakRequired, demandAt.get(k));
      total += required;
      understaffed += Number(deficit > 0);
      loss += deficit;
      extra += surplus;
    }
  }
  if (loss) warnings.push({ code: 'DEFICIT', message: 'Остаётся нехватка ' + loss / 2 + ' чел.·ч' });
  return {
    schemaVersion: 1,
    calculationId: randomUUID(),
    inputRevision: x.inputRevision,
    mode: x.mode,
    createdAt: new Date().toISOString(),
    parameters: { ...r, loadMultiplier: r.loadMultiplier ?? 1 },
    shifts,
    coverage,
    daily,
    employees: x.employees.map(({ rate, ...e }) => e),
    departments: x.departments,
    forecast: x.forecast,
    horizons: x.horizons,
    source: x.source || 'Ввод пользователя',
    method: x.method === 'manual' ? 'manual' : x.mode === 'fixed' ? 'fixed' : 'auto',
    summary: {
      peakRequired,
      coveragePct: total ? (100 * (total - loss)) / total : null,
      understaffed,
      deficitHours: loss / 2,
      peakDeficit: peak,
      surplusHours: extra / 2,
    },
    warnings,
  };
}
