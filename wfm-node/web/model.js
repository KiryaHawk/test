import { parseCSV, generatedLabel } from './forecast.js';
export const fmt = (n) => (n == null ? '—' : Number(n).toLocaleString('ru-RU'));
export const clock = (t) => String(Math.floor(t / 2)).padStart(2, '0') + ':' + (t % 2 ? '30' : '00');
export const slot = (s) => +s.slice(0, 2) * 2 + (s.endsWith('30') ? 1 : 0);
export const slots = (a, b) => Array.from({ length: Math.max(0, b - a) }, (_, i) => clock(a + i));
export const dateStr = (date, opts = { day: 'numeric', month: 'long', year: 'numeric' }) =>
  new Date(date + 'T12:00:00').toLocaleDateString('ru-RU', opts);
export function plus(date, n) {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function daysFor(date, mode) {
  const first = mode === 'Месяц' ? date.slice(0, 8) + '01' : date;
  const dow = (new Date(first).getUTCDay() + 6) % 7;
  return Array.from({ length: mode === 'Месяц' ? 42 : 7 }, (_, i) => plus(first, i - dow));
}
export const match = (s, d, k) => s.date === d && s.departmentId === k;
export const who = (s, d, id) => s.date === d && s.employeeId === id;
export const at = (s, t) => s.start <= t && t < s.end;
export const rest = (s, t) => s.breakStart <= t && t < s.breakEnd;
export const statuses = {
  available: 'Рабочий',
  off: 'Выходной',
  sick: 'Больничный',
  vacation: 'Отпуск',
  unknown: 'Нет записи',
};
export async function api(url, data) {
  const file = data instanceof Blob;
  const res = await fetch(
    '/api/' + url,
    data
      ? {
          method: 'POST',
          headers: { 'Content-Type': file ? 'application/octet-stream' : 'application/json' },
          body: file ? data : JSON.stringify(data),
        }
      : {},
  );
  const json = await res.json();
  if (!res.ok) throw Error(json.errors?.map((e) => e.message).join(' · ') || 'Сервис недоступен');
  return json;
}
export function saveJson(file, data) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  a.download = file + '.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export function dates(x) {
  return [...new Set([...x.availability, ...x.horizons, ...x.dailyNeeds].map((v) => v.date))].sort();
}
export const makeId = () => crypto.randomUUID();
const nameKey = (s) => s.trim().replace(/\s+/g, ' ').toLowerCase();
const byPerson = (row) => JSON.stringify([row.date, row.employeeId]);
const byUnit = (row) => JSON.stringify([row.date, row.departmentId]);
const sameShift = (a, b) =>
  ['start', 'end', 'breakStart', 'breakEnd', 'actualHours'].every(
    (k) => (a?.[k] ?? null) === (b?.[k] ?? null),
  );

export function firstSelection(data) {
  const h = data.horizons[0];
  if (h) return { date: h.date, dep: h.departmentId };
  const today = new Date().toLocaleDateString('sv-SE');
  const days = dates(data);
  const date = days.includes(today) ? today : days[0] || today;
  const a = data.availability.find((v) => v.date === date);
  return {
    date,
    dep:
      data.employees.find((e) => e.id === a?.employeeId)?.departmentId ??
      data.dailyNeeds.find((v) => v.date === date)?.departmentId ??
      data.departments[0].id,
  };
}

