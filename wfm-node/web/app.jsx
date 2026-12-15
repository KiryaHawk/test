import { generateForecast, generatedLabel, updateHours, forecastCSV } from './forecast.js';
import { restoreSession, saveSession, clearSession } from './session.js';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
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
  combineExcel,
  firstSelection,
  appendForecast,
  applyShift,
  changeDay,
  shiftWindow,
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
        {error && (
          <div role="alert" className="error">
            {error}
          </div>
        )}
        {children}
      </article>
    </dialog>
  );
}
function RecalcHint({ dismiss, calculate }) {
  const ref = useRef(null);
  React.useLayoutEffect(() => {
    const d = ref.current;
    window.scrollTo({ top: 0, behavior: 'instant' });
    const target = [...document.querySelectorAll('[data-recalc]')].find((el) => el.getClientRects().length);
    d.showModal();
    const position = () => {
      const rect = target?.getBoundingClientRect();
      const width = rect?.width || 150;
      const right = Math.max(16, window.innerWidth - (rect?.right || 0));
      d.style.setProperty('--right', Math.min(right, Math.max(16, window.innerWidth - 352)) + 'px');
      d.style.setProperty('--top', Math.max(14, Math.min(rect?.top || 70, window.innerHeight - 274)) + 'px');
      d.style.setProperty('--width', width + 'px');
      d.style.setProperty('--height', (rect?.height || 40) + 'px');
    };
    position();
    window.addEventListener('resize', position);
    return () => {
      window.removeEventListener('resize', position);
      d.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className="recalcHint"
      aria-labelledby="hintTitle"
      aria-describedby="hintDesc"
      onCancel={(e) => {
        e.preventDefault();
        dismiss();
      }}
      onClick={(e) => {
        if (e.target === ref.current) dismiss();
      }}
    >
      <button
        className="primary"
        onClick={() => {
          dismiss();
          calculate();
        }}
      >
        <RefreshCw />
        Пересчитать
      </button>
      <svg
        aria-hidden="true"
        className="hintArrow"
        viewBox="0 0 84 54"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M4 50 Q58 49 69 5 M55 14 L69 5 L77 20" />
      </svg>
      <div className="hintCard">
        <strong id="hintTitle">Изменения сохранены</strong>
        <p id="hintDesc">
          Нажмите «Пересчитать», чтобы обновить график и покрытие. После расчёта станет доступен экспорт.
        </p>
        <button className="plain" onClick={dismiss}>
          Продолжить правки
        </button>
      </div>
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
function Load({ x, date, dep, apply, forecastFile, setDraft, draft, run }) {
  function download() {
    run(async () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([forecastCSV(x)], { type: 'text/csv;charset=utf-8' }));
      a.download = 'Ritm-forecast.csv';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
  }
  const is = (s) => match(s, date, dep),
    h = x.horizons.find(is),
    r = x.rules;
  const assigned = x.baseline.filter(is);
  const [start, S] = useState(
      h?.start ||
        (assigned.length
          ? clock(2 * Math.floor(Math.min(...assigned.map((s) => slot(s.start))) / 2))
          : '08:00'),
    ),
    [end, E] = useState(
      h?.end ||
        (assigned.length ? clock(2 * Math.ceil(Math.max(...assigned.map((s) => slot(s.end))) / 2)) : '20:00'),
    );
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
    if (draft || !h)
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
          {!!x.forecast.length && (
            <button
              type="button"
              disabled={draft}
              title="Все отделы и даты · исходные попытки до множителя"
              onClick={download}
            >
              <Download />
              Скачать прогноз CSV
            </button>
          )}
          <label className="upload compact">
            <Upload />
            Загрузить CSV / JSON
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
        </div>
      </div>
      <p>
        {h
          ? x.source || 'Прогноз из входного набора'
          : 'Введите число попыток для каждого часа или загрузите прогноз.'}
      </p>
      {h && (
        <p>
          Меняйте значения под графиком или загрузите файл. Для точечной правки достаточно строк с изменёнными
          часами.
        </p>
      )}
      {h && x.source?.includes(generatedLabel) && (
        <details className="autoHelp">
          <summary>Как получен демопрогноз</summary>
          <p>
            Для каждого часа дневная норма умножается на 10,2 попытки и коэффициент часа. С 08:00 до 20:00
            коэффициенты составляют 0,4 · 0,7 · 1 · 1,15 · 0,9 · 0,8 · 1,1 · 1 · 0,9 · 0,7 · 0,45 · 0,2.
            Расчёт при загрузке использует 5 минут и 85% занятости. Дальнейшие изменения параметров и графика
            не перезаписывают число звонков. Измените значения ниже или загрузите файл.
          </p>
        </details>
      )}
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
  const [values, setValues] = useState(() => ({
    start: s.start,
    end: s.end,
    breakStart: s.breakStart,
    breakEnd: s.breakEnd,
  }));
  const [override, setOverride] = useState(null);
  const win = employee ? shiftWindow(origin, s, values, override) : null;
  const presetBreaks = allowed.filter((t) => t.start === values.start && t.end === values.end);
  function submit(e) {
    e.preventDefault();
    const f = new FormData(e.target);
    const y = clone(x);
    const other = (f.get('other') || '').trim().split(/[ ,]+/).filter(Boolean);
    if (status === 'available') {
      const { start, end, breakStart, breakEnd } = values;
      if (start >= end) return warn('Конец смены должен быть позже начала.');
      if (!(start < breakStart && breakStart < breakEnd && breakEnd < end))
        return warn(
          'Перерыв должен начинаться после начала смены и заканчиваться до её окончания. Проверьте оба времени.',
        );
      if (win && (win.value[0] > start || win.value[1] < end))
        return warn('Смена выходит за указанную доступность. Исправьте время или подставьте границы смены.');
      const horizon = x.horizons.find((h) => match(h, date, dep));
      if (horizon && (start < horizon.start || end > horizon.end))
        return warn(
          'Прогноз охватывает ' +
            horizon.start +
            '–' +
            horizon.end +
            '. Расширьте часы в «Планировании» или измените смену.',
        );
    }
    changeDay(y, selected, date, dep, status, values, pin, other, win, f.has('saveDefault'));
    warn('');
    apply(y, undefined, status !== 'available' || pin ? selected : null);
  }
  return (
    <form onSubmit={submit} onChange={() => warn('')}>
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
                <input
                  required
                  type="time"
                  step="1800"
                  name={k}
                  value={values[k]}
                  onChange={(e) => setValues({ ...values, [k]: e.target.value })}
                />
              </label>
            ))}
          </div>
          {employee && (
            <>
              <div className="fields">
                {['Доступен с', 'Доступен до'].map((name, i) => (
                  <label key={name}>
                    {name}
                    <input
                      name={i ? 'windowEnd' : 'windowStart'}
                      required
                      type="time"
                      step="1800"
                      value={win.value[i]}
                      onChange={(e) =>
                        setOverride({
                          index: win.index,
                          value: win.value.map((t, j) => (i === j ? e.target.value : t)),
                        })
                      }
                    />
                  </label>
                ))}
              </div>
              {override && (
                <button
                  type="button"
                  onClick={() => {
                    setOverride({ index: win.index, value: [values.start, values.end] });
                    warn('');
                  }}
                >
                  Подставить границы смены
                </button>
              )}
              {win.changed && (
                <p className="note">
                  При сохранении доступность на эту дату изменится с {origin.windows[win.index].join('–')} на{' '}
                  {win.value.join('–')}.
                </p>
              )}
              {employee.defaultShift && (
                <button
                  type="button"
                  onClick={() => {
                    const { start, end, breakStart, breakEnd } = employee.defaultShift;
                    setValues({ start, end, breakStart, breakEnd });
                    setOverride(null);
                    warn('');
                  }}
                >
                  Подставить шаблон сотрудника
                </button>
              )}
              {presetBreaks.length > 0 && (
                <>
                  <small>Варианты перерыва</small>
                  <div className="flex wrap breakChoices">
                    {presetBreaks.flatMap((t) =>
                      t.breakStarts.map((start) => {
                        const end = clock(slot(start) + t.breakMinutes / 30);
                        return (
                          <button
                            type="button"
                            key={t.id + start}
                            onClick={() => {
                              setValues({ ...values, breakStart: start, breakEnd: end });
                              warn('');
                            }}
                          >
                            {start}–{end}
                          </button>
                        );
                      }),
                    )}
                  </div>
                </>
              )}
              <label className="check">
                <input type="checkbox" name="saveDefault" />
                Сохранить как шаблон для новых смен сотрудника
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
        {employee
          ? 'Изменения действуют на выбранную дату. Остальные смены сохранятся.'
          : 'Правка заменит статус, доступность и назначение выбранных сотрудников на эту дату. Вся группа проверяется до применения.'}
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
    else delete item.defaultShift;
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
        Использовать шаблон для новых смен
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
      <p>
        Шаблон подставляется при создании смены. Существующие смены сохранятся. Чтобы изменить конкретную
        смену, откройте её в календаре.
      </p>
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

function LayoutForm({ config, upload, busy, close }) {
  const {
    file,
    mode,
    layout: { sheets, types },
    reason,
  } = config;
  const rows = mode === 'staff' ? types.slice(0, 1) : types;
  const [indices, set] = useState(rows.map((t) => t.index));
  return (
    <form
      className="mapForm"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.target);
        const entries = rows.flatMap(({ name, fields }, i) =>
          indices[i] < 0
            ? []
            : [{ type: name, index: indices[i], columns: fields.map((_, j) => f.get(i + '-' + j)) }],
        );
        upload(file, mode, { entries });
      }}
    >
      <p>
        {file.name} ·{' '}
        {reason || 'Выберите листы и столбцы из своей книги. Заголовки должны быть в первой строке таблицы.'}
      </p>
      {rows.map(({ name, fields }, i) => {
        const sheet = sheets[indices[i]];
        return (
          <fieldset key={name}>
            <label>
              Лист «{name}»
              <select
                aria-label={'Лист ' + name}
                required={!i}
                value={sheet ? indices[i] : ''}
                onChange={(e) =>
                  set(
                    indices.map((v, k) =>
                      i === k ? (e.target.value === '' ? -1 : Number(e.target.value)) : v,
                    ),
                  )
                }
              >
                <option value="">{i ? 'Пропустить' : 'Выберите лист'}</option>
                {sheets.map((s, k) => (
                  <option key={k} value={k}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            {sheet && (
              <div key={sheet.name}>
                {fields.map(({ label, optional }, j) => (
                  <label key={label}>
                    {label}
                    {optional ? '' : ' *'}
                    <select
                      aria-label={name + ' · ' + label}
                      name={i + '-' + j}
                      required={!optional}
                      defaultValue={sheet.defaults[label]}
                    >
                      <option value="">{optional ? 'Пропустить' : 'Выберите колонку'}</option>
                      {sheet.fields.map(({ col, title }) => (
                        <option value={col} key={col}>
                          {col} · {title}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            )}
          </fieldset>
        );
      })}
      <div className="entryActions">
        <button type="button" onClick={close}>
          Отмена
        </button>
        <button className="primary" disabled={busy}>
          Проверить данные
        </button>
      </div>
    </form>
  );
}

function ForecastOption({ preview, toggle }) {
  if (!preview?.auto) return null;
  return (
    <div className="autoOption">
      <label className="check">
        <input type="checkbox" checked={preview.enabled} onChange={toggle} />
        Сформировать демопрогноз
      </label>
      <p>
        {preview.enabled ? (
          <>
            В книге нет звонков. Рассчитаем нагрузку по дневным нормам с учётом времени суток. На попытку
            отведено 5 минут, занятость 85%.
            {preview.auto.missing > 0 && (
              <> Без прогноза из-за отсутствия нормы — {preview.auto.missing} сочетаний даты и отдела.</>
            )}
          </>
        ) : (
          'Откроется исходный график без расчёта покрытия.'
        )}
      </p>
    </div>
  );
}
function FileStart({
  toggle,
  dark,
  setDark,
  upload,
  busy,
  error,
  run,
  preview,
  cancel,
  confirm,
  changeLayout,
}) {
  const input = useRef(null);
  const [over, setOver] = useState(false);
  const theme = dark ? 'Светлая тема' : 'Тёмная тема';
  const data = preview?.y;
  const choose = (files) => {
    if (busy || !files?.length) return;
    if (files.length !== 1)
      return run(() => {
        throw Error('Выберите один файл за раз.');
      });
    upload(files[0]);
  };
  return (
    <main className="fileStart">
      <div className="entryBar">
        <div className="pulse">
          <Activity />
        </div>
        <strong>
          РИТМ <small>WFM</small>
        </strong>
        <button className="icon" aria-label={theme} title={theme} onClick={() => setDark(!dark)}>
          {dark ? <Sun /> : <Moon />}
        </button>
      </div>
      <div className="entryCenter">
        <section className="board entryPanel" aria-busy={busy}>
          <h1>{preview?.layout ? 'Столбцы Excel' : data ? 'Проверьте данные' : 'Загрузите файл'}</h1>
          {preview?.layout ? (
            <LayoutForm config={preview} upload={upload} busy={busy} close={cancel} />
          ) : data ? (
            <>
              <p className="entryFile">
                <FileSpreadsheet />
                {preview.file}
              </p>
              <dl>
                {[
                  [
                    'Период',
                    dates(data).length
                      ? [dates(data)[0], dates(data).at(-1)]
                          .filter((d, i, a) => i === 0 || d !== a[0])
                          .map((d) => dateStr(d, { day: '2-digit', month: '2-digit', year: 'numeric' }))
                          .join(' – ')
                      : 'Не задан',
                  ],
                  ['Сотрудники', data.employees.length],
                  ['Отделы', data.departments.length],
                  ['Записи графика', data.availability.length],
                  ['Дневные нормативы', data.dailyNeeds.length],
                  [
                    preview.enabled ? 'Часы демопрогноза' : 'Часы прогноза',
                    data.forecast.length || 'Нет прогноза',
                  ],
                ].map(([label, n]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{n}</dd>
                  </div>
                ))}
              </dl>
              {!!preview.ignored?.length && (
                <p>Пропущены листы «{preview.ignored.join('», «')}». Проверьте, все ли данные учтены.</p>
              )}
              {!!preview.issues?.length && (
                <p>
                  Замечаний по фактическим часам — {preview.issues.length}. Подробности откроются в
                  «Сведениях».
                </p>
              )}
              <ForecastOption preview={preview} toggle={toggle} />
              {!data.forecast.length && !preview.auto && (
                <p>
                  {data.availability.length
                    ? 'Откроется исходный график.'
                    : 'В файле нет записей графика. Задайте смены в календаре.'}{' '}
                  Для расчёта покрытия добавьте прогноз звонков в «Планировании».
                </p>
              )}
              {preview.blob && (
                <button className="plain entryExample" onClick={() => changeLayout(preview)}>
                  Настроить листы и столбцы
                </button>
              )}
              <div className="entryActions">
                <button disabled={busy} onClick={cancel}>
                  Другой файл
                </button>
                <button className="primary" disabled={busy} onClick={confirm}>
                  {preview.counts ? 'Применить импорт' : 'Применить JSON'}
                  <ArrowRight />
                </button>
              </div>
            </>
          ) : (
            <>
              <p>
                Выберите Excel со списком сотрудников и данными для планирования или сохранённый набор условий
                JSON.
              </p>
              <div
                className={'entryDrop' + (over ? ' over' : '')}
                onDragOver={(e) => {
                  e.preventDefault();
                  setOver(true);
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget)) setOver(false);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setOver(false);
                  choose(e.dataTransfer.files);
                }}
              >
                <FileSpreadsheet size={36} />
                <strong>Перетащите файл сюда</strong>
                <small>XLSX или JSON · до 10 МБ</small>
                <input
                  ref={input}
                  hidden
                  type="file"
                  accept=".xlsx,.json"
                  aria-label="Загрузить набор"
                  disabled={busy}
                  onChange={(e) => {
                    choose(e.target.files);
                    e.target.value = '';
                  }}
                />
                <button disabled={busy} className="primary" onClick={() => input.current.click()}>
                  <Upload />
                  Выбрать файл
                </button>
              </div>
              <button
                className="plain entryExample"
                disabled={busy}
                onClick={() => run(async () => saveJson('Ritm-Demo', await api('example?case=month')))}
              >
                <Download />
                Скачать пример JSON
              </button>
            </>
          )}
          {busy && <p role="status">{data ? 'Открываем график…' : 'Подготовка файла…'}</p>}
          {error && (
            <div className="error" role="alert">
              {error}
            </div>
          )}
        </section>
        <small>
          <LockKeyhole />
          После импорта данные сохраняются в этой вкладке до её закрытия
        </small>
      </div>
    </main>
  );
}
function importWarnings(data) {
  return Array.isArray(data.importWarnings)
    ? data.importWarnings.filter((w) => w?.code === 'ACTUAL' && typeof w.message === 'string')
    : [];
}

function App() {
  const [saved, releaseSaved] = useState(restoreSession);
  useEffect(() => {
    releaseSaved({});
  }, []);
  const [storageFailed, setStorageFailed] = useState(false);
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
  const [undo, setUndo] = useState(saved.undo ?? null);
  const [focus, setFocus] = useState(false);
  const [query, search] = useState('');
  const [compact, collapse] = useState(false);
  useEffect(() => {
    document.body.classList.toggle('compact-nav', compact);
    return () => document.body.classList.remove('compact-nav');
  }, [compact]);
  const [x, setX] = useState(saved.x ?? null),
    [source, setSource] = useState(saved.source ?? ''),
    [original, store] = useState(saved.original ?? null);
  const [result, setResult] = useState(saved.result ?? null),
    [base, setBase] = useState(saved.base ?? null),
    [dirty, mark] = useState(saved.dirty ?? false);
  const [date, D] = useState(saved.date ?? ''),
    [dep, P] = useState(saved.dep ?? ''),
    [tab, T] = useState(saved.tab ?? 'Календарь'),
    [mode, M] = useState(saved.mode ?? 'День');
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
    [error, fail] = useState(saved.error ?? ''),
    [busy, wait] = useState(false),
    [warnings, W] = useState(saved.warnings ?? []);
  const [draft, setDraft] = useState(false);
  const leave = () => {
    if (draft && !window.confirm('Сбросить несохранённые условия?')) return false;
    setDraft(false);
    return true;
  };
  const [hintPending, setHintPending] = useState(saved.hintPending ?? false);
  const [message, tell] = useState(saved.x ? 'Рабочая сессия восстановлена.' : '');
  useLayoutEffect(() => {
    if (!x) return;
    setStorageFailed(
      !saveSession({
        x,
        original,
        source,
        result,
        base,
        dirty,
        warnings,
        undo,
        date,
        dep,
        tab,
        mode,
        hintPending,
      }),
    );
  }, [x, original, source, result, base, dirty, warnings, undo, date, dep, tab, mode, hintPending]);
  useEffect(() => {
    if (!draft && !storageFailed && !busy) return;
    function protect(e) {
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener('beforeunload', protect);
    return () => window.removeEventListener('beforeunload', protect);
  }, [draft, storageFailed, busy]);
  function clearWorkspace() {
    if (
      !window.confirm(
        'Очистить график, прогноз и правки в этой вкладке? Файлы на диске останутся без изменений.',
      )
    )
      return;
    try {
      clearSession();
    } catch {
      if (!storageFailed) return fail('Не удалось очистить данные вкладки. Закройте её вручную.');
    }
    setStorageFailed(false);
    setDraft(false);
    setHintPending(false);
    store(null);
    setX(null);
    setBase(null);
    setResult(null);
    setUndo(null);
    W([]);
    close();
  }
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
  async function install(data, name, issues = importWarnings(data)) {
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
    setHintPending(false);
    setSource(name);
    W(issues);
    setResult(r);
    setBase(r);
    mark(false);
    const initial = firstSelection(data);
    D(initial.date);
    P(initial.dep);
    tell('');
    M('Неделя');
    T(
      data.availability.length || data.dailyNeeds.length || data.horizons.length ? 'Календарь' : 'Сотрудники',
    );
    SD('');
    F('');
    close();
  }
  async function demo(type) {
    if (!window.confirm('Заменить текущий набор примером? Все правки в этой вкладке будут сброшены.')) return;
    const data = await api('example?case=' + type);
    await install(
      data,
      type === 'auto' ? 'Демо · с нуля' : type === 'month' ? 'Демо · 35 дней' : 'Демо · 15 декабря',
    );
  }
  function applyAddition(c) {
    run(async () => {
      await api('validate', c.y);
      setUndo(null);
      setDraft(false);
      select(null);
      setX(c.y);
      setResult(null);
      mark(true);
      setHintPending(true);
      W([...warnings, ...c.issues.filter((a) => !warnings.some((b) => b.message === a.message))]);
      setSource(source + ' + ' + c.file);
      const oldDates = new Set(dates(x));
      const newDay = dates(c.y).find((d) => !oldDates.has(d));
      if (newDay) {
        const first = c.y.availability.find((v) => v.date === newDay);
        D(newDay);
        P(
          c.y.horizons.find((h) => h.date === newDay)?.departmentId ??
            c.y.employees.find((e) => e.id === first?.employeeId)?.departmentId ??
            c.y.dailyNeeds.find((n) => n.date === newDay)?.departmentId ??
            dep,
        );
      }
      SD('');
      F('');
      search('');
      T(c.staff ? 'Сотрудники' : 'Календарь');
      close();
      tell(
        c.y.forecast.length
          ? 'Данные добавлены. Пересчитайте график.'
          : 'Данные добавлены. Для расчёта нужен прогноз звонков.',
      );
    });
  }
  function previewForecast(y) {
    const merged = clone(x);
    const update = updateHours(x, y);
    try {
      const stats = appendForecast(merged, y);
      merged.inputRevision++;
      open('forecast', { y, merged, stats });
    } catch (e) {
      open('forecast', { y, update, conflict: e.message });
    }
  }
  function forecastFile(file) {
    if (!file) return;
    run(async () => {
      if (file.size > 10 * 1024 * 1024) throw Error('Максимальный размер файла 10 МБ');
      const raw = (await file.text()).replace(/^\uFEFF/, '');
      let parsed = raw;
      if (/\.json$/i.test(file.name)) {
        try {
          parsed = JSON.parse(raw);
        } catch {
          throw Error('Не удалось прочитать JSON с прогнозом.');
        }
      }
      const y = forecastInput(x, parsed, 'Импорт · ' + file.name);
      previewForecast(y);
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
      if (manual && result && !dirty) {
        const calc = await api('calculate', manualPlan(next, result, date, manual));
        setUndo({ x, r: result, dirty, day: date, dep });
        setResult(calc);
        setX(next);
        mark(false);
        close();
        tell(
          next.horizons.some((h) => match(h, date, dep))
            ? 'График сохранён. Покрытие пересчитано.'
            : 'График сохранён. На эту дату нет прогноза.',
        );
        return;
      }
      if (manual && !x.horizons.length) {
        setUndo({ x, r: result, dirty, day: date, dep });
        setX(next);
        close();
        tell('График сохранён. Для расчёта покрытия добавьте прогноз.');
        return;
      }
      setDraft(false);
      setX(next);
      if (newDep) P(newDep);
      mark(true);
      setHintPending(true);
      close();
      tell(
        next.horizons.length
          ? 'Изменения сохранены. Обновите расчёт в календаре.'
          : 'Изменения сохранены. Для расчёта добавьте прогноз.',
      );
      if (tab === 'Планирование') {
        T('Календарь');
        window.scrollTo(0, 0);
      }
    });
  }
  function calculate() {
    setHintPending(false);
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
  async function mapFile(file, mode, reason) {
    const layout = await api('import?mode=layout', file);
    open('mapping', { layout, file, mode, reason });
  }
  function changeLayout(c) {
    run(() => mapFile(c.blob, c.mode));
  }
  function upload(file, mode = 'replace', mapping = null) {
    const staff = mode === 'staff';
    if (!file) return;
    run(async () => {
      if (!/\.(xlsx|json)$/i.test(file.name))
        throw Error('Выберите книгу Excel (.xlsx) или набор данных JSON.');
      if (!file.size) throw Error('Файл пуст. Выберите другой файл.');
      if (file.size > 10 * 1024 * 1024) throw Error('Максимальный размер файла 10 МБ');
      if (mode !== 'replace' && !/\.xlsx$/i.test(file.name))
        throw Error('Для дополнения выберите книгу XLSX.');
      if (file.name.toLowerCase().endsWith('.json')) {
        let y;
        try {
          y = JSON.parse((await file.text()).replace(/^\uFEFF/, ''));
        } catch {
          throw Error('Не удалось прочитать JSON');
        }
        if (y?.calculationId && !y?.availability)
          throw Error(
            'Это результат расчёта. Выберите исходный JSON, сохранённый через «Импорт», или книгу XLSX.',
          );
        if (Array.isArray(y)) {
          if (!x)
            throw Error(
              'Это почасовой прогноз. Сначала загрузите книгу XLSX или полный набор JSON. Затем добавьте прогноз в «Планировании».',
            );
          const fresh = forecastInput(x, y, 'Импорт · ' + file.name);
          previewForecast(fresh);
        } else {
          const check = await api('validate', y);
          y = check.data || y;
          open('json', { y, file: file.name, issues: importWarnings(y) });
        }
      } else {
        let u;
        try {
          u = await api(
            'import?mode=' +
              (staff ? 'employees' : 'full') +
              (mapping ? '&map=' + encodeURIComponent(JSON.stringify(mapping)) : ''),
            file,
          );
        } catch (e) {
          if (
            !mapping &&
            /Нет листа|отсутствует столбец|Повтор столбца|Не распознаны листы|Пустой лист/.test(e.message)
          )
            return mapFile(file, mode, e.message);
          throw e;
        }
        const auto = mode === 'replace' ? generateForecast(u.data) : null;
        const { y, summary } =
          mode === 'replace' ? { y: auto?.data || u.data } : combineExcel(x, u.data, staff);
        await api('validate', y);
        open('confirm', {
          auto,
          raw: u.data,
          enabled: !!auto,
          file: file.name,
          blob: file,
          mode,
          staff,
          y,
          summary,
          counts: u.counts,
          issues: u.warnings,
          ignored: u.ignoredSheets,
        });
      }
    });
  }
  function toggleForecast() {
    const c = dialog.payload;
    open('confirm', { ...c, enabled: !c.enabled, y: c.enabled ? c.raw : c.auto.data });
  }
  if (!x)
    return (
      <FileStart
        {...{ dark, setDark, upload, busy, error, run }}
        toggle={toggleForecast}
        changeLayout={changeLayout}
        preview={dialog?.payload}
        cancel={close}
        confirm={() => run(() => install(dialog.payload.y, dialog.payload.file, dialog.payload.issues))}
      />
    );
  const r = dirty ? null : result,
    v = dayView(x, r, date, dep),
    is = (t) => match(t, date, dep),
    has = x.horizons.some(is);
  const needsRecalc = dirty && has && tab === 'Календарь';
  const showHint = needsRecalc && hintPending && !dialog && !busy && !error;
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
      const next = r ? await api('calculate', manualPlan(y, r, day, [e.id])) : null;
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
    mapping: 'Листы и столбцы Excel',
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
  const demoLabel =
    source.startsWith('Демо · ') ||
    (typeof x.source === 'string' && x.source.startsWith('Синтетический прогноз · 35 дней'));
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
      {showHint && <RecalcHint dismiss={() => setHintPending(false)} calculate={calculate} />}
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
            <button
              onClick={() => {
                if (!draft) open('data');
                else tell('Сначала сохраните условия планирования.');
              }}
              aria-label="Импорт"
            >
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
            <button
              className="plain source"
              onClick={() => {
                if (!draft) open('data');
                else tell('Сначала сохраните условия планирования.');
              }}
            >
              <span className="dot" />
              {x.source?.includes(generatedLabel)
                ? 'Демопрогноз · ' + source
                : demoLabel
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
                data-recalc={tab === 'Календарь' ? 'main' : undefined}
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
        {storageFailed && (
          <div className="error" role="alert">
            Не удалось сохранить сессию в браузере. До обновления страницы выберите «Импорт» → «Сохранить
            входные данные JSON».
          </div>
        )}
        {error && !dialog && (
          <div role="alert" className={'error ' + (brush ? 'editMessage' : '')}>
            {error} · Изменение не применено.
          </div>
        )}
        {draft && (
          <div className="note">Условия изменены. Нажмите «Рассчитать график» для обновления и экспорта.</div>
        )}
        {needsRecalc && !showHint && (
          <div className="recalcPending" role="status">
            <Clock3 />
            <span>Расчёт устарел. Пересчитайте график для обновления покрытия и экспорта.</span>
          </div>
        )}
        {message && !needsRecalc && (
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
                hint={
                  has
                    ? x.source?.includes(generatedLabel)
                      ? 'Демопрогноз'
                      : 'По прогнозу звонков'
                    : 'Нет прогноза'
                }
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
                hint={
                  v.coverage.length ? 'По выбранному отделу' : has ? 'Пересчитайте график' : 'Задайте прогноз'
                }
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
                    <button data-recalc="focus" disabled={busy} onClick={calculate}>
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
          <Load
            key={date + dep + x.inputRevision}
            {...{ x, date, dep, apply, forecastFile, setDraft, draft, run }}
          />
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
          {dialog.kind === 'mapping' && <LayoutForm config={c} upload={upload} busy={busy} close={close} />}
          {dialog.kind === 'data' && (
            <>
              <p>
                Замена откроет новый набор с нуля. Дополнение сохранит ваши данные и добавит новые записи без
                перезаписи. Перед применением вы увидите сводку.
              </p>
              <label className="upload">
                <Upload />
                Заменить всё · XLSX или JSON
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
                Дополнить из XLSX
                <input
                  aria-label="Дополнить из XLSX"
                  type="file"
                  accept=".xlsx"
                  onChange={(e) => {
                    upload(e.target.files[0], 'append');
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
                    upload(e.target.files[0], 'staff');
                    e.target.value = '';
                  }}
                />
              </label>
              <p>Почасовой прогноз CSV или JSON можно добавить или заменить в «Планировании».</p>
              <details>
                <summary>Примеры · заменят текущие данные</summary>
                <button className="choice" onClick={() => run(() => demo('month'))}>
                  <CalendarDays />
                  35 дней · исходный Excel и прогноз CSV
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
              </details>
              <hr />
              <button
                disabled={draft}
                onClick={() => saveJson('wfm-input-' + x.inputRevision, { ...x, importWarnings: warnings })}
              >
                <Download />
                Сохранить входные данные JSON
              </button>
              <p>
                {storageFailed
                  ? 'Автосохранение недоступно.'
                  : 'После обновления страницы работа продолжится в этой вкладке.'}{' '}
                Перед закрытием сохраните входной JSON. Он может содержать персональные данные.
              </p>
              <button disabled={busy} onClick={clearWorkspace}>
                Очистить данные вкладки
              </button>
            </>
          )}
          {dialog.kind === 'forecast' &&
            (() => {
              const applyForecast = (next) =>
                run(async () => {
                  await api('validate', next);
                  setDraft(false);
                  setUndo(null);
                  setResult(null);
                  setX(next);
                  D(c.y.horizons[0].date);
                  P(c.y.horizons[0].departmentId);
                  mark(true);
                  setHintPending(true);
                  T('Планирование');
                  close();
                  window.scrollTo(0, 0);
                  tell('Прогноз загружен. Рассчитайте график.');
                });
              return (
                <>
                  <p>
                    {c.y.source} · часов в файле {c.y.forecast.length}. Смены и сотрудники сохранятся. После
                    изменения пересчитайте график.
                  </p>
                  {draft && <p>Несохранённые условия формы будут сброшены.</p>}
                  {c.update && (
                    <>
                      <p>
                        Изменённых часов в файле — {c.update.count}. Остальные значения и множитель
                        сохранятся.
                      </p>
                      <button
                        className="primary"
                        disabled={busy}
                        onClick={() => applyForecast(c.update.data)}
                      >
                        Обновить указанные часы
                      </button>
                    </>
                  )}
                  {x.forecast.length > 0 && (
                    <>
                      {c.update ? null : c.conflict ? (
                        <p>{c.conflict}</p>
                      ) : (
                        <p>
                          Новых часов {c.stats.added}, совпало {c.stats.skipped}. При дополнении параметры
                          расчёта сохранятся.
                        </p>
                      )}
                      {!c.update && (
                        <button disabled={!c.stats?.added || busy} onClick={() => applyForecast(c.merged)}>
                          Дополнить прогноз
                        </button>
                      )}
                      <p>
                        Замена удалит все прежние часы прогноза ({x.forecast.length}) и сбросит множитель до
                        1.
                      </p>
                    </>
                  )}
                  <button
                    className={c.update ? '' : 'primary'}
                    disabled={busy}
                    onClick={() => applyForecast(c.y)}
                  >
                    {x.forecast.length ? 'Заменить прогноз целиком' : 'Применить прогноз'}
                  </button>
                </>
              );
            })()}
          {dialog.kind === 'json' && (
            <>
              <p>
                {c.file} · сотрудников {c.y.employees.length}, записей графика {c.y.availability.length},
                часов прогноза {c.y.forecast.length}.
              </p>
              <p>
                Будут заменены текущие данные, ручные правки и исходный снимок. Сохраните нужные условия
                заранее.
              </p>
              <button className="primary" disabled={busy} onClick={() => run(() => install(c.y, c.file))}>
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
              <button className="plain teal" onClick={() => changeLayout(c)}>
                Настроить листы и столбцы
              </button>
              {!!c.ignored?.length && <p>Пропущены листы «{c.ignored.join('», «')}».</p>}
              {c.summary ? (
                <>
                  <p>
                    {c.staff
                      ? 'Обновление справочника по ФИО. Даты и смены сохранятся.'
                      : 'Дополнение без перезаписи. Уже внесённые изменения сохранятся.'}
                  </p>
                  <p>
                    Новых сотрудников {c.summary.added} · обновится {c.summary.changed} · без изменений{' '}
                    {c.summary.kept}
                  </p>
                  {!c.staff && (
                    <p>
                      Новых записей графика {c.summary.days} · нормативов {c.summary.norms} · часов прогноза{' '}
                      {c.summary.hours}. Пропущено совпадений {c.summary.skipped}.
                    </p>
                  )}
                  {c.summary.added +
                  c.summary.changed +
                  c.summary.days +
                  c.summary.norms +
                  c.summary.hours ? (
                    <>
                      <p>После применения пересчитайте покрытие. Текущая выгрузка станет недоступна.</p>
                      <button disabled={busy} className="primary" onClick={() => applyAddition(c)}>
                        {c.staff ? 'Обновить справочник' : 'Применить дополнение'}
                      </button>
                    </>
                  ) : (
                    <>
                      <p>Нет новых данных. Текущий расчёт сохранён.</p>
                      <button onClick={close}>Готово</button>
                    </>
                  )}
                </>
              ) : (
                <>
                  <p>
                    Сотрудники {x.employees.length} → {c.y.employees.length} · записи графика{' '}
                    {x.availability.length} → {c.y.availability.length} · нормативы {x.dailyNeeds.length} →{' '}
                    {c.y.dailyNeeds.length} · часы прогноза {x.forecast.length} → {c.y.forecast.length}.
                  </p>
                  <ForecastOption preview={c} toggle={toggleForecast} />
                  <p>
                    Текущие данные, ручные изменения и исходный снимок будут заменены.
                    {!c.y.forecast.length && !c.auto ? ' В новом файле нет прогноза звонков.' : ''}
                  </p>
                  <button
                    disabled={busy}
                    className="primary"
                    onClick={() => run(() => install(c.y, c.file, c.issues))}
                  >
                    Применить импорт
                  </button>
                </>
              )}
              {!!c.issues.length && <p>Замечаний по факту {c.issues.length}.</p>}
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
                Источник · {source}. {x.source && <>Нагрузка · {x.source}. </>}Версия входа {x.inputRevision}.{' '}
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
