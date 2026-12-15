import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Sun,
  Moon,
  CalendarDays,
  Users,
  ChartNoAxesCombined,
  Activity,
  PencilLine,
  Maximize2,
  Minimize2,
  Headset,
  ChevronLeft,
  ChevronRight,
  Download,
  Upload,
  ChevronDown,
  RefreshCw,
  Check,
  Plus,
  X,
  AlertTriangle,
  Clock3,
  Layers3,
  Info,
  ArrowRight,
  LockKeyhole,
  SlidersHorizontal,
  FileSpreadsheet,
  UserRound,
  History,
  PanelTop,
  Target,
  ArrowUpRight,
  CalendarRange,
  Search,
  Undo2,
} from 'lucide-react';
import { Quick, shiftChoices, manualPlan } from './quick.jsx';
import { Calendar, Analytics, Compare, ViewOptions } from './panels.jsx';
import {
  allowMotion,
  forecastInput,
  scope,
  pct,
  fmt,
  clock,
  slot,
  slots,
  dateStr,
  plus,
  daysFor,
  match,
  who,
  rest,
  statuses,
  api,
  saveJson,
  dates,
  makeId,
  mergeStaff,
  applyShift,
  dayView,
  selectionSummary,
} from './model.js';

const clone = structuredClone;
const signed = (v) => (v == null ? '—' : (v > 0 ? '+' : '') + fmt(v));
const tabs = [
  ['Календарь', CalendarDays],
  ['Сотрудники', Users],
  ['Планирование', SlidersHorizontal],
  ['Аналитика', ChartNoAxesCombined],
];
const fullName = (x, id) => x.employees.find((e) => e.id === id)?.name;
function Dialog({ title, close, children, error, side }) {
  const ref = useRef();
  useEffect(() => {
    const d = ref.current;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      className={side ? 'drawer' : ''}
      aria-label={title}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <article>
        <header>
          <h2>{title}</h2>
          <button className="icon" aria-label="Закрыть" onClick={close}>
            <X />
          </button>
        </header>
        {children}
        {error && (
          <div role="alert" className="error">
            {error}
          </div>
        )}
      </article>
    </dialog>
  );
}
function Metric({ icon: Icon, label, value, hint, tone = '' }) {
  return (
    <div className={'metric ' + tone}>
      <div className="flex">
        <span className="badge">
          <Icon />
        </span>
        {label}
      </div>
      <b>{value}</b>
      <small>{hint}</small>
    </div>
  );
}
function Day({ view: v, date, x, open, dep, base, query, search, editCell }) {
  const [working, toggleWorking] = useState(false);
  const visible = v.people.filter(
    (e) =>
      e.name.toLowerCase().includes(query.toLowerCase().trim()) &&
      (!working || v.shifts.some((s) => s.employeeId === e.id)),
  );
  const [chart, toggleChart] = useState(true);
  const total = v.list.length,
    style = { '--tick': 200 / total + '%', gridTemplateColumns: 'repeat(' + total + ',minmax(24px, 1fr))' };
  const max = Math.max(1, ...v.list.flatMap((t) => [t.required || 0, t.onLine]));
  const headers = v.list.filter((t) => t.start.endsWith(':00') || t === v.list[0]);
  return (
    <section className="board">
      <div className="toolbar">
        <h2>
          График отдела <small>{v.people.length}</small>
        </h2>
        <div className="flex wrap">
          <div className="search">
            <Search />
            <input placeholder="Найти сотрудника" value={query} onChange={(e) => search(e.target.value)} />
          </div>
          <ViewOptions count={Number(working) + Number(!chart)}>
            <label className="check">
              <input type="checkbox" checked={working} onChange={() => toggleWorking(!working)} /> Со сменой
            </label>
            <label className="check">
              <input type="checkbox" checked={chart} onChange={() => toggleChart(!chart)} />
              Диаграмма
            </label>
          </ViewOptions>
          <button onClick={() => open('group')}>
            <SlidersHorizontal />
            Правка отдела
          </button>
        </div>
      </div>
      <div className="legend">
        <span>Работа</span>
        <span>Перерыв</span>
        <span>Дефицит</span>
        <span>Выходной</span>
        <span>Отпуск</span>
        <span>Больничный</span>
      </div>
      <div className="scroller dayScroll">
        <div className="timeline" style={{ minWidth: 213 + total * 29 }}>
          <div className="line axis">
            <div>Время · 30 мин</div>
            <div style={style}>
              {headers.map((h) => (
                <span
                  key={h.start}
                  style={{ gridColumn: 'span ' + (h.start.endsWith(':00') && h !== v.list.at(-1) ? 2 : 1) }}
                >
                  {h.start}
                </span>
              ))}
            </div>
          </div>
          {chart && (
            <div className="line bars">
              <div>
                Покрытие<small>На линии / нужно</small>
              </div>
              <div style={style}>
                {v.list.map((c) => (
                  <button
                    key={c.start}
                    className={c.deficit ? 'red' : ''}
                    title={c.start + ' · ' + c.onLine + ' из ' + fmt(c.required)}
                    onClick={() => open('slot', c)}
                  >
                    <i style={{ height: (c.onLine * 55) / max + 'px' }} />
                    {c.required != null && <em style={{ bottom: 7 + (c.required * 55) / max }} />}
                  </button>
                ))}
              </div>
            </div>
          )}
          {['required', 'onLine', 'deficit', 'surplus'].map((k, i) => (
            <div className={'line counts k' + i} key={k}>
              <div>{['Потребность', 'На линии', 'Дефицит', 'Избыток'][i]}</div>
              <div style={style}>
                {v.list.map((c) => (
                  <button
                    key={c.start}
                    className={
                      k === 'deficit' && c.deficit ? 'warn' : k === 'surplus' && c.surplus ? 'more' : ''
                    }
                    onClick={() => open('slot', c)}
                  >
                    {fmt(c[k])}
                  </button>
                ))}
              </div>
            </div>
          ))}
          {base && (
            <div className="line counts">
              <div>Дефицит к базе</div>
              <div style={style}>
                {v.list.map((c) => {
                  const before = base.coverage.find((b) => match(b, date, dep) && b.start === c.start);
                  return (
                    <button key={c.start} onClick={() => open('slot', c)}>
                      {before && c.deficit != null ? signed(c.deficit - before.deficit) : '—'}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {!visible.length && <p className="pad">По фильтру никого нет</p>}
          {visible.map((e, i) => {
            const s = v.shifts.find((s) => s.employeeId === e.id),
              a = v.avail.get(e.id),
              pin = x.locks.some((l) => who(l, date, e.id));
            const status = a?.status || 'unknown';
            return (
              <div className="line person" key={e.id}>
                <button onClick={() => editCell(date, dep, e)} title={e.name}>
                  <span className={'avatar a' + (i % 4)}>
                    {e.name
                      .split(' ')
                      .map((n) => n[0])
                      .slice(0, 2)
                      .join('')}
                  </span>
                  <span className="personname">
                    {e.name}
                    <small>
                      {s
                        ? 'Перерыв ' + s.breakStart + ' – ' + s.breakEnd
                        : status === 'available'
                          ? 'Без назначения'
                          : statuses[status]}
                    </small>
                  </span>
                  {pin && <LockKeyhole />}
                </button>
                <div style={style} className="tracks">
                  {v.list.map((t, i) =>
                    t.deficit > 0 ? (
                      <i className="riskBand" key={t.start} style={{ gridColumn: i + 1, gridRow: 1 }} />
                    ) : null,
                  )}
                  {s ? (
                    <button
                      className="work"
                      style={{
                        gridRow: 1,
                        gridColumn:
                          slot(s.start) -
                          slot(v.list[0].start) +
                          1 +
                          ' / span ' +
                          (slot(s.end) - slot(s.start)),
                      }}
                      onClick={() => editCell(date, dep, e)}
                      title={'Перерыв ' + s.breakStart + '–' + s.breakEnd}
                    >
                      <span
                        style={{
                          left:
                            ((slot(s.breakStart) - slot(s.start)) * 100) / (slot(s.end) - slot(s.start)) +
                            '%',
                          width:
                            ((slot(s.breakEnd) - slot(s.breakStart)) * 100) / (slot(s.end) - slot(s.start)) +
                            '%',
                        }}
                      >
                        {slot(s.breakEnd) - slot(s.breakStart) >= 2 ? s.breakStart : ''}
                      </span>
                      <b>{slot(s.breakStart) - slot(s.start) > 2 ? s.start + ' – ' + s.end : ''}</b>
                    </button>
                  ) : (
                    <button className={'absent ' + status} onClick={() => editCell(date, dep, e)}>
                      {status === 'available' ? 'Без назначения' : statuses[status]}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
function Load({ x, date, dep, apply, forecastFile, setDraft }) {
  const is = (s) => match(s, date, dep),
    h = x.horizons.find(is),
    r = x.rules;
  const [start, S] = useState(h?.start || '08:00'),
    [end, E] = useState(h?.end || '20:00');
  const [calls, C] = useState(Object.fromEntries(x.forecast.filter(is).map((f) => [f.hour, f.calls])));
  const [motion, toggle] = useState(false);
  const [factor, setFactor] = useState(r.loadMultiplier ?? 1);
  const hh = slots(slot(start), slot(end)).filter((h) => h.endsWith(':00'));
  const all = slots(0, 49).filter((t) => t.endsWith(':00'));
  function submit(e) {
    e.preventDefault();
    if (!hh.length) return;
    const f = new FormData(e.target),
      y = motion ? allowMotion(x, +f.get('shiftOffset'), +f.get('breakOffset')) : clone(x);
    y.rules.ahtSeconds = Number(f.get('aht')) * 60;
    y.rules.loadMultiplier = Number(f.get('mult'));
    y.rules.occupancy = Number(f.get('occ')) / 100;
    y.horizons = y.horizons.filter((s) => !is(s));
    y.forecast = y.forecast.filter((s) => !is(s));
    y.horizons.push({ date, departmentId: dep, start, end });
    y.forecast.push(...hh.map((hour) => ({ date, departmentId: dep, hour, calls: Number(calls[hour]) })));
    y.dailyNeeds = y.dailyNeeds.filter((s) => !is(s));
    if (f.get('norm') !== '') y.dailyNeeds.push({ date, departmentId: dep, required: Number(f.get('norm')) });
    y.source = 'Ручная настройка · ' + (x.source || 'ввод прогноза').replace(/^Ручная настройка · /, '');
    apply(y, null, null, e.nativeEvent.submitter?.name !== 'saveOnly');
  }
  return (
    <form
      id="loadForm"
      onChange={(e) => {
        if (e.target.type !== 'file') setDraft(true);
      }}
      className="board pad"
      onSubmit={submit}
    >
      <div className="toolbar">
        <h2>Прогноз исходящих звонков</h2>

        <div className="flex wrap">
          <label className="upload compact">
            <Upload />
            Прогноз CSV / JSON
            <input
              type="file"
              accept=".csv,.json"
              aria-label="Прогноз CSV"
              onChange={(e) => {
                forecastFile(e.target.files[0]);
                e.target.value = '';
              }}
            />
          </label>
          {x.departments.some((d) => d.id === 'd1') && (
            <button type="button" onClick={() => forecastFile('demo')}>
              Демо-прогноз · 30.11 и 01.12
            </button>
          )}
        </div>
      </div>
      <p>{h ? x.source : 'Введите число попыток для каждого часа или загрузите прогноз.'}</p>
      <div className="forecastPlot scroller">
        {hh.map((hour) => (
          <label key={hour}>
            <span
              className="previewBar"
              title={hour + ' · попыток с множителем ' + fmt(Number(calls[hour] || 0) * factor)}
            >
              <i
                style={{
                  height:
                    (90 * Number(calls[hour] || 0)) / Math.max(1, ...hh.map((h) => Number(calls[h] || 0))) +
                    '%',
                }}
              />
            </span>
            {hour}
            <input
              aria-label={'Попыток в ' + hour}
              required
              type="number"
              min="0"
              value={calls[hour] ?? ''}
              onChange={(e) => C({ ...calls, [hour]: e.target.value })}
            />
          </label>
        ))}
        {!hh.length && <p role="alert">Окончание должно быть позже начала.</p>}
      </div>
      <div className="toolbar">
        <strong>
          Попыток за день · {fmt(hh.reduce((n, h) => n + Number(calls[h] || 0), 0) * Number(factor))}
        </strong>
        <button
          type="button"
          onClick={() => {
            setDraft(true);
            C(Object.fromEntries(hh.map((t) => [t, 80])));
          }}
        >
          Заполнить по 80
        </button>
      </div>
      <hr />
      <p>
        Часы и норма относятся к выбранному дню и отделу. Длительность, занятость и множитель действуют на
        весь расчёт.
      </p>
      <div className="fields">
        <label>
          Начало
          <select value={start} onChange={(e) => S(e.target.value)}>
            {all.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <label>
          Окончание
          <select value={end} onChange={(e) => E(e.target.value)}>
            {all.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <label>
          Минут на попытку
          <input
            required
            type="number"
            step="any"
            min="0.01"
            name="aht"
            defaultValue={r.ahtSeconds != null ? r.ahtSeconds / 60 : 5}
          />
        </label>
        <label>
          Занятость, %
          <input
            required
            type="number"
            step="any"
            min="0.01"
            max="100"
            name="occ"
            defaultValue={r.occupancy ? Number((r.occupancy * 100).toFixed(6)) : 85}
          />
        </label>
        <label>
          Множитель
          <input
            required
            type="number"
            step="any"
            min="0"
            name="mult"
            value={factor}
            onChange={(e) => setFactor(e.target.value)}
          />
        </label>
        <label>
          Норма за день, чел.
          <input
            type="number"
            min="0"
            name="norm"
            defaultValue={x.dailyNeeds.find(is)?.required ?? ''}
            placeholder="Не задана"
          />
        </label>
      </div>
      <label className="check">
        <input type="checkbox" checked={motion} onChange={() => toggle(!motion)} />
        Задать допустимые смещения для всех исходных смен в рабочей копии
      </label>
      {motion && (
        <div className="fields">
          {['shiftOffset', 'breakOffset'].map((k, i) => (
            <label key={k}>
              {i ? 'Перерыв' : 'Смена'} относительно шаблона
              <select name={k} defaultValue="60">
                {[0, 30, 60, 90, 120].map((v) => (
                  <option key={v} value={v}>
                    ± {v} мин
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      )}
      <details>
        <summary>Как рассчитывается потребность</summary>
        <p>
          Без разрешения действуют варианты из входа. Границы доступности обязательны. Потребность = звонки за
          час × множитель × секунды на попытку / (3 600 × доля занятости), округление вверх. Половины часа
          равномерны.
        </p>
      </details>
      <button type="submit" name="saveOnly" disabled={!hh.length}>
        <Check />
        Сохранить условия
      </button>
    </form>
  );
}
function ShiftEditor({ x, date, dep, v, employee, apply }) {
  const ids = v.people.map((e) => e.id),
    initial = employee ? [employee.id] : ids.filter((id) => v.avail.get(id)?.status === 'available');
  const [selected, set] = useState(initial);
  const origin = employee && v.avail.get(employee.id);
  const [status, setStatus] = useState(origin?.status || 'available');
  const s = v.shifts.find((s) => s.employeeId === employee?.id) ||
    x.baseline.find((s) => s.employeeId === employee?.id && s.date === date) ||
    employee?.defaultShift || { start: '09:00', end: '18:00', breakStart: '13:00', breakEnd: '14:00' };
  const original = x.baseline.find((b) => who(b, date, employee?.id));
  const [pin, setPin] = useState(true);
  const [warning, warn] = useState('');
  const allowed = x.rules.templates.filter((t) => origin?.templateIds.includes(t.id));
  function submit(e) {
    e.preventDefault();
    const f = new FormData(e.target),
      y = clone(x);
    const times = Object.fromEntries(['start', 'end', 'breakStart', 'breakEnd'].map((k) => [k, f.get(k)]));
    const other = (f.get('other') || '').trim().split(/[ ,]+/).filter(Boolean);
    if (status === 'available' && origin?.status === 'available' && !f.has('replace')) {
      const valid = allowed.some(
        (t) =>
          t.start === times.start &&
          t.end === times.end &&
          t.breakStarts.includes(times.breakStart) &&
          t.breakMinutes === (slot(times.breakEnd) - slot(times.breakStart)) * 30,
      );
      if (!valid || other.length)
        return warn(
          'Время не соответствует разрешённому шаблону. Для замены правил подтвердите изменение шаблона.',
        );
      const edit = { ...times, employeeId: employee.id, departmentId: dep, date };
      y.baseline = y.baseline.filter((b) => !who(b, date, employee.id)).concat(edit);
      y.locks = y.locks.filter((b) => !who(b, date, employee.id));
      if (pin) y.locks.push(edit);
    } else applyShift(y, selected, date, dep, status, times, pin, other);
    warn('');
    if (status === 'available' && employee) {
      const window = [f.get('windowStart'), f.get('windowEnd')];
      y.availability.find((a) => who(a, date, employee.id)).windows = [window];
    }
    apply(
      y,
      undefined,
      status === 'available' &&
        pin &&
        original &&
        s.start === times.start &&
        s.end === times.end &&
        f.get('windowStart') === origin?.windows[0]?.[0] &&
        f.get('windowEnd') === origin?.windows[0]?.[1]
        ? employee
        : null,
    );
  }
  return (
    <form onSubmit={submit}>
      <p>
        {dateStr(date)} · {employee?.name || 'Групповая правка на выбранную дату'}
      </p>
      {!employee && (
        <details open>
          <summary>
            Выбрано {selected.length} из {ids.length}
          </summary>
          <div className="checks">
            {v.people.map((e) => (
              <label className="check" key={e.id}>
                <input
                  type="checkbox"
                  checked={selected.includes(e.id)}
                  onChange={() =>
                    set(selected.includes(e.id) ? selected.filter((id) => id !== e.id) : [...selected, e.id])
                  }
                />
                {e.name} · {statuses[v.avail.get(e.id)?.status || 'unknown']}
              </label>
            ))}
          </div>
        </details>
      )}
      {original?.actualHours != null && (
        <p className="note">
          Исходная смена · факт {fmt(original.actualHours)} ч, план без перерыва{' '}
          {fmt(
            (slot(original.end) -
              slot(original.start) -
              slot(original.breakEnd) +
              slot(original.breakStart)) /
              2,
          )}{' '}
          ч. Факт остаётся в исходном снимке.
        </p>
      )}
      <label>
        Статус
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          {Object.entries(statuses).map(([k, n]) => (
            <option key={k} value={k}>
              {n}
            </option>
          ))}
        </select>
      </label>
      {status === 'available' && (
        <>
          <div className="fields">
            {['start', 'end', 'breakStart', 'breakEnd'].map((k, i) => (
              <label key={k}>
                {['Начало смены', 'Конец смены', 'Перерыв с', 'Перерыв до'][i]}
                <input required type="time" step="1800" name={k} defaultValue={s[k]} />
              </label>
            ))}
          </div>
          {employee && (
            <div className="fields">
              <label>
                Доступен с
                <input
                  name="windowStart"
                  required
                  type="time"
                  step="1800"
                  defaultValue={origin?.windows[0]?.[0] || s.start}
                />
              </label>
              <label>
                Доступен до
                <input
                  name="windowEnd"
                  required
                  type="time"
                  step="1800"
                  defaultValue={origin?.windows[0]?.[1] || s.end}
                />
              </label>
            </div>
          )}
          {allowed.length > 0 && (
            <>
              <small>Допустимые перерывы</small>
              <div className="flex wrap breakChoices">
                {allowed
                  .filter((t) => t.start === s.start && t.end === s.end)
                  .flatMap((t) =>
                    t.breakStarts.map((start) => {
                      const end = clock(slot(start) + t.breakMinutes / 30);
                      return (
                        <button
                          type="button"
                          key={t.id + start}
                          onClick={(e) => {
                            const fields = e.currentTarget.form.elements;
                            fields.breakStart.value = start;
                            fields.breakEnd.value = end;
                            warn('');
                          }}
                        >
                          {start}–{end}
                        </button>
                      );
                    }),
                  )}
              </div>
              <label className="check">
                <input type="checkbox" name="replace" />
                Заменить шаблон и правила на выбранную дату
              </label>
            </>
          )}
          <label className="check">
            <input type="checkbox" checked={pin} onChange={() => setPin(!pin)} />
            Закрепить смену и перерыв
          </label>
          {!pin && (
            <label>
              Другие разрешённые начала перерыва
              <input name="other" placeholder="Например, 13:00, 15:00" />
            </label>
          )}
        </>
      )}
      <p>
        Правка заменяет статус, доступность и назначение у выбранных сотрудников на эту дату. Вся группа
        проверяется до применения.
      </p>
      {warning && <div className="error">{warning}</div>}
      <button className="primary" disabled={!selected.length}>
        Применить · {selected.length}
      </button>
    </form>
  );
}
function PersonEditor({ x, dep, employee, apply }) {
  function submit(e) {
    e.preventDefault();
    const f = new FormData(e.target),
      y = clone(x);
    const d = f.get('new').trim(),
      departmentId = d ? makeId() : f.get('dep');
    if (d) y.departments.push({ id: departmentId, name: d });
    const item = {
      ...employee,
      id: employee?.id || makeId(),
      departmentId,
      name: f.get('name').trim(),
      active: f.has('active'),
      rate: f.get('rate') === '' ? null : Number(f.get('rate')),
    };
    if (f.has('template'))
      item.defaultShift = Object.fromEntries(
        ['start', 'end', 'breakStart', 'breakEnd'].map((k) => [k, f.get(k)]),
      );
    const conflict = employee && (!item.active || departmentId !== employee.departmentId);
    if (conflict && f.has('clear')) {
      for (const k of ['baseline', 'availability', 'locks'])
        y[k] = y[k].filter((v) => v.employeeId !== item.id);
    }
    if (employee) y.employees = y.employees.map((v) => (v.id === item.id ? item : v));
    else y.employees.push(item);
    apply(y, departmentId);
  }
  return (
    <form onSubmit={submit}>
      <label>
        ФИО
        <input name="name" required defaultValue={employee?.name} />
      </label>
      <div className="fields">
        <label>
          Отдел
          <select name="dep" defaultValue={employee?.departmentId || dep}>
            {x.departments.map((d) => (
              <option value={d.id} key={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Или новый отдел
          <input name="new" placeholder="Название" />
        </label>
        <label>
          Ставка, ₽/ч
          <input type="number" min="0" step="any" name="rate" defaultValue={employee?.rate ?? ''} />
        </label>
      </div>
      <label className="check">
        <input type="checkbox" defaultChecked={employee?.active ?? true} name="active" />
        Активен
      </label>
      <label className="check">
        <input type="checkbox" name="template" defaultChecked={!!employee?.defaultShift} />
        Сохранить шаблон на новые даты
      </label>
      <div className="fields">
        {['start', 'end', 'breakStart', 'breakEnd'].map((k, i) => (
          <label key={k}>
            {['Начало', 'Окончание', 'Перерыв с', 'Перерыв до'][i]}
            <input
              type="time"
              name={k}
              step="1800"
              defaultValue={employee?.defaultShift?.[k] || ['09:00', '18:00', '13:00', '14:00'][i]}
            />
          </label>
        ))}
      </div>
      {employee && (
        <label className="check">
          <input type="checkbox" name="clear" />
          При переводе или отключении снять все смены и окна в рабочей копии
        </label>
      )}
      <button className="primary">Сохранить</button>
    </form>
  );
}

function App() {
  const [dark, setDark] = useState(() => {
    try {
      return localStorage.getItem('ritm-theme') === 'dark';
    } catch {
      return false;
    }
  });
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    try {
      localStorage.setItem('ritm-theme', dark ? 'dark' : 'light');
    } catch {}
  }, [dark]);

  const [brush, select] = useState(null);
  const [undo, setUndo] = useState(null);
  const [focus, setFocus] = useState(false);
  const [query, search] = useState('');
  const [compact, collapse] = useState(false);
  useEffect(() => {
    document.body.classList.toggle('compact-nav', compact);
    return () => document.body.classList.remove('compact-nav');
  }, [compact]);
  const [x, setX] = useState(null),
    [source, setSource] = useState(''),
    [original, store] = useState(null);
  const [result, setResult] = useState(null),
    [base, setBase] = useState(null),
    [dirty, mark] = useState(false);
  const [date, D] = useState('2026-12-15'),
    [dep, P] = useState('A'),
    [tab, T] = useState('Календарь'),
    [mode, M] = useState('День');
  useEffect(() => {
    select(null);
  }, [tab, dep, mode]);
  useEffect(() => {
    const on = focus && tab === 'Календарь';
    document.body.classList.toggle('only-roster', on);
    function escape(e) {
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) {
        if (brush) select(null);
        else setFocus(false);
      }
    }
    window.addEventListener('keydown', escape);
    return () => {
      window.removeEventListener('keydown', escape);
      document.body.classList.remove('only-roster');
    };
  }, [focus, tab, brush]);
  const [dialog, show] = useState(null),
    [error, fail] = useState(''),
    [busy, wait] = useState(false),
    [warnings, W] = useState([]);
  const [draft, setDraft] = useState(false);
  const leave = () => {
    if (draft && !window.confirm('Сбросить несохранённые условия?')) return false;
    setDraft(false);
    return true;
  };
  const [message, tell] = useState('');
  const [filter, F] = useState(''),
    [staffDep, SD] = useState('');
  const open = (kind, payload) => {
      fail('');
      show({ kind, payload });
    },
    close = () => {
      show(null);
      fail('');
    };
  async function run(fn) {
    if (busy) return;
    fail('');
    tell('');
    wait(true);
    try {
      await fn();
    } catch (err) {
      fail(err.message);
    } finally {
      wait(false);
    }
  }
  async function install(data, name, issues = [], compare = false) {
    const validation = await api('validate', data);
    data = validation.data || data;
    let r = null;
    if (data.horizons.length) {
      // The fixed demo initially shows the supplied plan, before break optimisation.
      const supplied =
        data.mode === 'fixed'
          ? {
              ...data,
              locks: data.baseline.map((s) => data.locks.find((k) => who(s, k.date, k.employeeId)) || s),
            }
          : data;
      r = await api('calculate', supplied);
    }
    setDraft(false);
    setUndo(null);
    select(null);
    search('');
    setFocus(false);
    setX(data);
    store({ data, name, issues });
    setSource(name);
    W(issues);
    setResult(r);
    setBase(compare && base && scope(base) === scope(r) ? base : r);
    mark(false);
    const ds = dates(data);
    D(data.horizons[0]?.date || (ds.includes('2026-12-15') ? '2026-12-15' : ds[0] || date));
    P(data.horizons[0]?.departmentId || data.departments[0].id);
    M('Неделя');
    T('Календарь');
    SD('');
    F('');
    close();
  }
  async function demo(type) {
    const data = await api('example?case=' + type);
    await install(
      data,
      type === 'auto' ? 'Демо · с нуля' : type === 'month' ? 'Демо · 35 дней' : 'Демо · 15 декабря',
    );
  }
  useEffect(() => {
    run(() => demo('month'));
  }, []);
  function forecastFile(file) {
    if (!file) return;
    run(async () => {
      const demo = file === 'demo';
      const raw = demo ? await (await fetch('/demo.csv')).text() : await file.text();
      const y = forecastInput(
        x,
        !demo && file.name.endsWith('.json') ? JSON.parse(raw) : raw,
        demo ? 'Синтетический CSV · 30.11–01.12' : 'Импорт · ' + file.name,
      );
      await api('validate', y);
      open('forecast', { y });
    });
  }
  function apply(next, newDep, manual, recalc = false) {
    run(async () => {
      next.inputRevision = x.inputRevision + 1;
      await api('validate', next);
      setUndo(null);
      if (recalc) {
        const calc = await api('calculate', next);
        setResult(calc);
        if (!base) setBase(calc);
        setDraft(false);
        setX(next);
        mark(false);
        close();
        go(date, dep);
        tell('Расчёт обновлён · ' + calc.calculationId.slice(0, 8));
        return;
      }
      if (manual && result && !dirty && result.shifts.some((s) => who(s, date, manual.id))) {
        const subset = new Set(next.horizons.map((h) => JSON.stringify([h.date, h.departmentId])));
        const untouched = next.baseline.filter((s) => !subset.has(JSON.stringify([s.date, s.departmentId])));
        const pinned = result.shifts.map((s) =>
          who(s, date, manual.id) ? next.locks.find((l) => who(l, date, manual.id)) : s,
        );
        const calc = await api('calculate', {
          ...next,
          mode: 'fixed',
          method: 'manual',
          baseline: [...untouched, ...pinned],
          locks: pinned,
        });
        setResult(calc);
        setX(next);
        mark(false);
        close();
        tell('Перерыв сохранён. Покрытие пересчитано без перестановки других смен.');
        return;
      }
      setDraft(false);
      setX(next);
      if (newDep) P(newDep);
      mark(true);
      close();
      tell('Изменения сохранены в рабочей копии. Пересчитайте для обновления результата.');
      if (tab === 'Планирование') {
        T('Календарь');
        window.scrollTo(0, 0);
      }
    });
  }
  function calculate() {
    run(async () => {
      const r = await api('calculate', x);
      setUndo(null);
      select(null);
      setResult(r);
      if (!base) setBase(r);
      mark(false);
      window.scrollTo(0, 0);
      if (tab !== 'Аналитика') {
        T('Календарь');
        M('День');
      }
      tell('Расчёт обновлён · ' + r.calculationId.slice(0, 8));
    });
  }
  function upload(file, staff = false) {
    if (!file) return;
    run(async () => {
      if (file.size > 10 * 1024 * 1024) throw Error('Максимальный размер файла 10 МБ');
      if (file.name.toLowerCase().endsWith('.json') && !staff) {
        let y;
        try {
          y = JSON.parse(await file.text());
        } catch {
          throw Error('Не удалось прочитать JSON');
        }
        if (Array.isArray(y)) {
          const fresh = forecastInput(x, y, 'Импорт · ' + file.name);
          await api('validate', fresh);
          open('forecast', { y: fresh });
        } else {
          const check = await api('validate', y);
          y = check.data || y;
          open('json', { y, file: file.name });
        }
      } else {
        const u = await api('import?mode=' + (staff ? 'employees' : 'full'), file);
        const y = staff ? mergeStaff(clone(x), u.data) : u.data;
        if (staff) y.inputRevision = x.inputRevision + 1;
        await api('validate', y);
        open('confirm', { file: file.name, staff, y, counts: u.counts, issues: u.warnings });
      }
    });
  }
  if (!x)
    return (
      <main>
        <h1>Ритм</h1>
        {error ? (
          <div className="error">
            {error}
            <button onClick={() => run(() => demo('month'))}>Повторить</button>
          </div>
        ) : (
          'Подготовка расписания…'
        )}
      </main>
    );
  const r = dirty ? null : result,
    v = dayView(x, r, date, dep),
    is = (t) => match(t, date, dep),
    has = x.horizons.some(is);
  const aligned = r && base && scope(base) === scope(r);
  const before = aligned ? base.coverage.filter(is) : [],
    beforeLoss = before.length ? before.reduce((n, c) => n + c.deficit, 0) / 2 : null;
  const c = dialog?.payload;
  const a = dialog?.kind === 'slot' && before.find((t) => t.start === c.start);
  const problem =
    v.list.find((t) => t.deficit === v.peak && t.deficit > 0) ||
    v.list.find((t) => !t.onLine && t.inside.length);
  function editCell(day, departmentId, e) {
    if (!brush || brush.status === 'pick') {
      D(day);
      P(departmentId);
      open('shift', e);
      return;
    }
    if (departmentId !== dep && brush.times) {
      fail('Выберите отдел сотрудника для смены шаблона.');
      return;
    }
    const availability = x.availability.find((a) => who(a, day, e.id));
    if (
      brush.times &&
      availability &&
      availability.status !== 'available' &&
      !window.confirm(
        e.name +
          ' · ' +
          day +
          ' · ' +
          statuses[availability.status] +
          '. Заменить статус и назначить смену ' +
          brush.label +
          '?',
      )
    )
      return;
    if (
      brush.times &&
      availability?.status === 'available' &&
      !availability.windows.some(([start, end]) => start <= brush.times.start && end >= brush.times.end) &&
      !window.confirm(
        e.name +
          ' · ' +
          day +
          ' · текущая доступность не включает новую смену. Заменить окно на ' +
          brush.label +
          '?',
      )
    )
      return;
    run(async () => {
      const y = clone(x);
      applyShift(y, [e.id], day, departmentId, brush.status, brush.times, true);
      y.inputRevision++;
      await api('validate', y);
      const next = r ? await api('calculate', manualPlan(y, r, day, e.id)) : null;
      setUndo({ x, r: result, dirty, day: date, dep });
      setX(y);
      setResult(next);
      mark(dirty);
      D(day);
      P(departmentId);
      tell(
        e.name +
          ' · ' +
          day.slice(8) +
          '.' +
          day.slice(5, 7) +
          ' · ' +
          brush.label +
          (next ? ' · Покрытие обновлено' : ' · Сохранено'),
      );
    });
  }
  function revert() {
    if (!undo || busy) return;
    setX(undo.x);
    setResult(undo.r);
    mark(undo.dirty);
    D(undo.day);
    P(undo.dep);
    setUndo(null);
    fail('');
    tell('Последняя правка отменена.');
  }
  function go(d, k) {
    window.scrollTo(0, 0);
    if (k) P(k);
    D(d);
    M('День');
    T('Календарь');
  }
  function editLoad(c) {
    T('Планирование');
    close();
    window.scrollTo(0, 0);
    requestAnimationFrame(() =>
      document.querySelector('[aria-label="Попыток в ' + c.start.slice(0, 2) + ':00"]')?.select(),
    );
  }
  function nav(dir) {
    if (tab !== 'Календарь') return D(plus(date, dir));
    if (mode === 'Месяц') {
      const d = new Date(date.slice(0, 8) + '01T00:00:00Z');
      d.setUTCMonth(d.getUTCMonth() + dir);
      D(d.toISOString().slice(0, 10));
    } else D(plus(date, dir * (mode === 'Неделя' ? 7 : 1)));
  }
  const title = {
    forecast: 'Применить прогноз?',
    json: 'Заменить входные данные?',
    dept: 'Название отдела',
    data: 'Данные и примеры',
    confirm: 'Проверка загрузки',
    slot: 'Покрытие интервала',
    shift: 'График сотрудника',
    group: 'График отдела',
    person: 'Карточка сотрудника',
    details: 'Сведения о расчёте',
    restore: 'Восстановить исходные данные?',
    compare: 'Сравнение с базой',
  };
  const ds = dates(x);
  const need = v.coverage.reduce((n, c) => n + c.required, 0);
  const percent = need ? (100 * v.coverage.reduce((n, c) => n + c.covered, 0)) / need : null;
  const exports = (
    <button
      className="export"
      disabled={!r || busy || draft || !has}
      title={
        has ? 'Все рассчитанные отделы и даты + выбранный день' : 'Для выбранного дня и отдела нет расчёта'
      }
      onClick={() =>
        saveJson('wfm-' + r.calculationId, {
          ...r,
          selection: { date, departmentId: dep, summary: selectionSummary(r, date, dep) },
        })
      }
    >
      <Download />
      Экспорт JSON
    </button>
  );
  const demoLabel = source.startsWith('Демо');
  function staffLabel(e) {
    const fromResult = r?.daily.some((d) => match(d, date, e.departmentId));
    const s = (fromResult ? r.shifts : x.baseline).find((s) => who(s, date, e.id));
    if (s) return s.start + '–' + s.end;
    const a = x.availability.find((a) => who(a, date, e.id));
    return a?.status === 'available' ? 'Без назначения' : statuses[a?.status || 'unknown'];
  }
  const dailyLabel = v.scheduled + ' / ' + (v.norm == null ? 'нет нормы' : fmt(v.norm));
  return (
    <>
      <header className="top">
        <div className="shell">
          <div className="brand">
            <div className="pulse">
              <Activity />
            </div>
            <span>
              РИТМ<small>WFM</small>
            </span>
            <button
              type="button"
              className="collapse"
              aria-label={compact ? 'Развернуть меню' : 'Свернуть меню'}
              aria-expanded={!compact}
              onClick={() => collapse(!compact)}
            >
              {compact ? <ChevronRight /> : <ChevronLeft />}
            </button>
          </div>
          <div className="crumb">
            <span className={demoLabel ? 'demoLabel' : 'localLabel'}>{demoLabel ? 'Демо' : 'Локально'}</span>
            <span>Взыскание</span>
            <ChevronRight />
            {tab}
          </div>
          <nav aria-label="Основное меню">
            <small>Рабочее пространство</small>
            {tabs.map(([name, I]) => (
              <button
                key={name}
                title={name}
                aria-label={name}
                aria-current={tab === name ? 'page' : undefined}
                className={tab === name ? 'active' : ''}
                onClick={() => {
                  if (name !== tab && !leave()) return;
                  T(name);
                  window.scrollTo(0, 0);
                  fail('');
                  tell('');
                }}
              >
                <I />
                <span>{name}</span>
              </button>
            ))}
            {tab === 'Календарь' && v.loss > 0 && (
              <div className="hotspots">
                <small>Нехватка на линии</small>
                {v.list
                  .filter((t) => t.deficit > 0)
                  .slice(0, 4)
                  .map((t) => (
                    <button
                      key={t.start}
                      onClick={() => {
                        M('День');
                        open('slot', t);
                      }}
                    >
                      {t.start}–{t.end} <strong>−{t.deficit}</strong>
                    </button>
                  ))}
                {v.list.filter((t) => t.deficit > 0).length > 4 && (
                  <button
                    onClick={() => {
                      T('Аналитика');
                      window.scrollTo(0, 0);
                    }}
                  >
                    Все интервалы <ArrowRight />
                  </button>
                )}
              </div>
            )}
            <div className="role">
              <span className="avatar">
                <UserRound />
              </span>
              <div>
                Супервизор<small>Локальная сессия</small>
              </div>
            </div>
          </nav>
          <div className="flex">
            <button onClick={() => open('data')} aria-label="Импорт">
              <Upload />
              Импорт
            </button>
            {exports}
            <button
              className="icon theme"
              aria-label={dark ? 'Светлая тема' : 'Тёмная тема'}
              title={dark ? 'Светлая тема' : 'Тёмная тема'}
              onClick={() => setDark(!dark)}
            >
              {dark ? <Sun /> : <Moon />}
            </button>
            <button className="icon" aria-label="Сведения" onClick={() => open('details')}>
              <Info />
            </button>
          </div>
        </div>
      </header>
      <main className="shell">
        <div className="heading">
          <div>
            <h1>{tab === 'Календарь' ? 'Календарь смен' : tab}</h1>
            <button className="plain source" onClick={() => open('data')}>
              <span className="dot" />
              {demoLabel
                ? x.source?.includes('Импорт ·')
                  ? x.source
                  : 'Синтетический прогноз · ' + source.replace('Демо · ', '')
                : source}
              <ChevronDown />
            </button>
          </div>
          <div className="flex wrap actions">
            {tab === 'Аналитика' && (
              <button disabled={!base || !r || !has} onClick={() => open('compare')}>
                <History />
                Сравнить с базой
              </button>
            )}
            {tab === 'Сотрудники' ? (
              <button className="primary" onClick={() => open('person')}>
                <Plus />
                Добавить
              </button>
            ) : (
              <button
                className="primary"
                disabled={busy}
                type={tab === 'Планирование' ? 'submit' : 'button'}
                form={tab === 'Планирование' ? 'loadForm' : undefined}
                onClick={tab === 'Планирование' ? undefined : () => (has ? calculate() : T('Планирование'))}
              >
                <RefreshCw />
                {tab === 'Планирование' ? 'Рассчитать график' : has ? 'Пересчитать' : 'Задать прогноз'}
              </button>
            )}
          </div>
        </div>
        {error && !dialog && (
          <div role="alert" className={'error ' + (brush ? 'editMessage' : '')}>
            {error} · Изменение не применено.
          </div>
        )}
        {draft && (
          <div className="note">Условия изменены. Нажмите «Рассчитать график» для обновления и экспорта.</div>
        )}
        {message && (
          <div className={'note flex ' + (brush ? 'editMessage' : '')}>
            {message}
            <button className="icon" aria-label="Закрыть уведомление" onClick={() => tell('')}>
              <X />
            </button>
          </div>
        )}
        <div className="filters">
          <div className="picker">
            <button aria-label="Назад" onClick={() => leave() && nav(-1)}>
              <ChevronLeft />
            </button>
            <label>
              <CalendarDays />
              {dateStr(date, { day: 'numeric', month: 'long', year: 'numeric' })}
              <input
                aria-label="Дата"
                type="date"
                value={date}
                onChange={(e) => e.target.value && leave() && D(e.target.value)}
              />
            </label>
            <button aria-label="Вперёд" onClick={() => leave() && nav(1)}>
              <ChevronRight />
            </button>
          </div>
          {tab !== 'Сотрудники' && (
            <label className="dep">
              <Layers3 />
              <select aria-label="Отдел" value={dep} onChange={(e) => leave() && P(e.target.value)}>
                {x.departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {tab === 'Календарь' && (
            <>
              <button
                className="rosterButton"
                aria-pressed={!!brush}
                onClick={() => {
                  select(brush ? null : { status: 'pick' });
                  tell('');
                  fail('');
                }}
              >
                {brush ? <X /> : <PencilLine />}
                {brush ? 'Готово' : 'Быстрая правка'}
              </button>
              <button className="rosterButton" aria-pressed={focus} onClick={() => setFocus(!focus)}>
                {focus ? <Minimize2 /> : <Maximize2 />}
                {focus ? 'Вернуть сводку' : 'Только график'}
              </button>
              <div className="segments">
                {['Месяц', 'Неделя', 'День'].map((k) => (
                  <button
                    key={k}
                    aria-pressed={k === mode}
                    className={k === mode ? 'chosen' : ''}
                    onClick={() => M(k)}
                  >
                    {k}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
        {tab === 'Календарь' && (
          <>
            <div className="metrics">
              <Metric
                icon={Target}
                label="Пик потребности"
                value={v.coverage.length ? Math.max(...v.coverage.map((c) => c.required)) + ' чел.' : '—'}
                hint={has ? 'По прогнозу звонков' : 'Нет прогноза'}
              />
              <Metric
                icon={AlertTriangle}
                tone={v.peak ? 'orange' : 'green'}
                label="Пиковая нехватка"
                value={v.peak === null ? '—' : v.peak + ' чел.'}
                hint={
                  problem?.deficit
                    ? problem.start + ' – ' + problem.end
                    : v.peak === 0
                      ? 'Нагрузка покрыта'
                      : 'Нет расчёта'
                }
              />
              <Metric
                icon={ChartNoAxesCombined}
                label="Покрытие нагрузки"
                value={v.coverage.length ? pct(percent) : '—'}
                tone="green"
                hint={v.coverage.length ? 'По выбранному отделу' : 'Задайте прогноз'}
              />
              <Metric
                icon={Clock3}
                label="Часы дефицита"
                tone={v.loss ? 'orange' : 'green'}
                value={v.loss === null ? '—' : fmt(v.loss) + ' чел.·ч'}
                hint={
                  v.loss != null && beforeLoss != null
                    ? 'К базе ' + signed(v.loss - beforeLoss) + ' чел.·ч'
                    : 'За выбранный день'
                }
              />
            </div>
            <div className="statusline">
              <div className="flex wrap">
                <span className="dailyLabel">
                  Выходы за день <b>{dailyLabel}</b>
                  {v.missing > 0 ? ' · нет записей ' + v.missing : ''}
                </span>
                <label>
                  <select
                    aria-label="Режим планирования"
                    value={x.mode}
                    onChange={(e) => apply({ ...x, mode: e.target.value })}
                  >
                    <option value="fixed">Перенос перерывов</option>
                    <option value="auto">Автоназначение смен</option>
                  </select>
                </label>
                <button className="plain" onClick={() => open('details')}>
                  <span className={'dot ' + (dirty ? 'yellow' : '')} />
                  {dirty
                    ? 'Данные изменены'
                    : r
                      ? 'Расчёт ' + r.calculationId.slice(0, 8)
                      : 'Исходный график'}
                  {warnings.length ? ' · ' + warnings.length + ' замечаний' : ''}
                </button>
              </div>
              {focus && (
                <div className="flex wrap">
                  {exports}
                  {has && (
                    <button disabled={busy} onClick={calculate}>
                      Пересчитать
                    </button>
                  )}
                </div>
              )}
              <button className="plain teal" onClick={() => open('compare')} disabled={!r || !base || !has}>
                <History />
                Сравнить с базой
              </button>
            </div>
            {problem && !brush && (
              <button
                className="notice"
                onClick={() => (mode === 'День' ? open('slot', problem) : M('День'))}
              >
                <AlertTriangle />
                <span>
                  <b>{problem.deficit ? 'Не хватает ' + problem.deficit + ' чел.' : 'Все на перерыве'}</b> ·{' '}
                  {problem.start}–{problem.end} · {problem.onLine} на линии, {problem.breaks.length} на
                  перерыве
                </span>
                <ArrowRight />
              </button>
            )}
            {!has && !brush && (
              <div className="note">
                Для этого отдела и дня нет прогноза. Показаны исходные смены.{' '}
                <button className="plain teal" onClick={() => T('Планирование')}>
                  Задать нагрузку
                </button>
              </div>
            )}
            <Quick
              brush={brush}
              select={(b) => {
                select(b);
                tell('');
                fail('');
              }}
              templates={shiftChoices(x, dep)}
              undo={undo}
              onUndo={revert}
              busy={busy}
            />
            {mode === 'День' ? (
              <Day
                query={query}
                search={search}
                view={v}
                editCell={editCell}
                date={date}
                x={x}
                dep={dep}
                open={open}
                base={aligned && base?.calculationId !== r.calculationId ? base : null}
              />
            ) : (
              <Calendar {...{ date, dep, x, mode, go, query, search }} result={r} edit={editCell} />
            )}
          </>
        )}
        {tab === 'Планирование' && (
          <Load key={date + dep + x.inputRevision} {...{ x, date, dep, apply, forecastFile, setDraft }} />
        )}
        {tab === 'Аналитика' &&
          (has && r ? (
            <Analytics
              key={date + dep}
              {...{ x, v, r, date, dep, open }}
              go={() => go(date, dep)}
              change={editLoad}
            />
          ) : (
            <section className="board pad">
              <h2>{has ? 'Расчёт устарел' : 'Нет прогноза для этого дня и отдела'}</h2>
              <p>
                {has
                  ? 'Нажмите «Пересчитать», чтобы обновить показатели.'
                  : 'Задайте прогноз в планировании или выберите другую дату.'}
              </p>
            </section>
          ))}
        {tab === 'Сотрудники' && (
          <section className="board">
            <div className="toolbar">
              <h2>Сотрудники · {x.employees.length}</h2>
              <input placeholder="Поиск по ФИО" value={filter} onChange={(e) => F(e.target.value)} />
              <select aria-label="Фильтр отдела" value={staffDep} onChange={(e) => SD(e.target.value)}>
                <option value="">Все отделы</option>
                {x.departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
              <button onClick={() => open('dept')}>Отделы</button>
            </div>
            <div className="scroller">
              <table>
                <thead>
                  <tr>
                    <th>Сотрудник</th>
                    <th>Отдел</th>
                    <th>Ставка, ₽/ч{demoLabel ? ' · демо' : ''}</th>
                    <th>Статус</th>
                    <th>График на {dateStr(date, { day: 'numeric', month: 'short' })}</th>
                  </tr>
                </thead>
                <tbody>
                  {!x.employees.some(
                    (e) =>
                      (!staffDep || e.departmentId === staffDep) &&
                      e.name.toLowerCase().includes(filter.toLowerCase().trim()),
                  ) && (
                    <tr>
                      <td colSpan="5">Сотрудники не найдены. Проверьте имя и фильтр отдела.</td>
                    </tr>
                  )}
                  {x.departments.flatMap((d) =>
                    x.employees
                      .filter(
                        (e) =>
                          e.departmentId === d.id &&
                          (!staffDep || staffDep === d.id) &&
                          e.name.toLowerCase().includes(filter.toLowerCase().trim()),
                      )
                      .map((e) => (
                        <tr key={e.id}>
                          <td>
                            <button className="plain teal" onClick={() => open('person', e)}>
                              <UserRound />
                              {e.name}
                            </button>
                          </td>
                          <td>{d.name}</td>
                          <td>{e.rate == null ? 'Не задана' : fmt(e.rate)}</td>
                          <td>{e.active ? 'Активен' : 'Неактивен'}</td>
                          <td>
                            <button
                              disabled={!e.active}
                              onClick={() => {
                                P(d.id);
                                open('shift', e);
                              }}
                            >
                              {staffLabel(e)} <ArrowUpRight />
                            </button>
                          </td>
                        </tr>
                      )),
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}
        <footer>
          Ритм · Локальная сессия <span>{ds.length ? dateStr(ds[0]) + ' — ' + dateStr(ds.at(-1)) : ''}</span>
          <button className="plain" onClick={() => open('restore')}>
            <Undo2 />
            Вернуть исходные данные
          </button>
        </footer>
      </main>
      {dialog && (
        <Dialog
          side={dialog.kind === 'shift' || dialog.kind === 'group'}
          title={title[dialog.kind]}
          close={close}
          error={error}
        >
          {dialog.kind === 'data' && (
            <>
              <p>
                Откройте книгу с тремя листами или набор условий JSON. При замене данные текущей сессии будут
                сброшены. Сохраните нужные изменения заранее.
              </p>
              <label className="upload">
                <Upload />
                Загрузить XLSX или JSON
                <input
                  aria-label="Загрузить набор"
                  type="file"
                  accept=".xlsx,.json"
                  onChange={(e) => {
                    upload(e.target.files[0]);
                    e.target.value = '';
                  }}
                />
              </label>
              <label className="upload">
                <FileSpreadsheet />
                Обновить только сотрудников
                <input
                  aria-label="Загрузить сотрудников"
                  type="file"
                  accept=".xlsx"
                  onChange={(e) => {
                    upload(e.target.files[0], true);
                    e.target.value = '';
                  }}
                />
              </label>
              <h3>Синтетические примеры</h3>
              <button className="choice" onClick={() => run(() => demo('month'))}>
                <CalendarDays />
                35 дней · все отделы
                <ArrowRight />
              </button>
              <button className="choice" onClick={() => run(() => demo('fixed'))}>
                <CalendarRange />
                15 декабря · перераспределить перерывы
                <ArrowRight />
              </button>
              <button className="choice" onClick={() => run(() => demo('auto'))}>
                <PanelTop />С нуля · назначить смены по доступности
                <ArrowRight />
              </button>
              <hr />
              <button disabled={draft} onClick={() => saveJson('wfm-input-' + x.inputRevision, x)}>
                <Download />
                Сохранить входные данные JSON
              </button>
              <p>
                Условия, смены и справочник остаются на вашем компьютере. Скачиваемый набор может содержать
                персональные данные.
              </p>
            </>
          )}
          {dialog.kind === 'forecast' && (
            <>
              <p>
                {c.y.source} · {c.y.forecast.length} часов, {c.y.horizons.length} сочетаний отдела и даты.
                Текущий прогноз будет заменён. Импортированные смены сохранятся.
              </p>
              <button
                className="primary"
                onClick={() => {
                  setDraft(false);
                  setUndo(null);
                  setX(c.y);
                  D(c.y.horizons[0].date);
                  P(c.y.horizons[0].departmentId);
                  mark(true);
                  T('Планирование');
                  close();
                  window.scrollTo(0, 0);
                }}
              >
                Применить прогноз
              </button>
            </>
          )}
          {dialog.kind === 'json' && (
            <>
              <p>
                {c.file} · сотрудников {c.y.employees.length}, строк прогноза {c.y.forecast.length}. Сравнение
                сохранится только для совпадающих периодов и отделов.
              </p>
              <button className="primary" onClick={() => run(() => install(c.y, c.file, [], true))}>
                Применить JSON
              </button>
            </>
          )}
          {dialog.kind === 'dept' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.target),
                  z = clone(x),
                  name = f.get('name').trim(),
                  id = f.get('dept');
                if (!name || z.departments.some((d) => d.name.toLowerCase() === name.toLowerCase()))
                  return fail('Укажите уникальное название');
                if (id) z.departments.find((d) => d.id === id).name = name;
                else z.departments.push({ id: makeId(), name });
                apply(z);
              }}
            >
              <label>
                Отдел
                <select name="dept">
                  <option value="">Создать новый</option>
                  {x.departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </label>
              <p />
              <label>
                Название
                <input name="name" required />
              </label>
              <p />
              <button className="primary">Сохранить</button>
            </form>
          )}
          {dialog.kind === 'confirm' && (
            <>
              <h3>{c.file}</h3>
              <p>
                Сотрудников {c.counts.employees} · записей графика {c.counts.scheduleRows} · нормативов{' '}
                {c.counts.dailyNeeds}. Замечаний по факту {c.issues.length}.
              </p>
              <p>
                {c.staff
                  ? 'Обновить справочник по ФИО, сохранив назначения?'
                  : 'Заменить текущий набор данных? Текущий результат будет сброшен.'}
              </p>
              <button
                className="primary"
                onClick={() => (c.staff ? apply(c.y) : run(() => install(c.y, c.file, c.issues)))}
              >
                Применить импорт
              </button>
            </>
          )}
          {dialog.kind === 'shift' && <ShiftEditor {...{ x, date, dep, v, apply }} employee={c} />}
          {dialog.kind === 'group' && <ShiftEditor {...{ x, date, dep, v, apply }} />}
          {dialog.kind === 'person' && <PersonEditor {...{ x, dep, apply }} employee={c} />}
          {dialog.kind === 'slot' && (
            <>
              <h3>
                {dateStr(date)} · {c.start}–{c.end}
              </h3>
              <p>
                Нужно {fmt(c.required)} · на линии {c.onLine} · дефицит {fmt(c.deficit)} · избыток{' '}
                {fmt(c.surplus)}
              </p>
              {c.required != null && (
                <div className="note">
                  ⌈{x.forecast.find((f) => is(f) && f.hour.slice(0, 2) === c.start.slice(0, 2))?.calls} ×{' '}
                  {fmt(x.rules.loadMultiplier ?? 1)} × {x.rules.ahtSeconds} / (3 600 ×{' '}
                  {fmt(x.rules.occupancy)})⌉ = {c.required} чел.
                </div>
              )}
              {a && (
                <p>
                  В базе было нужно {a.required}, на линии {a.onLine}, дефицит {a.deficit}, избыток{' '}
                  {a.surplus}.
                </p>
              )}
              <h3>На линии</h3>
              <p>
                {c.inside
                  .filter((s) => !rest(s, c.start))
                  .map((s) => fullName(x, s.employeeId))
                  .join(', ') || 'Никого'}
              </p>
              <h3>На перерыве</h3>
              <p>{c.breaks.map((s) => fullName(x, s.employeeId)).join(', ') || 'Никого'}</p>
              <h3>Недоступны или нет записи</h3>
              <p>
                {v.people
                  .filter((e) => v.avail.get(e.id)?.status !== 'available')
                  .map((e) => e.name)
                  .join(', ') || 'Нет'}
              </p>
              {tab === 'Аналитика' && (
                <button
                  onClick={() => {
                    close();
                    go(date, dep);
                  }}
                >
                  Открыть график дня
                </button>
              )}
              <button
                onClick={() => {
                  editLoad(c);
                }}
              >
                Изменить нагрузку
              </button>
            </>
          )}
          {dialog.kind === 'compare' && r && base && (
            <>
              {scope(r) === scope(base) ? (
                <>
                  <Compare {...{ r, base, date, dep, x }} />
                  <p>
                    База {base.calculationId.slice(0, 8)} → текущий {r.calculationId.slice(0, 8)}. Выбранные
                    отдел и дата. В ячейках указаны значения до и после.
                  </p>
                  <div className="scroller">
                    <table>
                      <thead>
                        <tr>
                          <th>Время</th>
                          <th>Нужно</th>
                          <th>На линии</th>
                          <th>Дефицит</th>
                          <th>Избыток</th>
                        </tr>
                      </thead>
                      <tbody>
                        {[...new Set([...before, ...v.coverage].map((s) => s.start))].sort().map((t) => {
                          const p = before.find((s) => s.start === t),
                            q = v.coverage.find((s) => s.start === t);
                          return (
                            <tr key={t}>
                              <td>{t}</td>
                              {['required', 'onLine', 'deficit', 'surplus'].map((k) => (
                                <td key={k}>
                                  {fmt(p?.[k])} → {fmt(q?.[k])}
                                </td>
                              ))}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : (
                <p>Даты, отделы или часы расчётов отличаются. Для сравнения сохраните новую базу.</p>
              )}
              <button
                onClick={() => {
                  setBase(r);
                  close();
                }}
              >
                Сделать текущий расчёт базовым
              </button>
            </>
          )}
          {dialog.kind === 'restore' && (
            <>
              <p>Вернуть исходный снимок «{original.name}» и сбросить изменения?</p>
              <button
                className="primary"
                onClick={() => run(() => install(original.data, original.name, original.issues))}
              >
                Восстановить
              </button>
            </>
          )}
          {dialog.kind === 'details' && (
            <>
              <p>
                Источник · {source}. Версия входа {x.inputRevision}.{' '}
                {dirty
                  ? 'Требуется пересчёт.'
                  : r
                    ? 'Расчёт ' + r.calculationId + ' от ' + new Date(r.createdAt).toLocaleString('ru-RU')
                    : 'Прогноз не задан.'}
              </p>
              <p>
                Режим переноса сохраняет границы смен и выбирает разрешённые перерывы. Автоназначение строит
                график заново из окон и шаблонов. Закрепления обязательны.
              </p>
              <p>
                Из Excel берутся точные границы и перерывы. Альтернативы задаются в карточке смены. Дневная
                норма сравнивается с выходами. Экспорт охватывает все рассчитанные периоды.
              </p>
              {r && (
                <p>
                  Всего назначений {r.shifts.length} · дефицит {fmt(r.summary.deficitHours)} чел.·ч · избыток{' '}
                  {fmt(r.summary.surplusHours)} чел.·ч.
                </p>
              )}
              {[...warnings, ...(r?.warnings || [])].map((w, i) => (
                <p key={i}>{w.message}</p>
              ))}
            </>
          )}
        </Dialog>
      )}
      {busy && <div className="busy">Обработка…</div>}
    </>
  );
}
createRoot(document.getElementById('root')).render(<App />);
