// The night watchman's log: what he noticed, what he did and why.
import { CAN_THINK } from '../lib/useWatchman.js'
import { LAMPS } from '../lib/watchman.js'

const hh = (h) => `${String(h).padStart(2, '0')}:00`
const DID = {
  light_lamp: (place) => `Left a lamp at ${place}, until morning.`,
  complain: (place) => `Complained at ${place}.`,
  ring_bell: () => 'Rang his bell over the city.',
  do_nothing: () => 'Did nothing.',
}
const seen = ({ name, walks }) => `${name} (${walks < 10 ? 'under 10' : `≈ ${Math.round(walks / 10) * 10}`} walks per hour)`

export default function WatchmanLog({ state }) {
  return (
    <>
      <h2>Night watchman</h2>
      {!CAN_THINK ? (
        <p className="note">
          The night watchman only thinks on localhost, on the laptop of the person who made this page. Here he is asleep.
        </p>
      ) : (
        <>
          <p className="small">
            Old, grumpy and caring, with {LAMPS} lamps a night. He looks at the modelled crowd, not at real people, and Claude decides what he does.
            {state?.thinking && ' He is thinking…'}
          </p>
          {state?.error && <p className="warning">He couldn't think: {state.error}. He tries again in 2 minutes.</p>}
          {!state?.log.length && !state?.error && <p className="note">Nothing in his log yet.</p>}
          <ol className="watch-log">
            {state?.log.map((e) => (
              <li key={e.id}>
                <strong>
                  {hh(e.hour)} · {DID[e.action](e.place)}
                </strong>
                <span>“{e.reason}”</span>
                <span className="small">
                  Noticed: busiest {seen(e.busiest[0])}; emptiest {seen(e.emptiest[0])}.
                </span>
              </li>
            ))}
          </ol>
        </>
      )}
    </>
  )
}
