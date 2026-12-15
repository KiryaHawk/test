import React, { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { fmt, clock, slot, slots, dateStr, daysFor, match, dayView, who, statuses, pct } from './model.js';
const signed = (n) => (n == null ? '—' : (n > 0 ? '+' : '') + fmt(n));
export function Calendar({ mode, date, dep, x, result, go, edit }) {
  const ds = daysFor(date, mode).filter((d) => mode !== 'Месяц' || d.slice(0, 7) === date.slice(0, 7));
  const [all, setAll] = useState(false);
  const departments = x.departments.filter((d) => all || d.id === dep);
  return (
    <section className="board">
      <div className="toolbar">
        <h2>
          {mode === 'Месяц'
            ? dateStr(date, { month: 'long', year: 'numeric' })
            : 'Неделя с ' + dateStr(ds[0])}
        </h2>
        <label className="check">
          <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />
          Все отделы
        </label>
      </div>
      <div className="legend">
        <span>Р · Смена</span>
        <span>Перерыв</span>
        <span>Дефицит</span>
        <span>В · Выходной</span>
        <span>ОТ · Отпуск</span>
        <span>Б · Больничный</span>
        <span>? · Нет данных</span>
      </div>
      <div className="scroller gridscroll">
        <table className="matrix">
          <thead>
            <tr>
              <th>Сотрудники</th>
              {ds.map((d) => (
                <th key={d} className={date === d ? 'focus' : ''}>
                  <button onClick={() => go(d)}>
                    <span>{dateStr(d, { weekday: 'short' })}</span>
                    <b>
                      {d.slice(8)}.{d.slice(5, 7)}
                    </b>
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {departments.map((d) => {
              const days = ds.map((dt) => dayView(x, result, dt, d.id));
              return (
                <React.Fragment key={d.id}>
                  <tr className="depRow">
                    <td>
                      {d.name}
                      <small>Выходы / норма</small>
                    </td>
                    {days.map((v, i) => (
                      <td key={ds[i]}>
                        <button onClick={() => go(ds[i], d.id)} className={v.delta < 0 ? 'negative' : ''}>
                          {v.scheduled} / {fmt(v.norm)} {v.delta != null && '(' + signed(v.delta) + ')'}
                          {v.missing > 0 && <small>Нет данных · {v.missing}</small>}
                        </button>
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td>
                      Баланс на линии<small>Нехватка / избыток, ч</small>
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
                              <b style={{ color: '#175cbb' }}>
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
                  {days[0].people.map((e) => (
                    <tr key={e.id}>
                      <td title={e.name}>
                        <span className="staffIcon">{e.name.slice(0, 1)}</span>
                        {e.name}
                      </td>
                      {days.map((v, i) => {
                        const s = v.shifts.find((s) => s.employeeId === e.id),
                          a = v.avail.get(e.id)?.status || 'unknown';
                        return (
                          <td key={ds[i]}>
                            <button
                              title={e.name + ' · ' + ds[i] + ' · ' + statuses[a]}
                              className={'week ' + (s ? 'work' : a)}
                              onClick={() => edit(ds[i], d.id, e)}
                            >
                              {s ? (
                                <>
                                  {s.start}–{s.end}
                                  <small>
                                    {fmt(
                                      (slot(s.end) - slot(s.start) - slot(s.breakEnd) + slot(s.breakStart)) /
                                        2,
                                    )}{' '}
                                    ч
                                  </small>
                                </>
                              ) : (
                                <>
                                  {{ available: '—', unknown: '?', sick: 'Б', vacation: 'ОТ', off: 'В' }[a]}
                                  <small>{a === 'available' ? 'Не назначен' : statuses[a]}</small>
                                </>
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
export function Analytics({ x, v, r, base, date, dep, open }) {
  const [all, setAll] = useState(false);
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
      <p>Столбцы — на линии. Синяя линия — потребность. Красные интервалы требуют внимания.</p>
      <div className="scroller">
        <div style={{ minWidth: Math.max(480, v.list.length * 36) }}>
          <div className="graph">
            {v.list.map((c) => (
              <button
                key={c.start}
                title={c.start + ' · ' + c.onLine + ' / ' + fmt(c.required)}
                onClick={() => open('slot', c)}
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
            {v.list.map((c) => (
              <tr key={c.start} className={c.deficit ? 'negative' : ''}>
                <td>
                  <button className="plain" onClick={() => open('slot', c)}>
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
export function Compare({ r, base }) {
  const fields = [
    ['coveragePct', 'Покрытие, %'],
    ['deficitHours', 'Дефицит, чел.·ч'],
    ['surplusHours', 'Избыток, чел.·ч'],
    ['peakDeficit', 'Пик нехватки'],
  ];
  return (
    <>
      <p>
        Все рассчитанные периоды · {new Date(base.createdAt).toLocaleTimeString('ru-RU')} →{' '}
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
                <td>{fmt(base.summary[k])}</td>
                <td>{fmt(r.summary[k])}</td>
                <td>
                  {r.summary[k] == null || base.summary[k] == null
                    ? '—'
                    : signed(r.summary[k] - base.summary[k]) + (k === 'coveragePct' ? ' п.п.' : '')}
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
