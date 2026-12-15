import { inflateRawSync } from 'node:zlib';
import sax from 'sax';
import { check, time, clock, validate } from './engine.mjs';
import { posix } from 'node:path';

// Read only the OpenXML parts we use, without extracting anything to disk.
function archive(b) {
  const files = new Map();
  let end = b.length - 22,
    budget = 40 * 1024 * 1024;
  while (end >= Math.max(0, b.length - 65558) && b.readUInt32LE(end) !== 0x06054b50) end--;
  check(end >= 0 && b.readUInt32LE(end) === 0x06054b50, 'Нужен файл .xlsx');
  let i = b.readUInt32LE(end + 16);
  for (let n = b.readUInt16LE(end + 10); n; n--) {
    check(b.readUInt32LE(i) === 0x02014b50, 'Повреждён каталог XLSX');
    const len = b.readUInt16LE(i + 28),
      path = b.toString('utf8', i + 46, i + 46 + len);
    files.set(path, [b.readUInt32LE(i + 42), b.readUInt16LE(i + 10), b.readUInt32LE(i + 20)]);
    i += 46 + len + b.readUInt16LE(i + 30) + b.readUInt16LE(i + 32);
  }
  return (path, optional = false) => {
    if (!files.has(path) && optional) return '';
    check(files.has(path), 'Нет части XLSX ' + path);
    const [at, mode, len] = files.get(path);
    check(mode === 8 || mode === 0, 'Неподдерживаемое сжатие XLSX');
    const p = at + 30 + b.readUInt16LE(at + 26) + b.readUInt16LE(at + 28);
    const data =
      mode === 8
        ? inflateRawSync(b.subarray(p, p + len), { maxOutputLength: budget })
        : b.subarray(p, p + len);
    budget -= data.length;
    check(budget > 0, 'Слишком большой XLSX');
    return data.toString('utf8');
  };
}
function xml(src, open, close = () => {}, text = () => {}) {
  if (!src) return;
  check(!/<!DOCTYPE/i.test(src), 'Недопустимый XML');
  const parser = sax.parser(true, { strictEntities: true });
  parser.onopentag = (t) => open(t.name.split(':').pop(), t.attributes);
  parser.onclosetag = (t) => close(t.split(':').pop());
  parser.ontext = text;
  parser.oncdata = text;
  parser.write(src).close();
}
function workbook(bytes) {
  const part = archive(bytes),
    refs = {},
    sheets = new Map(),
    strings = [];
  xml(part('xl/_rels/workbook.xml.rels'), (n, a) => {
    if (n === 'Relationship') refs[a.Id] = a.Target;
  });
  xml(part('xl/workbook.xml'), (n, a) => {
    if (n === 'workbookPr') check(!['1', 'true'].includes(a.date1904), 'Календарь 1904 не поддерживается');
    if (n === 'sheet') {
      const path = refs[a['r:id']];
      check(path, 'Неверная ссылка на лист');
      sheets.set(a.name.trim(), posix.resolve('/xl', path).slice(1));
    }
  });
  let reading = false,
    value = '';
  xml(
    part('xl/sharedStrings.xml', true),
    (n) => {
      if (n === 'si') value = '';
      if (n === 't') reading = true;
    },
    (n) => {
      if (n === 'si') strings.push(value);
      if (n === 't') reading = false;
    },
    (s) => {
      if (reading) value += s;
    },
  );
  const sheetsByKey = new Map();
  for (const name of sheets.keys()) {
    const k = sheetKey(name);
    check(!sheetsByKey.has(k), 'Повтор листа «' + name + '»');
    sheetsByKey.set(k, name);
  }
  const read = (key, headersOnly = false) => {
    const name = sheetsByKey.get(sheetKey(key)) || key;
    check(sheets.has(name), 'Нет листа «' + name + '»');
    const rows = [];
    let row, col, type;
    xml(
      part(sheets.get(name)),
      (n, a) => {
        if (n === 'row') row = { line: Number(a.r) };
        if (n === 'c') {
          col = a.r.replace(/\d/g, '');
          type = a.t;
          value = '';
        }
        if (n === 'v' || n === 't') reading = true;
        if (!headersOnly && n === 'f')
          check(false, name + ' · строка ' + row.line + ' — замените формулу значением');
      },
      (n) => {
        if (n === 'v' || n === 't') reading = false;
        if (n === 'c' && value !== '' && (!headersOnly || !rows.length)) {
          const v = type === 's' ? strings[Number(value)] : !type || type === 'n' ? Number(value) : value;
          check(v != null && type !== 'e', name + ' · неверная ячейка ' + col + row.line);
          if (String(v).trim() !== '') row[col] = typeof v === 'string' ? v.trim() : v;
        }
        if (n === 'row' && Object.keys(row).length > 1) rows.push(row);
      },
      (s) => {
        if (reading) value += s;
      },
    );
    return rows;
  };
  read.has = (key) => sheetsByKey.has(sheetKey(key));
  read.names = [...sheets.keys()];
  return read;
}
const sheetKey = (s) => {
  const key = norm(s);
  return (
    {
      персонал: 'сотрудники',
      график: 'график смен',
      смены: 'график смен',
      нормативы: 'потребность',
      'прогноз звонков': 'прогноз',
    }[key] || key
  );
};
const labels = {
  Прогноз: ['Дата', 'Отдел', 'Час', 'Звонки'],
  Сотрудники: [
    'ФИО',
    'Отдел',
    'Ставка, ₽/ч',
    'Начало смены по умолчанию',
    'Окончание смены по умолчанию',
    'Начало перерыва по умолчанию',
    'Окончание перерыва по умолчанию',
    'Статус',
  ],
  'График смен': [
    'Дата',
    'Отдел',
    'ФИО сотрудника',
    'Статус дня',
    'Начало смены',
    'Окончание смены',
    'Начало перерыва',
    'Окончание перерыва',
    'Факт, ч',
  ],
  Потребность: ['Дата', 'Отдел', 'Требуется сотрудников'],
};
const norm = (s) =>
  String(s ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
function excelDate(v) {
  if (typeof v === 'number' && Number.isInteger(v) && v > 60 && v < 2958466)
    return new Date((v - 25569) * 86400000).toISOString().slice(0, 10);
  const s = String(v).replace(/^(\d\d)\.(\d\d)\.(\d{4})$/, '$3-$2-$1');
  check(
    /^\d{4}-\d\d-\d\d$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().startsWith(s),
    'Некорректная дата',
  );
  return s;
}
function excelTime(v) {
  if (typeof v === 'number') {
    const sec = Math.round(v * 86400);
    check(sec >= 0 && sec < 86400 && sec % 1800 === 0, 'Время должно быть кратно получасу');
    return clock(sec / 1800);
  }
  const t = String(v)
    .replace(/^(\d):/, '0$1:')
    .replace(/^(\d\d:\d\d):00$/, '$1');
  time(t);
  return t;
}
function shift(row, offset) {
  const [start, end, breakStart, breakEnd] = row.slice(offset, offset + 4).map(excelTime);
  check(start < breakStart && breakStart < breakEnd && breakEnd < end, 'Проверьте границы смены и перерыва');
  return { start, end, breakStart, breakEnd };
}
function amount(v, label) {
  if (v == null) return null;
  check(typeof v === 'number' && Number.isFinite(v) && v >= 0, 'Проверьте ' + label);
  return v;
}
function empty() {
  return {
    schemaVersion: 1,
    inputRevision: 1,
    mode: 'fixed',
    employees: [],
    departments: [],
    availability: [],
    dailyNeeds: [],
    baseline: [],
    locks: [],
    forecast: [],
    horizons: [],
    rules: { slotMinutes: 30, maxShiftsPerDay: 1, ahtSeconds: null, occupancy: null, templates: [] },
  };
}
function matching(head, label) {
  const aliases = {
    ФИО: ['фио сотрудника'],
    'ФИО сотрудника': ['фио'],
    'Статус дня': ['статус'],
    'Ставка, ₽/ч': ['ставка', 'ставка, руб/ч'],
    'Факт, ч': ['факт'],
    'Требуется сотрудников': ['норматив', 'требуется'],
    Час: ['время'],
    Звонки: ['попытки', 'количество звонков'],
  };
  return Object.keys(head).filter(
    (c) => c !== 'line' && [norm(label), ...(aliases[label] || [])].includes(norm(head[c])),
  );
}
const optionalColumn = (label) =>
  label.endsWith('по умолчанию') || label === 'Факт, ч' || label === 'Ставка, ₽/ч';
export function excelLayout(bytes) {
  const read = workbook(bytes);
  const sheets = read.names.map((name) => {
    const [head = {}] = read(name, true);
    const fields = Object.entries(head)
      .filter(([col]) => col !== 'line')
      .map(([col, title]) => ({ col, title: String(title) }));
    return {
      name,
      fields,
      defaults: Object.fromEntries(
        Object.values(labels)
          .flat()
          .map((l) => [l, matching(head, l)[0] || '']),
      ),
    };
  });
  const types = ['Сотрудники', 'График смен', 'Потребность', 'Прогноз'].map((name) => ({
    name,
    fields: labels[name].map((label) => ({ label, optional: optionalColumn(label) })),
    index: sheets.findIndex((s) => sheetKey(s.name) === sheetKey(name)),
  }));
  return { sheets, types };
}
export function readExcel(bytes, mode = 'full', mapping = null) {
  const ignoredSheets = [];
  const source = workbook(bytes),
    x = empty(),
    warnings = [],
    deps = new Map(),
    names = new Map(),
    seen = new Set(),
    norms = new Set();
  let read = source;
  if (mapping) {
    const links = new Map(),
      used = new Set();
    check(Array.isArray(mapping.entries), 'Проверьте соответствие листов');
    for (const { type, index, columns } of mapping.entries) {
      check(
        Object.hasOwn(labels, type) &&
          !links.has(type) &&
          Number.isInteger(index) &&
          source.names[index] &&
          !used.has(index),
        'Один лист можно использовать только один раз',
      );
      check(
        Array.isArray(columns) &&
          columns.length === labels[type].length &&
          new Set(columns.filter(Boolean)).size === columns.filter(Boolean).length,
        'Выберите разные колонки для полей листа «' + type + '»',
      );
      links.set(type, { index, columns });
      used.add(index);
    }
    check(links.has('Сотрудники'), 'Укажите лист с сотрудниками');
    read = (key) => source(source.names[links.get(key).index]);
    read.has = (k) => links.has(k);
    read.names = [...links.keys()];
    read.mapping = links;
    ignoredSheets.push(...source.names.filter((n, i) => !used.has(i)));
  }
  function each(sheet, fn) {
    const [head, ...rows] = read(sheet);
    check(head && (rows.length || sheet !== 'Сотрудники'), 'Пустой лист ' + sheet);
    const cols = labels[sheet].map((label, i) => {
      if (mapping) {
        const col = read.mapping.get(sheet).columns[i];
        check(
          (!col && optionalColumn(label)) ||
            (typeof col === 'string' && /^[A-Z]+$/.test(col) && Object.hasOwn(head, col)),
          'Укажите колонку «' + label + '» на листе «' + sheet + '»',
        );
        return col || undefined;
      }
      const cols = matching(head, label);
      check(cols.length < 2, 'Повтор столбца «' + label + '» на листе «' + sheet + '»');
      const optional = label.endsWith('по умолчанию') || label === 'Факт, ч' || label === 'Ставка, ₽/ч';
      check(cols.length || optional, 'В листе «' + sheet + '» отсутствует столбец «' + label + '»');
      return cols[0];
    });
    for (const row of rows)
      try {
        fn(
          cols.map((c) => row[c]),
          row.line,
        );
      } catch (e) {
        throw Object.assign(new Error(sheet + ' · строка ' + row.line + ' · ' + e.message), {
          sheet,
          row: row.line,
          path: sheet + '!' + row.line,
        });
      }
  }
  each('Сотрудники', (r) => {
    const name = norm(r[0]),
      dep = norm(r[1]);
    check(
      typeof r[0] === 'string' && typeof r[1] === 'string' && name && dep && !names.has(name),
      'Нет имени, отдела или неоднозначное ФИО',
    );
    check(['активен', 'неактивен', 'не активен'].includes(norm(r[7])), 'Проверьте статус сотрудника');
    if (!deps.has(dep)) {
      const d = { id: 'd' + (deps.size + 1), name: r[1] };
      deps.set(dep, d.id);
      x.departments.push(d);
    }
    const e = {
      id: 'e' + (names.size + 1),
      name: r[0],
      departmentId: deps.get(dep),
      active: norm(r[7]) === 'активен',
      rate: amount(r[2], 'ставку'),
    };
    if (r.slice(3, 7).some((v) => v != null)) e.defaultShift = shift(r, 3);
    x.employees.push(e);
    names.set(name, e);
  });
  if (mode === 'full') {
    const known = ['Сотрудники', 'График смен', 'Потребность', 'Прогноз'];
    const ignored = read.names.filter((n) => !known.some((k) => sheetKey(k) === sheetKey(n)));
    check(
      !ignored.length || read.has('График смен') || read.has('Прогноз') || read.has('Потребность'),
      'Не распознаны листы «' +
        ignored.join('», «') +
        '». Ожидается «График смен», «Потребность» или «Прогноз». Для одного справочника оставьте только лист сотрудников.',
    );
    ignoredSheets.push(...ignored);
    if (read.has('График смен'))
      each('График смен', (r, line) => {
        const date = excelDate(r[0]),
          e = names.get(norm(r[2])),
          dep = deps.get(norm(r[1]));
        check(e && e.departmentId === dep, 'Неизвестный сотрудник или другой отдел');
        const status = new Map([
          ['рабочая смена', 'available'],
          ['рабочий', 'available'],
          ['рабочий день', 'available'],
          ['выходной', 'off'],
          ['отпуск', 'vacation'],
          ['больничный', 'sick'],
        ]).get(norm(r[3]));
        check(status && !seen.has(date + e.id), 'Неизвестный статус или повтор дня сотрудника');
        seen.add(date + e.id);
        const v = { date, employeeId: e.id, status, windows: [], templateIds: [] };
        if (status === 'available') {
          check(e.active, 'Смена неактивного сотрудника');
          const s = shift(r, 4),
            actualHours = amount(r[8], 'факт');
          x.baseline.push({ ...s, actualHours, date, departmentId: dep, employeeId: e.id });
          const breakMinutes = (time(s.breakEnd) - time(s.breakStart)) * 30;
          const id = [s.start, s.end, s.breakStart, s.breakEnd].join('/');
          if (!x.rules.templates.some((t) => t.id === id))
            x.rules.templates.push({
              id,
              start: s.start,
              end: s.end,
              breakMinutes,
              breakStarts: [s.breakStart],
            });
          v.windows = [[s.start, s.end]];
          v.templateIds = [id];
          const full = (time(s.end) - time(s.start)) / 2;
          if (actualHours > full - breakMinutes / 60)
            warnings.push({
              code: 'ACTUAL',
              message:
                'График смен · строка ' +
                line +
                ' · ' +
                (actualHours > full ? 'факт выше полной смены' : 'факт выше плана без перерыва'),
            });
        } else
          check(
            r.slice(4).every((v) => v == null),
            'В день отсутствия указаны часы',
          );
        x.availability.push(v);
      });
    if (read.has('Потребность'))
      each('Потребность', (r) => {
        const date = excelDate(r[0]),
          departmentId = deps.get(norm(r[1])),
          required = amount(r[2], 'норматив');
        check(
          departmentId &&
            !norms.has(date + departmentId) &&
            (required === null || Number.isSafeInteger(required)),
          'Проверьте отдел, повтор даты и целый норматив',
        );
        norms.add(date + departmentId);
        x.dailyNeeds.push({ date, departmentId, required });
      });
    if (read.has('Прогноз')) {
      const groups = new Map(),
        hours = new Set();
      each('Прогноз', (r) => {
        const date = excelDate(r[0]),
          departmentId = deps.get(norm(r[1])),
          hour = excelTime(r[2]),
          calls = amount(r[3], 'число звонков');
        check(
          departmentId && hour.endsWith(':00') && hour < '24:00' && Number.isSafeInteger(calls),
          'Проверьте отдел, целый час и количество звонков',
        );
        const key = date + '|' + departmentId;
        check(!hours.has(key + hour), 'Повтор часа прогноза');
        hours.add(key + hour);
        const end = clock(time(hour) + 2);
        const group = groups.get(key) || { date, departmentId, start: hour, end };
        if (hour < group.start) group.start = hour;
        if (end > group.end) group.end = end;
        groups.set(key, group);
        x.forecast.push({ date, departmentId, hour, calls });
      });
      x.horizons = [...groups.values()];
      if (x.forecast.length) {
        x.rules.ahtSeconds = 300;
        x.rules.occupancy = 0.85;
        x.source = 'Прогноз из Excel';
      }
    }
  }
  validate(x);
  return {
    data: x,
    ignoredSheets,
    warnings,
    counts: {
      employees: x.employees.length,
      scheduleRows: x.availability.length,
      dailyNeeds: x.dailyNeeds.length,
    },
  };
}
export function example(d) {
  const x = empty(),
    date = d.date,
    departmentId = 'A';
  x.source = 'Синтетический прогноз';
  x.departments.push({ id: departmentId, name: d.department });
  x.rules.ahtSeconds = d.ahtSeconds;
  x.rules.occupancy = d.occupancy;
  for (const [i, s] of d.baseline.entries()) {
    const id = s.start;
    if (!x.rules.templates.some((t) => t.id === id))
      x.rules.templates.push({
        id,
        start: s.start,
        end: s.end,
        breakMinutes: d.rules.breakDurationMinutes,
        breakStarts: d.rules.allowedBreakStartsByShiftStart[id],
      });
    x.employees.push({
      id: s.employeeId,
      name: 'Оператор ' + String(i + 1).padStart(2, '0'),
      active: true,
      departmentId,
      rate: null,
    });
    x.availability.push({
      date,
      employeeId: s.employeeId,
      status: 'available',
      windows: [[s.start, s.end]],
      templateIds: [id],
    });
    x.baseline.push({ ...s, date, departmentId });
  }
  if (d.roster) {
    for (const status of d.roster) {
      const id = 'op' + (x.employees.length + 1);
      x.employees.push({
        id,
        name: 'Оператор ' + (x.employees.length + 1),
        departmentId,
        rate: null,
        active: true,
      });
      if (status !== 'unknown')
        x.availability.push({ date, employeeId: id, status, windows: [], templateIds: [] });
    }
    x.dailyNeeds.push({ date, departmentId, required: d.dailyNeed });
  }
  x.forecast = d.forecast.map((v) => ({ ...v, date, departmentId }));
  x.horizons = [
    { date, departmentId, start: x.forecast[0].hour, end: clock(time(x.forecast.at(-1).hour) + 2) },
  ];
  return x;
}

export function withWeek(x, week) {
  for (const [departmentId, d] of Object.entries(week)) {
    if (!x.departments.some((dep) => dep.id === departmentId))
      x.departments.push({ id: departmentId, name: d.name });
    for (const id of d.ids)
      if (!x.employees.some((e) => e.id === id))
        x.employees.push({ id, name: 'Оператор ' + id, departmentId, rate: null, active: true });
    for (const { date, statuses, required } of d.table) {
      if (x.horizons.some((h) => h.date === date && h.departmentId === departmentId)) continue;
      if (required != null) x.dailyNeeds.push({ date, departmentId, required });
      statuses.forEach((value, i) => {
        if (value === '?') return;
        const employeeId = d.ids[i];
        const v = { date, employeeId, status: value, windows: [], templateIds: [] };
        if (value.includes('/')) {
          const [start, end, breakStart, breakEnd] = value.split('/');
          const id = value;
          if (!x.rules.templates.some((t) => t.id === id))
            x.rules.templates.push({
              id,
              start,
              end,
              breakMinutes: (time(breakEnd) - time(breakStart)) * 30,
              breakStarts: [breakStart],
            });
          Object.assign(v, { status: 'available', windows: [[start, end]], templateIds: [id] });
          x.baseline.push({ date, departmentId, employeeId, start, end, breakStart, breakEnd });
        }
        x.availability.push(v);
      });
    }
  }
  return x;
}

// For the built-in example only. Real XLSX imports have no hourly forecast.
export function demoMonth(x, week) {
  const profile = [28, 44, 65, 75, 60, 55, 72, 80, 82, 60, 40, 16];
  const weight = { A: 1, B: 0.6, C: 0.45 };
  for (const [departmentId, d] of Object.entries(week)) {
    for (const { date } of d.table) {
      if (x.horizons.some((h) => h.date === date && h.departmentId === departmentId)) continue;
      const weekday = new Date(date).getUTCDay();
      const scale = weight[departmentId] * [0.55, 1.05, 1, 1.1, 1, 0.95, 0.65][weekday];
      x.horizons.push({ date, departmentId, start: '08:00', end: '20:00' });
      profile.forEach((value, i) =>
        x.forecast.push({ date, departmentId, hour: clock(16 + i * 2), calls: Math.round(value * scale) }),
      );
    }
  }
  // Each added template is anchored to the imported break. Preserve control-day rules.
  for (const t of x.rules.templates) {
    if (!t.id.includes('/')) continue;
    const center = time(t.breakStarts[0]);
    t.breakStarts = [-2, -1, 0, 1, 2].map((n) => clock(center + n));
  }
  x.employees.forEach((e, i) => {
    e.rate = 350 + (i % 5) * 25;
  });
  x.source = 'Синтетический прогноз · 35 дней · перенос перерывов до 60 мин';
  return x;
}
