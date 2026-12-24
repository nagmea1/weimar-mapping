// The night watchman himself, drawn as an original comic figure in four poses. He is an HTML
// overlay on the map: WatchmanLayer.jsx keeps him at his place while you move the view.
import { forwardRef } from 'react'

const INK = '#10152a'
const COAT = '#34406b'
const SKIN = '#f0b78f'
const HAIR = '#f3eee2'
const GOLD = '#e9b44c'

export default forwardRef(function WatchmanFigure({ figure, speech, large }, ref) {
  return (
    <div ref={ref} className={`watchman${large ? ' large' : ''}`} style={{ visibility: 'hidden' }}>
      {figure && (
        <>
          <Watchman key={figure.id} pose={figure.pose} />
          {speech && <p className="speech">{speech}</p>}
        </>
      )}
    </div>
  )
})

export function Watchman({ pose }) {
  return (
    <svg className={`figure ${pose}`} viewBox="0 0 160 220" role="img" aria-label={LABELS[pose]}>
      <defs>
        <radialGradient id="lantern-glow">
          <stop offset="0" stopColor="#ffdf8a" stopOpacity="0.95" />
          <stop offset="0.4" stopColor="#ffb84a" stopOpacity="0.45" />
          <stop offset="1" stopColor="#ffa52e" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="80" cy="211" rx="46" ry="6" fill="#000" opacity="0.28" />
      <g stroke={INK} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round">
        {/* boots */}
        <path d="M58 196h18v13H48q0-9 10-13zM102 196H84v13h28q0-9-10-13z" fill="#4a2f28" />
        {/* long coat */}
        <path d="M60 92C47 108 42 158 36 194q44 13 88 0c-6-36-11-86-24-102q-20-9-40 0z" fill={COAT} />
        <path d="M80 104v94" fill="none" />
        <path d="M44 148q36 9 72 0l2 11q-38 9-76 0z" fill="#6b4630" />
        <rect x="73" y="150" width="14" height="13" rx="2" fill={GOLD} />
        <g fill={GOLD} strokeWidth="2">
          <circle cx="71" cy="121" r="3.4" />
          <circle cx="89" cy="121" r="3.4" />
          <circle cx="71" cy="138" r="3.4" />
          <circle cx="89" cy="138" r="3.4" />
          <circle cx="71" cy="176" r="3.4" />
          <circle cx="89" cy="176" r="3.4" />
        </g>
        {/* scarf */}
        <path d="M56 90q24 15 48 0l3 11q-27 15-54 0z" fill="#b8433a" />
        <Head pose={pose} />
        <Arms pose={pose} />
      </g>
    </svg>
  )
}

const LABELS = {
  lamp: 'The night watchman lights a lamp',
  grumble: 'The night watchman shakes his fist and grumbles',
  bell: 'The night watchman rings his bell',
  crossed: 'The night watchman stands with his arms crossed',
}

function Head({ pose }) {
  const angry = pose === 'grumble' || pose === 'crossed'
  return (
    <g>
      <path d="M57 62q-7 18 4 26M103 62q7 18-4 26" fill={HAIR} />
      <ellipse cx="80" cy="68" rx="23" ry="24" fill={SKIN} />
      {pose === 'grumble' && <path d="M62 74h6M92 74h6" stroke="#d3604b" strokeWidth="5" />}
      {pose === 'bell' && <ellipse cx="80" cy="91" rx="6" ry="6" fill="#5a1f22" />}
      {pose === 'crossed' ? (
        <path d="M66 63h9M85 63h9" fill="none" />
      ) : (
        <g fill={INK} stroke="none">
          <circle cx="71" cy="64" r="2.9" />
          <circle cx="89" cy="64" r="2.9" />
        </g>
      )}
      <path
        d={angry ? 'M61 53l15 6M99 53l-15 6' : 'M62 57q7-6 13-2M98 57q-7-6-13-2'}
        fill="none"
        stroke={HAIR}
        strokeWidth="6"
      />
      <ellipse cx="80" cy="72" rx="7.5" ry="6.5" fill="#e58f6c" />
      {/* the big moustache */}
      <path d="M80 78c-10-6-27-4-37 11 11 4 28 4 37-4 9 8 26 8 37 4-10-15-27-17-37-11z" fill={HAIR} />
      {/* hat */}
      <path d="M57 44c-3-22 7-32 23-32s26 10 23 32q-23-9-46 0z" fill="#252d4d" />
      <path d="M57 44q23-9 46 0l1-8q-24-9-48 0z" fill="#b8433a" />
      <path d="M38 50q42-22 84 0 4 8-6 7-36-15-72 0-10 1-6-7z" fill="#252d4d" />
    </g>
  )
}

