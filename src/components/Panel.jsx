// The panel with the two tabs. Under "Walking reach": what was reached in 5, 10 and 15 minutes, and how it was counted.
import PeoplePanel from './PeoplePanel.jsx'
import { BAND_M, SNAP_M, WALK_M_PER_MIN } from '../lib/reach.js'
import { REACH_SHADES } from '../lib/palette.js'

const fmt = (n) => n.toLocaleString('en-US')

const TABS = [
  { key: 'reach', label: 'Walking reach' },
  { key: 'people', label: 'People in the city' },
]

export default function Panel({ tab, onTab, loading, error, reach, onClear, onStory, ...people }) {
  return (
    <aside className="panel">
      <div className="switch tabs" role="group" aria-label="View">
        {TABS.map((t) => (
          <button key={t.key} type="button" aria-pressed={t.key === tab} onClick={() => onTab(t.key)}>
            {t.label}
          </button>
        ))}
      </div>
      <button type="button" className="link back" onClick={onStory}>
        ← One night with the watchman
      </button>
      {loading && <p className="note">Loading the city kit…</p>}
      {error && <p className="error">The city kit didn't load ({error}).</p>}
      {tab === 'reach' ? <ReachPanel reach={reach} onClear={onClear} /> : !loading && !error && <PeoplePanel {...people} />}
      <p className="hint">Drag to orbit · right-drag or shift-drag to pan · scroll to zoom</p>
    </aside>
  )
}

function ReachPanel({ reach, onClear }) {
  return (
    <>
      <p className="lead">Click on the ground or a building to see how far you can walk in 5, 10 and 15 minutes.</p>

      {reach && !reach.ok && (
        <p className="warning">
          No walkable street within {SNAP_M} m of this point: the nearest one is {fmt(Math.round(reach.nearestDistance))} m
          away. Click closer to a street.
        </p>
      )}

      {reach?.ok && (
        <>
          <p className="note">
            Start: the street node {fmt(Math.round(reach.start.distance))} m from your click.{' '}
            <button type="button" className="link" onClick={onClear}>
              Clear
            </button>
          </p>
          <table className="results">
            <thead>
              <tr>
                <th>Walk</th>
                <th>Buildings</th>
                <th>Residents</th>
                <th>Cells without a figure</th>
              </tr>
            </thead>
            <tbody>
              {reach.levels.map((level, k) => (
                <tr key={level.minutes}>
                  <td>
                    <span className="swatch" style={{ background: REACH_SHADES[k] }} />
                    {level.minutes} min
                  </td>
                  <td>{fmt(level.buildings)}</td>
                  <td>≈ {fmt(level.census.residents)}</td>
                  <td>{level.census.withoutFigure}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="small">Each row counts everything within that time, so 10 min includes 5 min.</p>
        </>
      )}

      <h2>How it is counted</h2>
      <ul className="method">
        <li>
          Walking speed is 4.8 km/h, or {WALK_M_PER_MIN} m per minute, along the footpath network. The walk starts at the
          street node nearest to your click, if a walkable street is within {SNAP_M} m; the few metres to that node aren't
          counted.
        </li>
        <li>
          Each area is every street you can reach in that time, including the part of the last street you can still walk
          into, with a band of {BAND_M} m on each side, joined into one shape. A building is reached if its footprint
          touches the area.
        </li>
        <li>
          Residents come from the Zensus 2022 grid of 100 m cells. For each cell that overlaps the area we take its
          residents times the share of the cell's area that lies inside, add these up and round to the nearest 10.
        </li>
        <li>
          Some cells have no published resident count. They are not zero: they are left out of the sum, and the table says
          how many of them overlap each area.
        </li>
      </ul>
    </>
  )
}
