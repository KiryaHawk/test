import React from 'react';
import { Undo2 } from 'lucide-react';

export function Quick({ brush, select, templates, undo, onUndo, busy }) {
  const options = templates.map((t) => ({ status: 'available', times: t, label: t.start + '–' + t.end }));
  const key = (o) => o.label + (o.times?.breakStart ?? '') + (o.times?.breakEnd ?? '');
  if (!brush && !undo) return null;
  return (
    <div className={'quick ' + (brush ? 'editing' : '')}>
      {brush && (
        <>
          {options.slice(0, 3).map((o) => (
            <button
              key={key(o)}
              title={'Перерыв ' + o.times.breakStart + '–' + o.times.breakEnd}
              className="choiceTime"
              onClick={() => select(o)}
              aria-pressed={key(brush) === key(o)}
            >
              {o.label}
              <small>
                Пауза {o.times.breakStart}–{o.times.breakEnd}
              </small>
            </button>
          ))}
          {options.length > 3 && (
            <select
              aria-label="Другие смены"
              value={options.findIndex((o) => key(o) === key(brush)) < 3 ? '' : key(brush)}
              onChange={(e) => select(options.find((o) => key(o) === e.target.value) || { status: 'pick' })}
            >
              <option value="">Ещё смены</option>
              {options.slice(3).map((o) => (
                <option key={key(o)} value={key(o)}>
                  {o.label} · пауза {o.times.breakStart}–{o.times.breakEnd}
                </option>
              ))}
            </select>
          )}
          {Object.entries({ off: 'Выходной', vacation: 'Отпуск', sick: 'Больничный' }).map(
            ([status, label]) => (
              <button
                key={status}
                aria-pressed={brush.status === status}
                onClick={() => select({ status, label })}
              >
                {label}
              </button>
            ),
          )}
        </>
      )}
      {(undo || brush) && (
        <button disabled={busy || !undo} onClick={onUndo}>
          <Undo2 />
          Отменить правку
        </button>
      )}
      {brush && (
        <small className="tip">
          {brush.status === 'pick'
            ? 'Выберите смену или статус, затем нажмите на ячейку сотрудника.'
            : brush.label + ' · Нажмите на ячейку, чтобы заменить статус и окно на эту дату. Esc — выход.'}
        </small>
      )}
    </div>
  );
}
export function shiftChoices(x, dep) {
  const unique = new Map();
  for (const s of [
    ...x.baseline.filter((v) => v.departmentId === dep),
    ...x.employees.filter((e) => e.departmentId === dep && e.defaultShift).map((e) => e.defaultShift),
  ]) {
    const { start, end, breakStart, breakEnd } = s;
    unique.set([start, end, breakStart, breakEnd].join('/'), { start, end, breakStart, breakEnd });
  }
  return [...unique.values()].sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end));
}
export function manualPlan(y, current, day, ids) {
  const changed = new Set(ids);
  const outside = y.baseline.filter(
    (s) => !y.horizons.some((h) => s.date === h.date && s.departmentId === h.departmentId),
  );
  const keep = current.shifts.filter((s) => s.date !== day || !changed.has(s.employeeId));
  const added = y.locks.filter(
    (s) =>
      s.date === day &&
      changed.has(s.employeeId) &&
      y.horizons.some((h) => s.date === h.date && s.departmentId === h.departmentId),
  );
  const pinned = [...keep, ...added];
  return { ...y, mode: 'fixed', method: 'manual', baseline: [...outside, ...pinned], locks: pinned };
}
