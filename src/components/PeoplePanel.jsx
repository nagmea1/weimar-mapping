// The panel for "People in the city": this part of the day, its busiest routes, the whole
// day as a table, and what the model assumes.
import WatchmanLog from './WatchmanLog.jsx'
import { DAYS, PERIODS, REASONS } from '../lib/rhythm.js'
import { WALK_M_PER_MIN } from '../lib/reach.js'

const round10 = (n) => (Math.round(n / 10) * 10).toLocaleString('en-US')
const hh = (h) => String(h).padStart(2, '0')

export default function PeoplePanel({ model, day, period, hour, watchman, guarded }) {
  if (!model) return <p className="note">Working out who walks where…</p>
  const today = model.days[day]
  const now = today.periods[period]
  const { label, from, to } = PERIODS[period]
  const main = REASONS[now.byReason.indexOf(Math.max(...now.byReason))]
  return (
    <>
      <div className="warning">
        A model, not a measurement.
        <br />
        <strong>Real data:</strong> residents (Zensus 2022), building sizes and paths; opening hours for{' '}
        {model.placeCount.withHours} of {model.placeCount.all} shops, cafés, restaurants and culture venues, of which{' '}
        {model.placeCount.used} stand in buildings the model sends people to (©{' '}
        <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>); total students in winter 2024/25:{' '}
        {model.universities.map((u, i) => (
          <span key={u.name}>
            {i > 0 && ', '}
            <a href={u.url}>{u.name}</a> {u.students.toLocaleString('en-US')}
          </span>
        ))}
        .
        <br />
        <strong>Assumptions:</strong> how many people go out, when, why and by which route. Residents are shared by building
        size. Student numbers only set how university walks split between the two; students living elsewhere are not added.
        <br />
        <strong>Illustrative:</strong> trees, street lamps and lit windows. They don't show real positions.
      </div>

      <h2>
        {label}, {hh(from)}–{hh(to)} · {DAYS.find((d) => d.key === day).label}
      </h2>
      <p className="lead">
        <strong>{now.level}.</strong> About {round10(now.walks)} walks per hour, mostly for{' '}
        {main.label.toLowerCase()}. Around {round10(today.hours[hour].people)} people are walking at the same moment at{' '}
        {hh(hour)}:00.
      </p>

      <WatchmanLog state={watchman} guarded={guarded} />

      <h2>Busiest routes</h2>
      <table className="results">
        <thead>
          <tr>
            <th>Number on the map</th>
            <th>Length</th>
            <th>Walks per hour</th>
          </tr>
        </thead>
        <tbody>
          {now.routes.map((r, i) => (
            <tr key={i}>
              <td>
                <span className="badge">{i + 1}</span>
              </td>
              <td>{round10(r.length)} m</td>
              <td>{r.walks < 10 ? 'under 10' : `≈ ${round10(r.walks)}`}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="small">For this part of the day. The data has no street names.</p>

      <h2>The whole day</h2>
      <table className="results">
        <thead>
          <tr>
            <th>Part of the day</th>
            <th>Walks per hour</th>
            <th>How busy</th>
          </tr>
        </thead>
        <tbody>
          {PERIODS.map((p, i) => (
            <tr key={p.key} className={i === period ? 'current' : undefined}>
              <td>
                {p.label}, {p.from}–{p.to}
              </td>
              <td>≈ {round10(today.periods[i].walks)}</td>
              <td>{today.periods[i].level}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="small">
        Compared with the busiest hour of the same day: Peak is 80% of it or more, Busy 50%, Moderate 20%, Quiet less.
      </p>

      <h2>How it is modelled</h2>
      <ul className="method">
        <li>
          About {round10(model.residents)} residents, from the Zensus 2022 grid, start at home. Each cell's residents are
          shared among its residential buildings by size (footprint × height). Cells without a published figure are left out (
          {model.cellsWithoutFigure} here).
        </li>
        <li>
          They walk to places with matching uses, or to parks and squares. Larger places attract more people, distant ones
          fewer. A place with opening hours attracts people only while it is open; one without is treated as always open.
          Every walk out has a walk back.
        </li>
        <li>Everyone takes the shortest path at {WALK_M_PER_MIN} m per minute. Slopes, traffic and weather are ignored.</li>
        <li>
          Only residents of this area walk. Commuters, visitors and people coming from the station are missing, so the real
          centre is probably busier.
        </li>
        <li>One dot is one person. Dots move about 20 times faster than real walking, separately from the clock.</li>
      </ul>
    </>
  )
}