// Never match ordinal IDs between different workbooks.
export function combineExcel(current, input, staffOnly = false) {
  const x = structuredClone(current);
  const summary = { added: 0, changed: 0, kept: 0, days: 0, norms: 0, hours: 0, skipped: 0 };
  const deps = new Map(),
    people = new Map(),
    templates = new Map();
  for (const d of input.departments) {
    const found = x.departments.filter((k) => nameKey(k.name) === nameKey(d.name));
    if (found.length > 1) throw Error('Неоднозначное название отдела «' + d.name + '»');
    const next = found[0] || { ...d, id: makeId() };
    if (!found.length) x.departments.push(next);
    deps.set(d.id, next.id);
  }
  for (const e of input.employees) {
    const matches = x.employees.filter((k) => nameKey(k.name) === nameKey(e.name));
    if (matches.length > 1) throw Error('Неоднозначное ФИО «' + e.name + '». Уточните имя в справочнике.');
    const prev = matches[0];
    const record = { ...e, id: prev?.id || makeId(), departmentId: deps.get(e.departmentId) };
    if (prev && prev.departmentId !== record.departmentId)
      throw Error(e.name + ' · другой отдел. Подтвердите перевод в карточке сотрудника.');
    if (!prev) {
      x.employees.push(record);
      summary.added++;
    } else {
      const update = { ...prev, ...record, rate: record.rate ?? prev.rate };
      const changed =
        prev.active !== update.active ||
        prev.rate !== update.rate ||
        !sameShift(prev.defaultShift, update.defaultShift);
      if (changed && !staffOnly)
        throw Error(
          e.name +
            ' · отличаются данные сотрудника. Сначала обновите справочник через «Обновить только сотрудников».',
        );
      if (changed && !update.active && [...x.baseline, ...x.locks].some((s) => s.employeeId === prev.id))
        throw Error(e.name + ' · есть назначенные смены. Снимите их перед деактивацией.');
      if (changed) {
        Object.assign(prev, update);
        summary.changed++;
      } else summary.kept++;
    }
    people.set(e.id, record);
  }
  if (!staffOnly) {
    const days = new Map(x.availability.map((row) => [byPerson(row), row]));
    const old = new Map(x.baseline.map((row) => [byPerson(row), row]));
    const incoming = new Map(input.baseline.map((row) => [byPerson(row), row]));
    const locked = new Map(x.locks.map((row) => [byPerson(row), row]));
    const norms = new Map(x.dailyNeeds.map((row) => [byUnit(row), row]));
    for (const row of input.availability) {
      const e = people.get(row.employeeId);
      const v = { ...row, employeeId: e.id },
        key = byPerson(v),
        prior = days.get(key);
      const shift = incoming.get(byPerson(row));
      if (prior) {
        if (
          prior.status !== v.status ||
          !sameShift(old.get(key), shift) ||
          (locked.has(key) && !sameShift(locked.get(key), shift))
        )
          throw Error(
            e.name +
              ' · ' +
              v.date +
              ' · другой статус, смена, факт или перерыв. Исправьте конфликт либо замените весь набор.',
          );
        summary.skipped++;
        continue;
      }
      v.templateIds = row.templateIds.map((id) => {
        if (!templates.has(id)) {
          const t = input.rules.templates.find((t) => t.id === id);
          const found = x.rules.templates.find(
            (o) =>
              o.start === t.start &&
              o.end === t.end &&
              o.breakMinutes === t.breakMinutes &&
              JSON.stringify(o.breakStarts) === JSON.stringify(t.breakStarts),
          );
          const next = found || { ...t, id: makeId() };
          if (!found) x.rules.templates.push(next);
          templates.set(id, next.id);
        }
        return templates.get(id);
      });
      x.availability.push(v);
      summary.days++;
      if (shift) x.baseline.push({ ...shift, employeeId: e.id, departmentId: e.departmentId });
    }
    for (const row of input.dailyNeeds) {
      const v = { ...row, departmentId: deps.get(row.departmentId) },
        prior = norms.get(byUnit(v));
      if (prior) {
        if (prior.required !== v.required)
          throw Error(
            row.date +
              ' · ' +
              x.departments.find((d) => d.id === v.departmentId).name +
              ' · разные дневные нормативы. Проверьте файл.',
          );
        summary.skipped++;
        continue;
      }
      x.dailyNeeds.push(v);
      summary.norms++;
    }
    if (input.forecast.length) {
      const remap = (row) => ({ ...row, departmentId: deps.get(row.departmentId) });
      const stat = appendForecast(x, {
        forecast: input.forecast.map(remap),
        horizons: input.horizons.map(remap),
        source: input.source,
      });
      summary.hours = stat.added;
      summary.skipped += stat.skipped;
    }
  }
  x.inputRevision++;
  return { y: x, summary };
}

