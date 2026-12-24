// The screens of "One night with the watchman": opening, choice, five scene cards and the letter.
import { useState } from 'react'
import { Watchman } from './WatchmanFigure.jsx'
import { DID } from './WatchmanLog.jsx'
import { CAN_THINK } from '../lib/useWatchman.js'
import { SCENES } from '../lib/story.js'
import { about, LAMPS } from '../lib/watchman.js'

const hh = (h) => `${String(Math.floor(h) % 24).padStart(2, '0')}:00`
const NIGHTS = [
  { key: 'quiet', name: 'Quiet night', text: 'Nothing special. He walks his round, as he has for forty years.' },
  { key: 'festival', name: 'Festival night', text: 'Coloured lights at the squares. He has been irritable since supper.' },
  { key: 'snow', name: 'First snow', text: 'The roofs turn white. It makes him gentle, and he worries sooner.' },
]

export default function Story({ state, night, ready, onBegin, onChoose, onRetry, onExplore }) {
  const [reading, setReading] = useState(false) // his letter, opened again from the title
  const { phase } = state
  const explore = (
    <button type="button" className="button plain" onClick={onExplore}>
      Explore the data
    </button>
  )

  if (night && (phase === 'letter' || reading)) return <Letter night={night} fresh={phase === 'letter'} explore={explore} />
  if (phase === 'opening') {
    return (
      <main className="story opening">
        <div className="title-card">
          <Watchman pose="lamp" />
          <div>
            <p className="kicker">Weimar, 19:00 to 7:00</p>
            <h1>One night with the watchman</h1>
            <p>He is old and grumpy, he hates noise, and he worries about empty places. He has {LAMPS} lamps, one bell and about a minute of your time.</p>
            <div className="buttons">
              {night ? (
                <button type="button" className="button" onClick={() => setReading(true)}>
                  Read his letter
                </button>
              ) : (
                <button type="button" className="button" disabled={!CAN_THINK || !ready} onClick={onBegin}>
                  Start the night
                </button>
              )}
              {explore}
            </div>
            {!CAN_THINK && (
              <p className="asleep">
                The night watchman only thinks on localhost, on the laptop of the person who made this page. Here he is asleep, but you can
                explore the data.
              </p>
            )}
            {night && <p className="asleep">Your night is over. He guards {night.place.name} until you close this tab.</p>}
          </div>
        </div>
        <Honest />
      </main>
    )
  }
  if (phase === 'choice') {
    return (
      <main className="story opening choosing">
        <div className="choice">
          <h1>What kind of night is it?</h1>
          <div className="nights">
            {NIGHTS.map((n) => (
              <button key={n.key} type="button" onClick={() => onChoose(n.key)}>
                <NightPicture kind={n.key} />
                <strong>{n.name}</strong>
                <span>{n.text}</span>
              </button>
            ))}
          </div>
          <p>It changes his mood and the look of the map. The crowd stays the same: one modelled weekday.</p>
        </div>
        <Honest />
      </main>
    )
  }
  return (
    <main className="story running">
      <button type="button" className="leave" onClick={onExplore}>
        Explore the data
      </button>
      {phase === 'error' ? (
        <section className="scene-card" role="alert">
          <h2>He lost his thread</h2>
          <p>He couldn't think: {state.error}.</p>
          <div className="buttons">
            <button type="button" className="button" onClick={onRetry}>
              Try again
            </button>
            {explore}
          </div>
        </section>
      ) : (
        <div aria-live="polite">{state.entry ? <SceneCard key={state.entry.id} entry={state.entry} scene={state.scene} /> : <OnHisWay state={state} />}</div>
      )}
    </main>
  )
}

const Honest = () => (
  <p className="honest">
    The crowd is <strong>modelled, not measured</strong>. Trees, street lamps and lit windows are illustrative, not real positions.
  </p>
)

function OnHisWay({ state }) {
  const text = { waiting: 'He puts on his hat and looks over the city…', travel: 'He walks on…', dawn: 'It gets light. He writes a letter…' }[state.phase]
  return text ? <p className="on-his-way">{text}</p> : null
}

