import { readFile } from 'node:fs/promises';
import { readExcel } from './import.mjs';
import { validate, time, clock } from './engine.mjs';
import { forecastInput } from './web/model.js';

const docs = new URL('../docs/', import.meta.url);

// Only the forecast and planning assumptions are additional to the workbook.
export async function workbookDemo() {
  const { data, warnings } = readExcel(await readFile(new URL('wfm-practice-data.xlsx', docs)));
  const csv = await readFile(new URL('Ritm-Forecast-35d.csv', docs), 'utf8');
  const x = forecastInput(data, csv, 'Синтетический прогноз · 35 дней · Ritm-Forecast-35d.csv');
  x.rules.ahtSeconds = 288;
  x.rules.occupancy = 0.8;
  // Expand allowed breaks only. The first calculation uses the exact Excel plan.
  for (const t of x.rules.templates) {
    const center = time(t.breakStarts[0]);
    t.breakStarts = [-2, -1, 0, 1, 2]
      .map((offset) => center + offset)
      .filter((s) => s > time(t.start) && s + t.breakMinutes / 30 < time(t.end))
      .map(clock);
  }
  x.importWarnings = warnings;
  validate(x);
  return x;
}