export function appendForecast(x, input) {
  const hourKey = (row) => JSON.stringify([row.date, row.departmentId, row.hour]);
  const hours = new Map(x.forecast.map((r) => [hourKey(r), r]));
  const periods = new Map(x.horizons.map((r) => [byUnit(r), r]));
  let added = 0,
    skipped = 0;
  for (const f of input.forecast) {
    const old = hours.get(hourKey(f));
    if (old) {
      if (old.calls !== f.calls)
        throw Error(
          'Разное число звонков · ' +
            f.date +
            ' · ' +
            x.departments.find((d) => d.id === f.departmentId)?.name +
            ' · ' +
            f.hour +
            '. Выберите замену прогноза или исправьте файл.',
        );
      skipped++;
      continue;
    }
    x.forecast.push(f);
    added++;
  }
  for (const h of input.horizons) {
    const prev = periods.get(byUnit(h));
    if (!prev) x.horizons.push({ ...h });
    else {
      if (h.start < prev.start) prev.start = h.start;
      if (h.end > prev.end) prev.end = h.end;
    }
  }
  if (added) {
    x.rules.ahtSeconds ??= 300;
    x.rules.occupancy ??= 0.85;
    x.source =
      x.forecast.length === added
        ? input.source
        : 'Объединённый прогноз' + (x.source?.includes(generatedLabel) ? ' · ' + generatedLabel : '');
  }
  return { added, skipped };
}

// Keep independent availability windows intact. Only the displayed window can change.
export function shiftWindow(origin, original, times, override) {
  const windows = origin?.windows || [];
  const covers =
    (s) =>
    ([a, b]) =>
      a <= s.start && s.end <= b;
  const oldIndex = Math.max(0, windows.findIndex(covers(original)));
  const match = windows.findIndex(covers(times));
  const index = override ? override.index : match >= 0 ? match : oldIndex;
  const before = windows[index];
  const value = override?.value || (!before || match < 0 ? [times.start, times.end] : before);
  return {
    index,
    value,
    changed: !!before && (before[0] !== value[0] || before[1] !== value[1]),
    windows: before ? windows.map((win, i) => (i === index ? value : win)) : [value],
  };
}

export function changeDay(x, ids, date, dep, status, times, pin, alternatives, window, saveDefault) {
  const id = ids[0];
  const single = !!window && ids.length === 1;
  const previous = single && x.availability.find((v) => who(v, date, id));
  const allowed =
    status === 'available' &&
    previous?.status === 'available' &&
    !alternatives.length &&
    x.rules.templates.some(
      (t) =>
        previous.templateIds.includes(t.id) &&
        t.start === times.start &&
        t.end === times.end &&
        t.breakStarts.includes(times.breakStart) &&
        t.breakMinutes === (slot(times.breakEnd) - slot(times.breakStart)) * 30,
    );
  if (allowed) {
    const previousShift = x.baseline.find((b) => who(b, date, id));
    const edit = {
      ...times,
      actualHours: previousShift?.actualHours,
      employeeId: id,
      departmentId: dep,
      date,
    };
    x.baseline = x.baseline.filter((b) => !who(b, date, id)).concat(edit);
    x.locks = x.locks.filter((b) => !who(b, date, id));
    if (pin) x.locks.push(edit);
  } else {
    applyShift(x, ids, date, dep, status, times, pin, alternatives);
  }
  if (status === 'available' && single) {
    x.availability.find((v) => who(v, date, id)).windows = window.windows;
    if (saveDefault) x.employees.find((e) => e.id === id).defaultShift = { ...times };
  }
}

