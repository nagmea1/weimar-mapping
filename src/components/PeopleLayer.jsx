// People in the city, in the 3D view: streets drawn by how much they are used, the numbered
// busiest routes, and a dot for every person out walking.
import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { pointOnEdge, sampleWalk } from '../lib/people.js'
import { CASING_NIGHT, INK, routeStyle } from '../lib/palette.js'
import { REASONS } from '../lib/rhythm.js'

const DOT_SPEED = 26 // metres per second on the map: about 20 times real walking, so you can follow it
const MAX_DOTS = 900
const FADE_S = 0.5
const ORDER = { casing: 4, routes: 5, ring: 6, dot: 7, badge: 20 }

export default function PeopleLayer({ model, uniforms, day, period, clock, playing, scrubTime }) {
  const { volume, routes } = model.days[day].periods[period]
  return (
    <>
      <Routes model={model} uniforms={uniforms} volume={volume} routes={routes} />
      {routes.map((r, i) => (
        <Badge key={i} number={i + 1} at={r.label} />
      ))}
      <Dots model={model} day={day} clock={clock} playing={playing} scrubTime={scrubTime} />
    </>
  )
}

// Flat ribbons on the ground with round ends. Quieter streets first, so busier ones lie on top.
function ribbons(net, items) {
  const position = []
  const color = []
  const night = []
  const c = new THREE.Color()
  const n = new THREE.Color()
  const corner = (x, y) => {
    position.push(x, 0, -y)
    color.push(c.r, c.g, c.b)
    night.push(n.r, n.g, n.b)
  }
  for (const { edge, width, shade, nightShade } of items) {
    c.set(shade)
    n.set(nightShade)
    const { pts } = net.edges[edge]
    const w = width / 2
    pts.forEach(([x, y], i) => {
      for (let s = 0; s < 10; s++) {
        const a = (s / 10) * 2 * Math.PI
        const b = ((s + 1) / 10) * 2 * Math.PI
        corner(x, y)
        corner(x + w * Math.cos(a), y + w * Math.sin(a))
        corner(x + w * Math.cos(b), y + w * Math.sin(b))
      }
      if (i === 0) return
      const [px, py] = pts[i - 1]
      const d = Math.hypot(x - px, y - py) || 1
      const nx = (-(y - py) / d) * w
      const ny = ((x - px) / d) * w
      corner(px - nx, py - ny)
      corner(x - nx, y - ny)
      corner(x + nx, y + ny)
      corner(px - nx, py - ny)
      corner(x + nx, y + ny)
      corner(px + nx, py + ny)
    })
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3))
  g.setAttribute('nightColor', new THREE.Float32BufferAttribute(night, 3))
  return g
}

// Fades from the day colours to the night colours with the clock.
function ribbonMaterial(uniforms) {
  const m = new THREE.MeshBasicMaterial({ vertexColors: true, depthWrite: false, side: THREE.DoubleSide })
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uLines = uniforms.uLines
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 nightColor;\nuniform float uLines;')
      .replace('#include <color_vertex>', '#include <color_vertex>\nvColor.rgb = mix(vColor.rgb, nightColor, uLines);')
  }
  return m
}

function Routes({ model, uniforms, volume, routes }) {
  const material = useMemo(() => ribbonMaterial(uniforms), [uniforms])
  useEffect(() => () => material.dispose(), [material])
  const [casing, lines] = useMemo(() => {
    const style = (k) => routeStyle(volume[k] / model.maxVolume)
    const order = [...volume.keys()].filter((k) => volume[k] >= 1).sort((a, b) => volume[a] - volume[b])
    return [
      ribbons(model.net, routes.flatMap((r) => r.edges).map((k) => ({ edge: k, width: style(k).width + 7, shade: INK, nightShade: CASING_NIGHT }))),
      ribbons(
        model.net,
        order.map((k) => ({ edge: k, width: style(k).width, shade: style(k).color, nightShade: routeStyle(volume[k] / model.maxVolume, 1).color })),
      ),
    ]
  }, [model, volume, routes])
  useEffect(
    () => () => {
      casing.dispose()
      lines.dispose()
    },
    [casing, lines],
  )
  return (
    <>
      <mesh geometry={casing} material={material} renderOrder={ORDER.casing} />
      <mesh geometry={lines} material={material} renderOrder={ORDER.routes} />
    </>
  )
}

// A numbered badge that always faces you and keeps its size on screen.
function Badge({ number, at }) {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 96
    const g = canvas.getContext('2d')
    g.beginPath()
    g.arc(48, 48, 42, 0, 2 * Math.PI)
    g.fillStyle = INK
    g.fill()
    g.lineWidth = 6
    g.strokeStyle = '#ffffff'
    g.stroke()
    g.fillStyle = '#ffffff'
    g.font = '600 52px system-ui, sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(String(number), 48, 51)
    const t = new THREE.CanvasTexture(canvas)
    t.colorSpace = THREE.SRGBColorSpace
    return t
  }, [number])
  useEffect(() => () => texture.dispose(), [texture])
  const ref = useRef()
  useFrame(({ camera, size }) => {
    // 26 pixels on screen, whatever the zoom
    const d = camera.position.distanceTo(ref.current.position)
    ref.current.scale.setScalar((26 * 2 * d * Math.tan((camera.fov * Math.PI) / 360)) / size.height)
  })
  return (
    <sprite ref={ref} position={[at[0], 25, -at[1]]} renderOrder={ORDER.badge}>
      <spriteMaterial map={texture} depthTest={false} depthWrite={false} />
    </sprite>
  )
}

