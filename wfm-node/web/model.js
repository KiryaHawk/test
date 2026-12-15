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
export function mergeStaff(x, staff) {
  const byName = (s) => s.trim().replace(/\s+/g, ' ').toLowerCase();
  const deps = new Map();
  for (const d of staff.departments) {
    const existing = x.departments.find((k) => byName(k.name) === byName(d.name));
    const next = existing || { ...d, id: makeId() };
    if (!existing) x.departments.push(next);
    deps.set(d.id, next.id);
  }
  for (const e of staff.employees) {
    const matches = x.employees.filter((k) => byName(k.name) === byName(e.name));
    if (matches.length > 1) throw Error('Неоднозначное совпадение имён');
    const prev = matches[0];
    const record = { ...e, id: prev?.id || makeId(), departmentId: deps.get(e.departmentId) };
    if (prev && prev.departmentId !== record.departmentId)
      throw Error('Перевод в другой отдел подтвердите в карточке сотрудника');
    if (prev) Object.assign(prev, record);
    else x.employees.push(record);
  }
  return x;
}
export function applyShift(x, ids, date, departmentId, status, times, pin, alternative = []) {
  if (!ids.length) throw Error('Выберите сотрудников');
  const hit = (s) => s.date === date && ids.includes(s.employeeId);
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
      const s = { ...times, date, departmentId, employeeId };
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
  if (typeof raw === 'string') {
    const [header, ...lines] = raw
      .replace(/^\uFEFF/, '')
      .trim()
      .split(/\r?\n/);
    if (header.trim() !== 'date,department,hour,calls')
      throw Error('Нужны колонки date,department,hour,calls');
    rows = lines.map((l, i) => {
      const fields = l.split(',').map((s) => s.trim().replace(/^"|"$/g, ''));
      if (fields.length !== 4 || !/^\d+$/.test(fields[3])) throw Error('Проверьте CSV, строка ' + (i + 2));
      return { date: fields[0], department: fields[1], hour: fields[2], calls: Number(fields[3]) };
    });
  }
  if (!Array.isArray(rows) || !rows.length) throw Error('Нет строк прогноза');
  const y = structuredClone(x);
  const groups = new Map();
  y.forecast = rows.map(({ date, department, departmentId, department_id, hour, calls }, i) => {
    const dep = y.departments.find((d) =>
      department ? d.name === department : d.id === (departmentId || department_id),
    );
    if (!dep || !/^\d{2}:00$/.test(hour) || !Number.isSafeInteger(calls) || calls < 0)
      throw Error('Проверьте отдел, час и звонки в строке ' + (i + 2));
    const k = date + '|' + dep.id;
    if (!groups.has(k))
      groups.set(k, { date, departmentId: dep.id, start: hour, end: clock(slot(hour) + 2) });
    const g = groups.get(k);
    if (hour < g.start) g.start = hour;
    if (hour >= g.end) g.end = clock(slot(hour) + 2);
    return { date, departmentId: dep.id, hour, calls };
  });
  const first = [...groups.values()][0];
  const departments = new Set(rows.map((r) => r.department || r.departmentId || r.department_id));
  if (departments.size * new Set(rows.map((r) => r.date)).size !== groups.size)
    throw Error('Не хватает прогноза отдела на одну из выбранных дат');
  if ([...groups.values()].some((g) => g.start !== first.start || g.end !== first.end))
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
