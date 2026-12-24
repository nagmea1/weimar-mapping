// Keeps the drawn watchman at his place on the map, and shows the ripple of his bell.
import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'

const BELL_ORDER = 18
const BELL_S = 4
const BELL_M = 1500

export default function WatchmanLayer({ figure, bell, overlay }) {
  const invalidate = useThree((s) => s.invalidate)
  useEffect(() => invalidate(), [figure, bell, invalidate])
  return (
    <>
      {figure && <Anchor at={figure.at} overlay={overlay} />}
      {bell && <Ripple key={bell.id} />}
    </>
  )
}

// Moves the HTML figure to where his place is on screen.
function Anchor({ at, overlay }) {
  const point = useMemo(() => new THREE.Vector3(), [])
  useFrame(({ camera, size }) => {
    const el = overlay.current
    if (!el) return
    point.set(at[0], 0, -at[1]).project(camera)
    const x = ((point.x + 1) / 2) * size.width
    const y = ((1 - point.y) / 2) * size.height
    el.style.visibility = point.z < 1 ? 'visible' : 'hidden'
    el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`
    el.dataset.side = x > size.width * 0.62 ? 'left' : 'right'
  })
  return null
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
    <mesh ref={mesh} position={[0, 1, 0]} rotation-x={-Math.PI / 2} renderOrder={BELL_ORDER}>
      <ringGeometry args={[0.95, 1, 128]} />
      <meshBasicMaterial color="#f0a93a" transparent depthTest={false} depthWrite={false} />
    </mesh>
  )
}
