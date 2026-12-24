// What the night watchman leaves on the map: warm lamps, a speech bubble and the ripple of his bell.
import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { INK } from '../lib/palette.js'

const ORDER = { lamp: 17, bell: 18, bubble: 21 }
const LAMP_M = 130 // width of the glow on the map...
const LAMP_MIN_PX = 64 // ...but never smaller than this on screen
const BUBBLE_PX = 210
const BELL_S = 4
const BELL_M = 1500

export default function WatchmanLayer({ lamps, bubble, bell }) {
  const invalidate = useThree((s) => s.invalidate)
  const glow = useMemo(() => texture(128, 128, drawGlow), [])
  useEffect(() => () => glow.dispose(), [glow])
  useEffect(() => invalidate(), [lamps, bubble, bell, invalidate])
  return (
    <>
      {lamps.map((l) => (
        <Sign key={l.name} at={l.at} map={glow} order={ORDER.lamp} width={(px) => Math.max(LAMP_M, LAMP_MIN_PX * px)} />
      ))}
      {bubble && <Bubble key={bubble.id} at={bubble.at} text={bubble.text} />}
      {bell && <Ripple key={bell.id} />}
    </>
  )
}

function texture(width, height, draw) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  draw(canvas.getContext('2d'), width, height)
  const t = new THREE.CanvasTexture(canvas)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

function drawGlow(g, w) {
  const r = w / 2
  const light = g.createRadialGradient(r, r, 0, r, r, r)
  light.addColorStop(0, 'rgba(255, 250, 225, 1)')
  light.addColorStop(0.12, 'rgba(255, 214, 110, 1)')
  light.addColorStop(0.35, 'rgba(255, 170, 40, 0.55)')
  light.addColorStop(1, 'rgba(255, 150, 20, 0)')
  g.fillStyle = light
  g.fillRect(0, 0, w, w)
}

// A picture that always faces you. `width` gets the metres one screen pixel covers there.
function Sign({ at, map, order, width, ratio = 1, anchor = 0.5 }) {
  const ref = useRef()
  useFrame(({ camera, size }) => {
    const d = camera.position.distanceTo(ref.current.position)
    const w = width((2 * d * Math.tan((camera.fov * Math.PI) / 360)) / size.height)
    ref.current.scale.set(w, w * ratio, 1)
  })
  return (
    <sprite ref={ref} position={[at[0], 20, -at[1]]} center={[0.5, anchor]} renderOrder={order}>
      <spriteMaterial map={map} depthTest={false} depthWrite={false} />
    </sprite>
  )
}

function Bubble({ at, text }) {
  const { map, ratio } = useMemo(() => {
    const k = 3 // sharp on fine screens
    const font = `500 ${13 * k}px system-ui, sans-serif`
    const measure = document.createElement('canvas').getContext('2d')
    measure.font = font
    const lines = ['']
    for (const word of text.split(/\s+/)) {
      const longer = `${lines.at(-1)} ${word}`.trim()
      if (lines.at(-1) && measure.measureText(longer).width > (BUBBLE_PX - 28) * k) lines.push(word)
      else lines[lines.length - 1] = longer
    }
    const w = BUBBLE_PX * k
    const h = (lines.length * 18 + 32) * k
    const map = texture(w, h, (g) => {
      const bottom = h - 12 * k
      g.lineWidth = 1.5 * k
      g.strokeStyle = INK
      g.fillStyle = '#ffffff'
      g.beginPath()
      g.roundRect(k, k, w - 2 * k, bottom - k, 9 * k)
      g.fill()
      g.stroke()
      g.beginPath() // the tail, over the lower edge
      g.moveTo(w / 2 - 8 * k, bottom - k)
      g.lineTo(w / 2, h - k)
      g.lineTo(w / 2 + 8 * k, bottom - k)
      g.fill()
      g.beginPath()
      g.moveTo(w / 2 - 8 * k, bottom)
      g.lineTo(w / 2, h - k)
      g.lineTo(w / 2 + 8 * k, bottom)
      g.stroke()
      g.fillStyle = INK
      g.font = font
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      lines.forEach((line, i) => g.fillText(line, w / 2, (10 + 18 * (i + 0.5)) * k))
    })
    return { map, ratio: h / w }
  }, [text])
  useEffect(() => () => map.dispose(), [map])
  return <Sign at={at} map={map} order={ORDER.bubble} width={(px) => BUBBLE_PX * px} ratio={ratio} anchor={0} />
}

// One ring that spreads from the centre over the whole map; a still ring if motion is unwelcome.
function Ripple() {
  const mesh = useRef()
  const age = useRef(0)
  const still = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches, [])
  useFrame(({ invalidate }, delta) => {
    age.current += Math.min(delta, 0.1)
    const t = Math.min(1, age.current / BELL_S)
    mesh.current.visible = t < 1
    mesh.current.scale.setScalar(still ? BELL_M / 2 : Math.max(1, BELL_M * t))
    mesh.current.material.opacity = still ? 0.5 : 0.8 * (1 - t)
    if (t < 1) invalidate()
  })
  return (
    <mesh ref={mesh} position={[0, 1, 0]} rotation-x={-Math.PI / 2} renderOrder={ORDER.bell}>
      <ringGeometry args={[0.95, 1, 128]} />
      <meshBasicMaterial color="#c47a12" transparent depthTest={false} depthWrite={false} />
    </mesh>
  )
}
