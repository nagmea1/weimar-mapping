// The night watchman's log: what he noticed, what he did and why.
import { CAN_THINK } from '../lib/useWatchman.js'
import { about, LAMPS } from '../lib/watchman.js'

const hh = (h) => `${String(h).padStart(2, '0')}:00`
export const DID = {
  light_lamp: (place) => `Left a lamp at ${place}, until morning.`,
  complain: (place) => `Complained at ${place}.`,
  ring_bell: () => 'Rang his bell over the city.',
  do_nothing: () => 'Did nothing.',
}
const seen = ({ name, walks }) => `${name} (${walks < 10 ? '' : '≈ '}${about(walks)} walks per hour)`

export default function WatchmanLog({ state, guarded }) {
  return (
    <>
      <h2>Night watchman</h2>
      {guarded && <p className="note">Since your night together he guards {guarded.name}.</p>}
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
            {state?.log.map((e) => {
              const here = [...e.busiest.slice(1), ...e.emptiest.slice(1)].find((p) => p.name === e.place)
              return (
                <li key={e.id}>
                  <strong>
                    {hh(e.hour)} · {DID[e.action](e.place)}
                  </strong>
                  <span>“{e.reason}”</span>
                  <span className="small">
                    Noticed: busiest {seen(e.busiest[0])}; emptiest {seen(e.emptiest[0])}
                    {here && `; where he stood ${seen(here)}`}.
                  </span>
                </li>
              )
            })}
          </ol>
        </>
      )}
    </>
  )
}