export function applyShift(x, ids, date, departmentId, status, times, pin, alternative = []) {
  if (!ids.length) throw Error('Выберите сотрудников');
  const hit = (s) => s.date === date && ids.includes(s.employeeId);
  const actual = new Map(x.baseline.filter(hit).map((s) => [s.employeeId, s.actualHours]));
  for (const k of ['baseline', 'availability', 'locks']) x[k] = x[k].filter((s) => !hit(s));
  if (status === 'unknown') return;
  let template;
  if (status === 'available') {
    const { start, end, breakStart, breakEnd } = times,
      breakMinutes = (slot(breakEnd) - slot(breakStart)) * 30;
    const breakStarts = [...new Set([breakStart, ...alternative])].sort();
    template = { id: makeId(), start, end, breakMinutes, breakStarts };
    x.rules.templates.push(template);
  }
  for (const employeeId of ids) {
    const v = { date, employeeId, status, windows: [], templateIds: [] };
    if (template) {
      const s = { ...times, date, departmentId, employeeId, actualHours: actual.get(employeeId) };
      v.windows = [[s.start, s.end]];
      v.templateIds = [template.id];
      x.baseline.push(s);
      if (pin) x.locks.push({ ...s });
    }
    x.availability.push(v);
  }
}
export function dayView(x, r, date, dep) {
  const is = (s) => match(s, date, dep);
  const result = r?.daily.find(is);
  const people = x.employees.filter((e) => e.departmentId === dep && e.active);
  const shifts = (result ? r.shifts : x.baseline).filter(is);
  const avail = new Map(x.availability.filter((a) => a.date === date).map((v) => [v.employeeId, v]));
  const coverage = r?.coverage.filter(is) || [];
  const missing = people.filter((e) => !avail.has(e.id)).length;
  const norm = x.dailyNeeds.find(is)?.required ?? null;
  const scheduled = new Set(shifts.map((s) => s.employeeId)).size;
  const allTimes = shifts.concat(coverage, x.horizons.filter(is));
  const from = allTimes.length ? Math.min(...allTimes.map((s) => slot(s.start))) : 16;
  const to = allTimes.length ? Math.max(...allTimes.map((s) => slot(s.end))) : 38;
  const list = slots(from, to).map((t) => {
    const inside = shifts.filter((s) => at(s, t)),
      breaks = inside.filter((s) => rest(s, t));
    return {
      start: t,
      end: clock(slot(t) + 1),
      onLine: inside.length - breaks.length,
      ...coverage.find((c) => c.start === t),
      breaks,
      inside,
    };
  });
  const loss = coverage.length ? coverage.reduce((a, v) => a + v.deficit, 0) / 2 : null;
  const peak = coverage.length ? Math.max(...coverage.map((c) => c.deficit)) : null;
  return {
    people,
    shifts,
    avail,
    missing,
    norm,
    scheduled,
    list,
    coverage,
    loss,
    peak,
    delta: norm == null ? null : scheduled - norm,
  };
}

