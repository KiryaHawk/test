// Demo model for inbound Excel data. Each hourly value is frozen after import.
const factors = [40, 70, 100, 115, 90, 80, 110, 100, 90, 70, 45, 20];
export const generatedLabel = 'Демопрогноз по дневным нормам';
const hour = (h) => String(h).padStart(2, '0') + ':00';
const key = (r) => JSON.stringify([r.date, r.departmentId, r.hour]);

export function generateForecast(input, today = new Date().toLocaleDateString('sv-SE')) {
  if (input.forecast.length || input.horizons.length) return null;
  const needs = input.dailyNeeds.filter((row) => Number.isSafeInteger(row.required) && row.required >= 0);
  if (!needs.length) return null;
  // A common window enables re-import of the same CSV. Never estimate from staffing levels.
  let start = 8,
    end = 20;
  for (const s of input.baseline) {
    start = Math.min(start, Number(s.start.slice(0, 2)));
    end = Math.max(end, Number(s.end.slice(0, 2)) + Number(s.end.endsWith(':30')));
  }
  const horizons = [],
    forecast = [];
  const first =
    needs.find((n) => n.date === today && n.required > 0) || needs.find((n) => n.required > 0) || needs[0];
  for (const n of [first, ...needs.filter((n) => n !== first)]) {
    const { date, departmentId, required } = n;
    horizons.push({ date, departmentId, start: hour(start), end: hour(end) });
    for (let i = start; i < end; i++) {
      const weight = factors[i - 8] ?? (i < 8 ? factors[0] : factors.at(-1));
      // 60 minutes * 85% occupancy / 5 minutes = 10.2 attempts per hour.
      const calls = Math.round((required * 102 * weight) / 1000);
      forecast.push({ date, departmentId, hour: hour(i), calls });
    }
  }
  const data = {
    ...input,
    forecast,
    horizons,
    source: generatedLabel,
    rules: { ...input.rules, ahtSeconds: 300, occupancy: 0.85, loadMultiplier: 1 },
  };
  const days = new Set([...input.dailyNeeds, ...input.availability].map((r) => r.date));
  return { data, missing: days.size * input.departments.length - needs.length };
}

export function updateHours(current, incoming) {
  const index = new Map(current.forecast.map((row) => [key(row), row.calls]));
  if (!incoming.forecast.every((row) => index.has(key(row)))) return null;
  const changes = new Map(
    incoming.forecast.filter((row) => index.get(key(row)) !== row.calls).map((row) => [key(row), row.calls]),
  );
  if (!changes.size) return null;
  const next = {
    ...current,
    inputRevision: current.inputRevision + 1,
    source:
      'Правка из файла · ' +
      incoming.source +
      (current.source?.includes(generatedLabel) ? ' · ' + generatedLabel : ''),
    forecast: current.forecast.map((row) =>
      changes.has(key(row)) ? { ...row, calls: changes.get(key(row)) } : row,
    ),
  };
  return { data: next, count: changes.size };
}

export function forecastCSV(x) {
  const names = new Map(x.departments.map((d) => [d.id, d.name]));
  const rows = x.forecast.map((row) => {
    const name = names.get(row.departmentId);
    if (/^[=+\-@\t\r\n]/.test(name.trimStart()) || /[\r\n]/.test(name))
      throw Error('Для экспорта CSV измените название отдела или сохраните входной JSON.');
    return [row.date, '"' + name.replaceAll('"', '""') + '"', row.hour, row.calls].join(',');
  });
  return '\uFEFFdate,department,hour,calls\r\n' + rows.join('\r\n') + '\r\n';
}

export function parseCSV(raw) {
  const [head, ...rows] = raw
    .replace(/^\uFEFF/, '')
    .trim()
    .split(/\r?\n/);
  const sep = head.includes(';') ? ';' : ',';
  if (head.trim().replaceAll('"', '') !== ['date', 'department', 'hour', 'calls'].join(sep))
    throw Error('Нужны колонки date,department,hour,calls');
  return rows.map((line, i) => {
    const fields = [];
    let value = '',
      quoted = false;
    for (let j = 0; j < line.length; j++) {
      const c = line[j];
      if (c === '"') {
        if (quoted && line[j + 1] === '"') {
          value += '"';
          j++;
        } else quoted = !quoted;
      } else if (c === sep && !quoted) {
        fields.push(value.trim());
        value = '';
      } else value += c;
    }
    fields.push(value.trim());
    if (quoted || fields.length !== 4 || !/^\d+$/.test(fields[3]))
      throw Error('Проверьте CSV, строка ' + (i + 2));
    return {
      date: fields[0].replace(/^(\d\d)\.(\d\d)\.(\d{4})$/, '$3-$2-$1'),
      department: fields[1],
      hour: fields[2].replace(/^(\d):/, '0$1:').replace(/^(\d\d:00):00$/, '$1'),
      calls: Number(fields[3]),
    };
  });
}