function SceneCard({ entry, scene }) {
  const { hour, action, place, speech, reason, busiest, emptiest, lampsLeft } = entry
  // the place he chose, if it isn't already named as the busiest or emptiest
  const here = [...busiest.slice(1), ...emptiest.slice(1)].find((p) => p.name === place)
  return (
    <section className="scene-card">
      <header>
        <span className="scene-clock">{hh(hour)}</span>
        <span className="steps" role="img" aria-label={`Scene ${scene + 1} of ${SCENES.length}`}>
          {SCENES.map((_, i) => (
            <i key={i} className={i <= scene ? 'done' : undefined} />
          ))}
        </span>
      </header>
      <h2>{DID[action](place)}</h2>
      {speech && <blockquote>“{speech}”</blockquote>}
      <dl>
        <dt>Why</dt>
        <dd>{reason}</dd>
        <dt>He noticed</dt>
        <dd>
          Busiest: {busiest[0].name}, {walks(busiest[0])}. Emptiest: {emptiest[0].name}, {walks(emptiest[0])}.
          {here && ` Where he stands: ${walks(here)}.`}
        </dd>
        <dt>Lamps left</dt>
        <dd className="lamps-left" aria-label={`${lampsLeft} of ${LAMPS}`}>
          {Array.from({ length: LAMPS }, (_, i) => (
            <i key={i} className={i < lampsLeft ? 'full' : undefined} />
          ))}
          <span>
            {lampsLeft} of {LAMPS}
          </span>
        </dd>
      </dl>
      <p className="small">Walks per hour are modelled, not measured.</p>
    </section>
  )
}
const walks = (p) => `${p.walks < 10 ? '' : 'about '}${about(p.walks)} walks per hour`

function Letter({ night, fresh, explore }) {
  return (
    <main className={`story ${fresh ? 'ending' : 'opening'}`}>
      <article className="letter">
        <p className="kicker">Weimar, 7:00 in the morning</p>
        <p className="letter-text">{night.letter}</p>
        <p className="signature">The night watchman</p>
        <div className="guarded">
          <Watchman pose="crossed" />
          <p>
            From now on he guards <strong>{night.place.name}</strong>. You can't change that until you close this tab.
          </p>
        </div>
        <div className="buttons">{explore}</div>
      </article>
      <Honest />
    </main>
  )
}

// Three small pictures of the same roofs.
function NightPicture({ kind }) {
  const snow = kind === 'snow'
  const roofs = [
    [0, 92, 46, 26],
    [44, 78, 40, 24],
    [82, 96, 52, 26],
    [132, 70, 36, 30],
    [166, 88, 54, 26],
  ]
  return (
    <svg viewBox="0 0 220 140" aria-hidden="true">
      <rect width="220" height="140" fill={snow ? '#6d80ad' : kind === 'festival' ? '#2c2350' : '#16224a'} />
      {kind === 'quiet' && (
        <g>
          <circle cx="172" cy="30" r="15" fill="#ffe9ae" />
          <circle cx="179" cy="25" r="13" fill="#16224a" />
          {[[24, 22], [58, 40], [96, 18], [128, 38], [206, 48]].map(([x, y]) => (
            <circle key={x} cx={x} cy={y} r="1.6" fill="#fff" />
          ))}
        </g>
      )}
      {roofs.map(([x, y, w, r], i) => (
        <g key={x} stroke="#10152a" strokeWidth="2" strokeLinejoin="round">
          <path d={`M${x} 142V${y}h${w}v${142 - y}z`} fill={['#4d5a8c', '#5d6ba3', '#45527f'][i % 3]} />
          <path d={`M${x - 3} ${y}L${x + w / 2} ${y - r}L${x + w + 3} ${y}z`} fill={snow ? '#ffffff' : '#8a4a45'} />
          <rect x={x + w / 2 - 5} y={y + 14} width="10" height="13" fill={i % 2 ? '#2a3560' : '#ffd977'} />
        </g>
      ))}
      {kind === 'festival' && (
        <g>
          <path d="M-4 26Q54 62 110 26T224 26" fill="none" stroke="#10152a" strokeWidth="2" />
          {[[12, 35], [34, 43], [56, 44], [78, 40], [98, 31], [122, 21], [144, 12], [168, 9], [190, 13], [210, 20]].map(([x, y], i) => (
            <circle key={x} cx={x} cy={y + 3} r="5.5" fill={['#ff6b5e', '#ffd24a', '#5fd0a5', '#6fa8ff', '#ff9ad1'][i % 5]} stroke="#10152a" strokeWidth="1.5" />
          ))}
        </g>
      )}
      {snow &&
        [[14, 20], [36, 48], [60, 16], [84, 44], [110, 24], [128, 54], [150, 18], [178, 42], [202, 22], [22, 80], [70, 104], [120, 110], [158, 108], [204, 72]].map(
          ([x, y]) => <circle key={`${x} ${y}`} cx={x} cy={y} r="2.8" fill="#fff" />,
        )}
    </svg>
  )
}