export function forecastInput(x, raw, source) {
  let rows = raw;
  if (typeof raw === 'string') rows = parseCSV(raw);
  if (!Array.isArray(rows) || !rows.length) throw Error('Нет строк прогноза');
  const y = structuredClone(x);
  const groups = new Map(),
    seen = new Set();
  y.forecast = rows.map(({ date, department, departmentId, department_id, hour, calls }, i) => {
    const dep = y.departments.find((d) =>
      department ? d.name === department : d.id === (departmentId || department_id),
    );
    if (!dep || !/^\d{2}:00$/.test(hour) || !Number.isSafeInteger(calls) || calls < 0)
      throw Error('Проверьте отдел, час и звонки в строке ' + (i + 2));
    const k = date + '|' + dep.id;
    if (seen.has(k + '|' + hour)) throw Error('Повтор часа прогноза в строке ' + (i + 2));
    seen.add(k + '|' + hour);
    if (!groups.has(k))
      groups.set(k, { date, departmentId: dep.id, start: hour, end: clock(slot(hour) + 2) });
    const g = groups.get(k);
    if (hour < g.start) g.start = hour;
    if (hour >= g.end) g.end = clock(slot(hour) + 2);
    return { date, departmentId: dep.id, hour, calls };
  });
  const first = [...groups.values()][0];
  const departments = new Set(rows.map((r) => r.department || r.departmentId || r.department_id));
  const currentGroups = new Set(x.horizons.map((g) => g.date + '|' + g.departmentId));
  const sameScope =
    currentGroups.size === groups.size && [...groups.keys()].every((k) => currentGroups.has(k));
  const knownHours = new Set(x.forecast.map((r) => JSON.stringify([r.date, r.departmentId, r.hour])));
  const patch = y.forecast.every((r) => knownHours.has(JSON.stringify([r.date, r.departmentId, r.hour])));
  if (!patch && !sameScope && departments.size * new Set(rows.map((r) => r.date)).size !== groups.size)
    throw Error('Не хватает прогноза отдела на одну из выбранных дат');
  if (
    !patch &&
    !sameScope &&
    [...groups.values()].some((g) => g.start !== first.start || g.end !== first.end)
  )
    throw Error('Во всех отделах и датах должен быть полный одинаковый диапазон часов');
  y.horizons = [...groups.values()];
  y.rules.ahtSeconds ??= 300;
  y.rules.occupancy ??= 0.85;
  y.rules.loadMultiplier = 1;
  y.source = source;
  y.inputRevision++;
  return y;
}
export function allowMotion(data, maxShift, maxBreak) {
  const x = structuredClone(data);
  const map = new Map(x.rules.templates.map((t) => [t.id, t]));
  const expanded = new Map();
  const original = new Map(x.baseline.map((s) => [s.date + '|' + s.employeeId, s]));
  for (const v of x.availability) {
    const b = original.get(v.date + '|' + v.employeeId);
    if (!b || v.status !== 'available') continue;
    const a = slot(b.start),
      end = slot(b.end),
      l = slot(b.breakStart),
      u = slot(b.breakEnd);
    v.templateIds = [];
    for (let delta = -maxShift; delta <= maxShift; delta += 30) {
      const d = delta / 30;
      if (a + d < 0 || end + d > 48 || !v.windows.some(([w, z]) => slot(w) <= a + d && slot(z) >= end + d))
        continue;
      const starts = [];
      for (let move = -maxBreak; move <= maxBreak; move += 30) {
        if (l + move / 30 > a && u + move / 30 < end) starts.push(clock(l + d + move / 30));
      }
      const id = 'm-' + [a, end, l, u, d, maxBreak].join('-');
      expanded.set(id, {
        id,
        start: clock(a + d),
        end: clock(end + d),
        breakMinutes: 30 * (u - l),
        breakStarts: starts,
      });
      v.templateIds.push(id);
    }
  }
  const used = new Set(x.availability.flatMap((v) => v.templateIds));
  x.rules.templates = [...new Map([...map, ...expanded]).values()].filter((t) => used.has(t.id));
  return x;
}
export function scope(r) {
  return JSON.stringify(r?.coverage.map((c) => [c.date, c.departmentId, c.start]).sort() || []);
}
export function pct(n) {
  return n == null ? 'Нет нагрузки' : n.toLocaleString('ru-RU', { maximumFractionDigits: 2 }) + '%';
}

export function selectionSummary(calc, date, dep) {
  const rows = calc.coverage.filter((c) => match(c, date, dep));
  const total = (k) => rows.reduce((n, c) => n + c[k], 0);
  return {
    coveragePct: total('required') ? (100 * total('covered')) / total('required') : null,
    deficitHours: total('deficit') / 2,
    surplusHours: total('surplus') / 2,
    peakDeficit: Math.max(0, ...rows.map((c) => c.deficit)),
    peakRequired: Math.max(0, ...rows.map((c) => c.required)),
    understaffed: rows.filter((c) => c.deficit > 0).length,
  };
}
