import React, { useState } from 'react';
import { Search, SlidersHorizontal, X, PencilLine } from 'lucide-react';
import {
  selectionSummary,
  fmt,
  clock,
  slot,
  slots,
  dateStr,
  daysFor,
  match,
  dayView,
  who,
  statuses,
  pct,
} from './model.js';
const signed = (n) => (n == null ? '—' : (n > 0 ? '+' : '') + fmt(n));
export function ViewOptions({ children, count }) {
  const ref = React.useRef(null);
  React.useEffect(() => {
    const el = ref.current;
    const outside = (e) => {
      if (!el.contains(e.target)) el.open = false;
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
    };
  }, []);
  return (
    <details
      className="viewOptions"
      ref={ref}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          ref.current.open = false;
          ref.current.querySelector('summary').focus();
        }
      }}
    >
      <summary>
        <SlidersHorizontal />
        Вид{count > 0 && <b>{count}</b>}
      </summary>
      <div>{children}</div>
    </details>
  );
}
export function Calendar({ mode, date, dep, x, result, go, edit, query, search }) {
  const ds = daysFor(date, mode).filter((d) => mode !== 'Месяц' || d.slice(0, 7) === date.slice(0, 7));
  const grid = React.useRef(null);
  React.useEffect(() => {
    const el = grid.current,
      day = el?.querySelector('th.focus');
    if (el && day)
      el.scrollLeft = Math.max(
        0,
        day.offsetLeft - (el.clientWidth + el.querySelector('th').offsetWidth - day.offsetWidth) / 2,
      );
  }, [mode, date]);
  const [all, setAll] = useState(false);
  const month = mode === 'Месяц';
  const [working, toggleWorking] = useState(false);
  const [expanded, expand] = useState(false);
  const departments = x.departments.filter((d) => all || d.id === dep);
  const visible = (e) => e.name.toLowerCase().includes(query.toLowerCase().trim());
  const brief = (t) => (t.endsWith(':00') ? t.slice(0, 2) : t.replace(':', ''));

  return (
    <section className={'board roster ' + (month ? 'monthly ' : '') + (expanded ? 'detail' : 'dense')}>
      <div className="toolbar">
        <h2>
          {mode === 'Месяц'
            ? dateStr(date, { month: 'long', year: 'numeric' })
            : ds[0].slice(8) +
              '.' +
              ds[0].slice(5, 7) +
              ' — ' +
              dateStr(ds.at(-1), { day: 'numeric', month: 'long' })}
        </h2>
        <div className="flex wrap">
          <div className="search">
            <Search />
            <input placeholder="Найти сотрудника" value={query} onChange={(e) => search(e.target.value)} />
          </div>
          <ViewOptions count={Number(all) + Number(working) + Number(expanded && !month)}>
            {' '}
            <label className="check">
              <input type="checkbox" checked={working} onChange={() => toggleWorking(!working)} /> Со сменой
            </label>
            {!month && (
              <label className="check">
                <input type="checkbox" checked={expanded} onChange={() => expand(!expanded)} /> Перерывы
              </label>
            )}
            <label className="check">
              <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />
              Все отделы
            </label>
          </ViewOptions>{' '}
        </div>
      </div>
      <div className="legend">
        <span>{month ? 'Смена · начало / конец' : 'Смена · время без паузы'}</span>
        <span hidden={month}>Перерыв</span>
        <span>Дефицит</span>
        <span>В · Выходной</span>
        <span>ОТ · Отпуск</span>
        <span>Б · Больничный</span>
        <span>? · Нет данных</span>
      </div>
      <div className="scroller gridscroll" ref={grid}>
        <table className="matrix">
          <thead>
            <tr>
              <th>Сотрудники</th>
              {ds.map((d) => (
                <th key={d} className={date === d ? 'focus' : ''}>
                  <button onClick={() => go(d)}>
                    <span>{dateStr(d, { weekday: 'short' })}</span>
                    <b>
                      {d.slice(8)}
                      {!month && '.' + d.slice(5, 7)}
                    </b>
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {departments.map((d) => {
              const days = ds.map((dt) => dayView(x, result, dt, d.id));
              const people = days[0].people.filter(
                (e) =>
                  visible(e) && (!working || days.some((v) => v.shifts.some((s) => s.employeeId === e.id))),
              );
              return (
                <React.Fragment key={d.id}>
                  <tr className="depRow">
                    <td>
                      {d.name}
                      <small>Выходы / норма</small>
                    </td>
                    {days.map((v, i) => (
                      <td key={ds[i]}>
                        <button
                          onClick={() => go(ds[i], d.id)}
                          title={v.missing ? 'Нет записей у ' + v.missing + ' чел.' : 'Выходы за день'}
                          className={v.delta < 0 ? 'negative' : ''}
                        >
                          {month
                            ? v.scheduled + '/' + fmt(v.norm)
                            : v.scheduled + ' / ' + (v.norm == null ? 'нет нормы' : fmt(v.norm))}
                          {!month && v.delta != null && v.delta !== 0 && <strong>{signed(v.delta)}</strong>}
                        </button>
                      </td>
                    ))}
                  </tr>
                  {!month && (
                    <tr>
                      <td>
                        Баланс на линии<small>Дефицит / запас, чел.·ч</small>
                      </td>
                      {days.map((v, i) => (
                        <td key={ds[i]}>
                          <button
                            onClick={() => go(ds[i], d.id)}
                            className={v.loss ? 'negative' : v.loss === 0 ? 'ok' : ''}
                          >
                            {v.loss === null ? (
                              '—'
                            ) : (
                              <span>
                                {v.loss ? '−' + fmt(v.loss) : '0'} /{' '}
                                <b className="surplusValue">
                                  +{fmt(v.coverage.reduce((s, c) => s + c.surplus, 0) / 2)}
                                </b>
                              </span>
                            )}
                            {v.list.some((t) => t.inside.length && !t.onLine) && (
                              <small className="bad">Все на перерыве</small>
                            )}
                          </button>
                        </td>
                      ))}
                    </tr>
                  )}
                  {!people.length && (
                    <tr>
                      <td colSpan={ds.length + 1}>По фильтру никого нет</td>
                    </tr>
                  )}
                  {people.map((e) => (
                    <tr key={e.id}>
                      <td title={e.name}>
                        <span className="staffIcon">
                          {/^Оператор /.test(e.name)
                            ? e.name.split(' ')[1].slice(-2)
                            : e.name
                                .split(/\s+/)
                                .slice(0, 2)
                                .map((n) => n[0])
                                .join('')}
                        </span>
                        {e.name}
                      </td>
                      {days.map((v, i) => {
                        const s = v.shifts.find((s) => s.employeeId === e.id),
                          a = v.avail.get(e.id)?.status || 'unknown';
                        return (
                          <td key={ds[i]} className={ds[i] === date ? 'selectedDay' : ''}>
                            <button
                              title={
                                e.name +
                                ' · ' +
                                ds[i] +
                                ' · ' +
                                (s
                                  ? s.start +
                                    '–' +
                                    s.end +
                                    ' · перерыв ' +
                                    s.breakStart +
                                    '–' +
                                    s.breakEnd +
                                    ' · ' +
                                    fmt(
                                      (slot(s.end) - slot(s.start) - slot(s.breakEnd) + slot(s.breakStart)) /
                                        2,
                                    ) +
                                    ' ч'
                                  : a === 'available'
                                    ? 'Без назначения'
                                    : statuses[a])
                              }
                              className={'week ' + (s ? 'work' : a)}
                              onClick={() => edit(ds[i], d.id, e)}
                            >
                              {s ? (
                                month ? (
                                  <>
                                    {brief(s.start)}
                                    <small>{brief(s.end)}</small>
                                  </>
                                ) : (
                                  <>
                                    {s.start}–{s.end}
                                    <small>
                                      {expanded
                                        ? 'Пауза ' + s.breakStart + '–' + s.breakEnd
                                        : fmt(
                                            (slot(s.end) -
                                              slot(s.start) -
                                              slot(s.breakEnd) +
                                              slot(s.breakStart)) /
                                              2,
                                          ) + ' ч'}
                                    </small>
                                  </>
                                )
                              ) : month ? (
                                { available: '—', unknown: '?', sick: 'Б', vacation: 'ОТ', off: 'В' }[a]
                              ) : a === 'available' ? (
                                'Без смены'
                              ) : (
                                statuses[a]
                              )}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
function IntervalPeople({ x, c, open, hide, go, change }) {
  const on = c.inside.filter((s) => !(s.breakStart <= c.start && c.start < s.breakEnd));
  return (
    <aside className="intervalPeople" aria-label="Состав интервала">
      <header>
        <h3>
          {c.start}–{c.end}
        </h3>
        <button className="icon" aria-label="Закрыть интервал" onClick={hide}>
          <X />
        </button>
      </header>
      <div>
        Нужно {fmt(c.required)} · на линии {on.length}
      </div>
      <strong className={c.deficit ? 'bad' : ''}>
        {c.deficit
          ? 'Не хватает ' + c.deficit + ' чел.'
          : c.surplus
            ? 'Избыток ' + c.surplus + ' чел.'
            : 'Потребность закрыта'}
      </strong>
      <div className="peopleRows">
        {[
          [c.breaks, 'Перерыв'],
          [on, 'На линии'],
        ].map(([list, label]) => (
          <section key={label}>
            <h4>
              {label} · {list.length}
            </h4>
            {list.map((s) => {
              const e = x.employees.find((e) => e.id === s.employeeId);
              return (
                <button key={e.id} onClick={() => open('shift', e)} aria-label={'Изменить смену · ' + e.name}>
                  <span>
                    {e.name}
                    <small>
                      {label === 'Перерыв' ? s.breakStart + '–' + s.breakEnd : s.start + '–' + s.end}
                    </small>
                  </span>
                  <PencilLine />
                </button>
              );
            })}
          </section>
        ))}
      </div>
      <div className="flex wrap">
        <button onClick={() => go(c)}>Открыть график дня</button>
        <button onClick={() => change(c)}>Изменить нагрузку</button>
        <button className="plain" onClick={() => open('slot', c)}>
          Расчёт и отсутствия
        </button>
      </div>
    </aside>
  );
}
export function Analytics({ x, v, r, date, dep, open, go, change }) {
  const [selected, pick] = useState(null);
  const current = v.list.find((c) => c.start === selected);
  const chartRef = React.useRef(null);
  function choose(c) {
    pick(c.start);
    requestAnimationFrame(() => {
      const wrap = chartRef.current;
      if (!wrap) return;
      const rect = wrap.getBoundingClientRect();
      if (rect.top < 65 || rect.bottom > window.innerHeight) wrap.scrollIntoView({ block: 'start' });
      wrap.querySelector('[aria-pressed=true]')?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
    });
  }

  const [all, setAll] = useState(false);
  const [onlyLoss, filterLoss] = useState(false);
  const rows = v.list.filter((c) => !onlyLoss || c.deficit > 0);
  const list = all ? r?.coverage || [] : v.coverage;
  const max = Math.max(1, ...v.list.flatMap((t) => [t.required || 0, t.onLine]));
  const needed = list.reduce((s, c) => s + c.required, 0),
    loss = list.reduce((s, c) => s + c.deficit, 0);
  const peak = all
    ? r?.summary.peakRequired
    : v.coverage.length
      ? Math.max(...v.coverage.map((c) => c.required))
      : null;
  return (
    <section className="board pad analytics">
      <div className="toolbar">
        <h2>Покрытие нагрузки</h2>
        <label className="check">
          <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />
          Итоги по всему расчёту
        </label>
      </div>
      <p>
        {all
          ? 'Сумма по рассчитанным датам и отделам · ' +
            x.horizons.length +
            ' сочетаний. График ниже — выбранный день.'
          : 'Итоги за выбранный день по отделу. Потребность зависит от прогноза, число на линии учитывает перерывы.'}
      </p>
      <div className="metrics">
        {[
          ['Пик потребности', fmt(peak)],
          ['Пиковая нехватка', fmt(all ? r?.summary.peakDeficit : v.peak)],
          ['Покрытие', !list.length ? '—' : pct(needed ? (100 * (needed - loss)) / needed : null)],
          ['Дефицит, чел.·ч', list.length ? fmt(loss / 2) : '—'],
        ].map(([label, val]) => (
          <div key={label} className="metric">
            {label}
            <b>{val}</b>
          </div>
        ))}
      </div>
      <h3>
        {dateStr(date)} · {x.departments.find((d) => d.id === dep)?.name}
      </h3>
      <p>Столбцы — на линии. Синие отметки — потребность. Оранжевым выделена нехватка.</p>
      <div ref={chartRef} className={'analysisSplit ' + (current ? 'inspecting' : '')}>
        <div className="scroller">
          <div style={{ minWidth: Math.max(390, v.list.length * 26) }}>
            <div className="graph">
              {v.list.map((c) => (
                <button
                  key={c.start}
                  aria-pressed={selected === c.start}
                  aria-label={c.start + ' · на линии ' + c.onLine + ' из ' + c.required}
                  title={c.start + ' · ' + c.onLine + ' / ' + fmt(c.required)}
                  onClick={() => choose(c)}
                >
                  <i
                    style={{ height: (130 * c.onLine) / max, background: c.deficit ? '#eb8059' : '#8bd5b9' }}
                  />
                  {c.required != null && <em style={{ bottom: (130 * c.required) / max + 25 }} />}
                  <span>{c.start.endsWith(':00') ? c.start : ''}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
        {current && (
          <IntervalPeople c={current} x={x} open={open} hide={() => pick(null)} go={go} change={change} />
        )}
      </div>
      <div className="toolbar">
        <h3>Интервалы · {rows.length}</h3>
        <label className="check">
          <input type="checkbox" checked={onlyLoss} onChange={(e) => filterLoss(e.target.checked)} />
          Только дефицит
        </label>
      </div>
      <div className="scroller">
        <table>
          <thead>
            <tr>
              {['Начало', 'Нужно', 'Назначено', 'Перерыв', 'На линии', 'Дефицит', 'Избыток', 'Баланс'].map(
                (h) => (
                  <th key={h}>{h}</th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {!rows.length && (
              <tr>
                <td colSpan="8">Нагрузка покрыта во всех интервалах.</td>
              </tr>
            )}
            {rows.map((c) => (
              <tr key={c.start} aria-selected={selected === c.start} className={c.deficit ? 'negative' : ''}>
                <td>
                  <button className="plain" onClick={() => choose(c)}>
                    {c.start}
                  </button>
                </td>
                <td>{fmt(c.required)}</td>
                <td>{c.inside.length}</td>
                <td>{c.breaks.length}</td>
                <td>{c.onLine}</td>
                <td>{fmt(c.deficit)}</td>
                <td>{fmt(c.surplus)}</td>
                <td>{signed(c.gap)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
export function Compare({ r, base, date, dep, x }) {
  const now = selectionSummary(r, date, dep),
    initial = selectionSummary(base, date, dep);
  const fields = [
    ['coveragePct', 'Покрытие, %'],
    ['deficitHours', 'Дефицит, чел.·ч'],
    ['surplusHours', 'Избыток, чел.·ч'],
    ['peakDeficit', 'Пик нехватки'],
  ];
  return (
    <>
      <p>
        {dateStr(date)} · {x.departments.find((d) => d.id === dep)?.name} ·{' '}
        {new Date(base.createdAt).toLocaleTimeString('ru-RU')} →{' '}
        {new Date(r.createdAt).toLocaleTimeString('ru-RU')}
      </p>
      <div className="scroller">
        <table>
          <thead>
            <tr>
              <th>Показатель</th>
              <th>База</th>
              <th>Сейчас</th>
              <th>Разница</th>
            </tr>
          </thead>
          <tbody>
            {fields.map(([k, n]) => (
              <tr key={k}>
                <td>{n}</td>
                <td>{fmt(initial[k])}</td>
                <td>{fmt(now[k])}</td>
                <td>
                  {now[k] == null || initial[k] == null
                    ? '—'
                    : signed(now[k] - initial[k]) + (k === 'coveragePct' ? ' п.п.' : '')}
                </td>
              </tr>
            ))}
            <tr>
              <td>AHT, сек.</td>
              <td>{base.parameters.ahtSeconds}</td>
              <td>{r.parameters.ahtSeconds}</td>
              <td>{signed(r.parameters.ahtSeconds - base.parameters.ahtSeconds)}</td>
            </tr>
            <tr>
              <td>Занятость</td>
              <td>{pct(100 * base.parameters.occupancy)}</td>
              <td>{pct(100 * r.parameters.occupancy)}</td>
              <td>{signed((r.parameters.occupancy - base.parameters.occupancy) * 100)} п.п.</td>
            </tr>
          </tbody>
        </table>
      </div>
    </>
  );
}
