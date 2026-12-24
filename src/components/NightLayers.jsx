// Extras for the kind of night: coloured lights at the squares for the festival, falling
// snow, and the mark on the place the watchman guards. All of them are illustrative.
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { seeded } from '../lib/greenery.js'
import { glowTexture, useDispose } from './Scenery.jsx'

const ORDER = { pool: 8, solid: 10, snow: 15, guard: 19 }
const BULBS = ['#ff6b5e', '#ffd24a', '#5fd0a5', '#6fa8ff', '#ff9ad1']
const POST_M = 24 // the string of lights hangs between points this far apart
const BULB_M = 6

export function FestivalLights({ plots }) {
  const bulbs = useMemo(
    () =>
      plots
        .filter((p) => p.landuse === 'square')
        .flatMap(({ rings: [ring] }) => {
          const list = []
          let along = 0
          ring.forEach(([ax, ay], i) => {
            const [bx, by] = ring[(i + 1) % ring.length]
            const length = Math.hypot(bx - ax, by - ay)
            for (let s = (BULB_M - (along % BULB_M)) % BULB_M; s < length; s += BULB_M) {
              const sag = Math.sin((((along + s) % POST_M) / POST_M) * Math.PI)
              list.push([ax + ((bx - ax) * s) / length, 11 - 3 * sag, ay + ((by - ay) * s) / length])
            }
            along += length
          })
          return list
        }),
    [plots],
  )
  const [ball, disc, bright, pool] = useMemo(
    () => [
      new THREE.IcosahedronGeometry(1.35, 0),
      new THREE.PlaneGeometry(22, 22).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial(),
      new THREE.MeshBasicMaterial({ map: glowTexture(), transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false }),
    ],
    [],
  )
  useDispose(ball, disc, bright, pool, pool.map)
  const balls = useRef()
  const pools = useRef()
  const invalidate = useThree((s) => s.invalidate)
  useLayoutEffect(() => {
    const m = new THREE.Matrix4()
    const c = new THREE.Color()
    bulbs.forEach(([x, h, y], i) => {
      c.set(BULBS[i % BULBS.length])
      balls.current.setMatrixAt(i, m.makeTranslation(x, h, -y))
      pools.current.setMatrixAt(i, m.makeTranslation(x, 0, -y))
      balls.current.setColorAt(i, c)
      pools.current.setColorAt(i, c)
    })
    for (const mesh of [balls.current, pools.current]) mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true
    invalidate()
  }, [bulbs, invalidate])
  return (
    <>
      <instancedMesh ref={pools} args={[disc, pool, bulbs.length]} frustumCulled={false} renderOrder={ORDER.pool} />
      <instancedMesh ref={balls} args={[ball, bright, bulbs.length]} frustumCulled={false} renderOrder={ORDER.solid} />
    </>
  )
}

const FLAKES = 3500
const BOX = [900, 420, 900] // the flakes fill a box around the camera, over and over

export function Snowfall() {
  const still = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches, [])
  const [geometry, material] = useMemo(() => {
    const random = seeded(24)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: FLAKES * 3 }, random), 3))
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uTime: { value: 0 }, uScale: { value: 1 } },
      vertexShader: `
        uniform float uTime, uScale;
        void main() {
          vec3 box = vec3(${BOX.map((v) => v.toFixed(1)).join(', ')});
          vec3 p = position * box;
          p.y -= uTime * (14.0 + 12.0 * position.x);
          p.x += 9.0 * sin(uTime * 0.6 + position.z * 40.0);
          p = mod(p - cameraPosition, box) - box * 0.5 + cameraPosition;
          vec4 view = viewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * view;
          gl_PointSize = uScale * clamp(700.0 / -view.z, 1.6, 7.0);
        }`,
      fragmentShader: `
        void main() {
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          gl_FragColor = vec4(1.0, 1.0, 1.0, 0.85 * smoothstep(0.5, 0.2, d));
        }`,
    })
    return [g, m]
  }, [])
  useDispose(geometry, material)
  useFrame(({ invalidate, gl }, delta) => {
    material.uniforms.uTime.value += Math.min(delta, 0.1)
    material.uniforms.uScale.value = gl.getPixelRatio()
    invalidate()
  })
  if (still) return null
  return <points geometry={geometry} material={material} frustumCulled={false} renderOrder={ORDER.snow} />
}

// A lantern in a round badge: this place is guarded for the rest of the session.
export function GuardMark({ at }) {
  const map = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 144
    const g = canvas.getContext('2d')
    g.lineWidth = 7
    g.strokeStyle = '#10152a'
    g.fillStyle = '#ffd977'
    g.beginPath()
    g.arc(72, 72, 64, 0, 2 * Math.PI)
    g.fill()
    g.stroke()
    g.lineJoin = 'round'
    g.beginPath()
    g.arc(72, 42, 14, Math.PI, 0)
    g.stroke()
    g.fillStyle = '#fffdf6'
    g.fillRect(50, 58, 44, 44)
    g.strokeRect(50, 58, 44, 44)
    g.fillStyle = '#10152a'
    g.fillRect(43, 46, 58, 12)
    g.fillRect(43, 102, 58, 12)
    g.fillStyle = '#ff8f2a'
    g.beginPath()
    g.ellipse(72, 82, 9, 15, 0, 0, 2 * Math.PI)
    g.fill()
    const t = new THREE.CanvasTexture(canvas)
    t.colorSpace = THREE.SRGBColorSpace
    return t
  }, [])
  useEffect(() => () => map.dispose(), [map])
  const ref = useRef()
  useFrame(({ camera, size }) => {
    const d = camera.position.distanceTo(ref.current.position)
    ref.current.scale.setScalar((38 * 2 * d * Math.tan((camera.fov * Math.PI) / 360)) / size.height)
  })
  return (
    <sprite ref={ref} position={[at[0], 12, -at[1]]} renderOrder={ORDER.guard}>
      <spriteMaterial map={map} depthTest={false} depthWrite={false} />
    </sprite>
  )
}