const Sleeve = ({ d }) => (
  <>
    <path d={d} fill="none" strokeWidth="21" />
    <path d={d} fill="none" stroke={COAT} strokeWidth="15" />
  </>
)
const Hand = ({ x, y }) => <circle cx={x} cy={y} r="8" fill={SKIN} />

function Lantern({ x, y }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <circle className="glow" cy="19" r="34" fill="url(#lantern-glow)" stroke="none" />
      <path d="M-7 8q7-13 14 0" fill="none" />
      <path d="M-11 13L-6 7H6l5 6z" fill="#3a3f55" />
      <rect x="-9" y="13" width="18" height="18" fill="#ffd977" />
      <path d="M0 17q6 7 0 11-6-4 0-11z" fill="#ff8f2a" stroke="none" />
      <path d="M-11 31h22v5h-22z" fill="#3a3f55" />
    </g>
  )
}

function Arms({ pose }) {
  if (pose === 'crossed') {
    return (
      <g>
        <Lantern x={136} y={170} />
        <Sleeve d="M103 103q14 22-2 27l-34 3" />
        <Sleeve d="M57 103q-14 22 2 29l34-10" />
        <Hand x={62} y={133} />
        <Hand x={98} y={120} />
      </g>
    )
  }
  return (
    <g>
      <Sleeve d="M58 103q-20 14-24 36" />
      <Lantern x={33} y={148} />
      <Hand x={33} y={148} />
      {pose === 'lamp' && (
        <g>
          <circle className="glow" cx="140" cy="16" r="30" fill="url(#lantern-glow)" stroke="none" />
          <path d="M124 104L139 24" fill="none" strokeWidth="8" />
          <path d="M124 104L139 24" fill="none" stroke="#a9744a" strokeWidth="3" />
          <path d="M140 4q11 13 0 20-11-7 0-20z" fill="#ffb03a" />
          <Sleeve d="M102 103q22 4 27-20" />
          <Hand x={129} y={76} />
        </g>
      )}
      {pose === 'grumble' && (
        <g>
          <path d="M126 22q9-9 15 0t-8 10q-13-2-9-15t21-7" fill="none" stroke="#fff3d0" strokeWidth="6" />
          <path d="M126 22q9-9 15 0t-8 10q-13-2-9-15t21-7" fill="none" />
          <g className="shake">
            <Sleeve d="M102 103q30 6 28-26" />
            <path d="M120 66q0-9 9-9h6q8 0 8 9v5q0 9-9 9h-6q-8 0-8-9z" fill={SKIN} />
            <path d="M127 58v9M134 58v9" fill="none" strokeWidth="2" />
          </g>
        </g>
      )}
      {pose === 'bell' && (
        <g>
          <path d="M108 14q-7 9-2 20M150 10q9 10 4 24M99 9q-10 14-3 30" fill="none" stroke="#fff3d0" />
          <g className="ring">
            <path d="M129 46V34" fill="none" strokeWidth="7" />
            <path d="M129 6c-10 0-9 14-16 23h32c-7-9-6-23-16-23z" fill={GOLD} />
            <circle cx="129" cy="33" r="4" fill="#8a5a1c" />
          </g>
          <Sleeve d="M102 103q28 0 27-44" />
          <Hand x={129} y={50} />
        </g>
      )}
    </g>
  )
}