// One dot per person out walking. The dots live outside React: only this loop moves them.
function Dots({ model, day, clock, playing, scrubTime }) {
  const dots = useRef(null)
  const ring = useRef(null)
  const people = useRef([])
  const invalidate = useThree((s) => s.invalidate)
  const geometry = useMemo(() => new THREE.CircleGeometry(1, 14).rotateX(-Math.PI / 2), [])
  const colors = useMemo(() => REASONS.map((r) => new THREE.Color(r.color)), [])
  const matrix = useMemo(() => new THREE.Matrix4(), [])
  useEffect(() => () => geometry.dispose(), [geometry])

  useEffect(() => {
    people.current = []
    invalidate()
  }, [model, day, invalidate])
  // while paused, moving the time or pressing play needs a fresh picture
  useEffect(() => invalidate(), [playing, scrubTime, invalidate])

  useFrame(({ camera }, delta) => {
    const dt = playing ? Math.min(delta, 0.1) : 0
    const h = Math.floor(clock.current) % 24
    const hour = model.days[day].hours[h]
    let list = people.current

    // walk on
    for (const p of list) {
      p.done += dt * DOT_SPEED
      p.fade = playing ? Math.min(1, Math.max(0, p.fade + (p.leaving ? -dt : dt) / FADE_S)) : p.leaving ? 0 : 1
    }
    const arrived = REASONS.map(() => 0)
    list = list.filter((p) => {
      if (p.done < p.length && !(p.leaving && p.fade <= 0)) return true
      if (!p.leaving) arrived[p.reason]++
      return false
    })

    // keep the number out for each reason equal to what the model says for this hour
    REASONS.forEach((_, r) => {
      const here = list.filter((p) => p.reason === r && !p.leaving)
      const target = Math.min(Math.round(hour.outside[r]), MAX_DOTS)
      for (const p of here.slice(target)) {
        p.leaving = true
        if (!playing) p.fade = 0
      }
      for (let i = here.length; i < target; i++) {
        const midway = arrived[r]-- <= 0 // replace an arrival with someone just setting out
        const walk = sampleWalk(model, { reason: r, day, hour: h, outShare: hour.outShare[r] }, midway)
        if (!walk) break
        const done = midway ? Math.random() * walk.length : 0
        list.push({ ...walk, done, step: 0, before: 0, side: Math.random() * 5 - 2.5, fade: playing ? 0 : 1, leaving: false })
      }
    })
    if (!playing) list = list.filter((p) => !p.leaving)
    people.current = list

    // draw, at about the same size on screen however far you zoom
    let n = 0
    for (const p of list) {
      if (n >= MAX_DOTS) break
      const [x, y] = place(model.net, p)
      const d = Math.hypot(camera.position.x - x, camera.position.y, camera.position.z + y)
      const size = Math.min(8, Math.max(0.8, d / 370)) * p.fade
      matrix.makeScale(size, 1, size).setPosition(x, 0, -y)
      dots.current.setMatrixAt(n, matrix)
      dots.current.setColorAt(n, colors[p.reason])
      matrix.makeScale(size * 1.35, 1, size * 1.35).setPosition(x, 0, -y)
      ring.current.setMatrixAt(n, matrix)
      n++
    }
    for (const mesh of [dots.current, ring.current]) {
      mesh.count = n
      mesh.instanceMatrix.needsUpdate = true
    }
    if (dots.current.instanceColor) dots.current.instanceColor.needsUpdate = true
    if (playing) invalidate()
  })

  return (
    <>
      <instancedMesh ref={ring} args={[geometry, undefined, MAX_DOTS]} frustumCulled={false} renderOrder={ORDER.ring}>
        <meshBasicMaterial color="#ffffff" depthWrite={false} />
      </instancedMesh>
      <instancedMesh ref={dots} args={[geometry, undefined, MAX_DOTS]} frustumCulled={false} renderOrder={ORDER.dot}>
        <meshBasicMaterial depthWrite={false} />
      </instancedMesh>
    </>
  )
}

// Where a person is now, a little to one side of the street's centre line.
function place(net, p) {
  while (p.step < p.steps.length - 1 && p.done > p.before + net.edges[p.steps[p.step].edge].length) {
    p.before += net.edges[p.steps[p.step].edge].length
    p.step++
  }
  const { edge, forward } = p.steps[p.step]
  const e = net.edges[edge]
  const t = Math.min(1, Math.max(0, (p.done - p.before) / e.length))
  const [x, y] = pointOnEdge(e, forward ? t : 1 - t)
  const a = net.nodes[e.a]
  const b = net.nodes[e.b]
  const d = Math.hypot(b.x - a.x, b.y - a.y) || 1
  return [x - ((b.y - a.y) / d) * p.side, y + ((b.x - a.x) / d) * p.side]
}
