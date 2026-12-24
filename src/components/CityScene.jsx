// The 3D city: pale ground, thin streets, buildings coloured by use, and either the walking
// areas or the people in the city.
// 3D axes: x = east, y = up, z = south (north is -z), in metres from the kit centre.
import { memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import PeopleLayer from './PeopleLayer.jsx'
import Scenery from './Scenery.jsx'
import { FestivalLights, GuardMark, Snowfall } from './NightLayers.jsx'
import WatchmanLayer from './WatchmanLayer.jsx'
import { buildBuildingMesh, buildingMaterial, paintBuildings } from '../lib/buildingMesh.js'
import { createSky, updateSky } from '../lib/daylight.js'
import { AREA_SHADES, INK, PALE_BUILDING, REACH_SHADES, styleOfUse } from '../lib/palette.js'
import { SNAP_M } from '../lib/reach.js'

// Flat layers on the ground are drawn first, in this order, without writing depth.
// Nothing on the ground can ever hide a building, so buildings drawn afterwards
// cover them correctly, and the layers never flicker against each other.
const ORDER = { ground: 0, area: [3, 2, 1], streets: 4, marker: 5, solid: 10 }

// The first view: from the south, looking a little south of the kit centre so the whole kit fits.
const CAMERA_START = [0, 1850, 2300]
const TARGET = [0, 0, 80]
const TIMELINE_LIFT_PX = 125 // moves the picture up, so the timeline doesn't cover the south of the city

function CityScene({ kit, reach, onPick, pale, people, places, marks, overlay, hour, mood, guard, pilot, shift, ...time }) {
  const sky = useMemo(createSky, [])
  return (
    <Canvas
      className="scene"
      flat
      frameloop="demand"
      dpr={[1, 2]}
      camera={{ fov: 35, near: 5, far: 20000, position: CAMERA_START }}
      gl={{ antialias: true }}
    >
      <Daylight sky={sky} clock={pale ? time.clock : null} scrubTime={time.scrubTime} snow={mood === 'snow'} />
      <Controls pilot={pilot} />
      <ShiftView shift={shift} />
      <Ground bounds={kit.bounds} color={sky.ground} onPick={onPick} />
      <Streets network={kit.network} color={sky.street} />
      <ReachAreas reach={reach} />
      <Buildings buildings={kit.buildings.list} reach={reach} onPick={onPick} pale={pale} uniforms={sky.uniforms} />
      {reach && <Marker reach={reach} />}
      {people && <Scenery kit={kit} model={people} places={places} sky={sky} day={time.day} hour={hour} lit={marks.lamps} />}
      {people && <PeopleLayer model={people} uniforms={sky.uniforms} {...time} />}
      {people && mood === 'festival' && <FestivalLights plots={kit.plots} />}
      {people && mood === 'snow' && <Snowfall />}
      {people && guard && <GuardMark at={guard.at} />}
      {people && <WatchmanLayer figure={marks.figure} bell={marks.bell} overlay={overlay} />}
    </Canvas>
  )
}

// Redraw the scene only when something in it changes, not on every tick of the clock.
export default memo(CityScene)

// Sky and light for the time on the clock; always daylight in the other tab (no clock).
function Daylight({ sky, clock, scrubTime, snow }) {
  const invalidate = useThree((s) => s.invalidate)
  const scene = useThree((s) => s.scene)
  const hemi = useRef()
  const sun = useRef()
  useLayoutEffect(() => {
    scene.background = sky.sky
  }, [scene, sky])
  useEffect(() => invalidate(), [clock, scrubTime, snow, invalidate])
  useFrame(() => {
    updateSky(sky, clock ? clock.current : 12, !!clock && snow)
    hemi.current.color.copy(sky.hemiSky)
    hemi.current.groundColor.copy(sky.hemiGround)
    hemi.current.intensity = sky.hemiStrength
    sun.current.color.copy(sky.sun)
    sun.current.intensity = sky.sunStrength
  })
  return (
    <>
      <hemisphereLight ref={hemi} />
      <directionalLight ref={sun} position={[-700, 1100, 450]} />
    </>
  )
}

// A flat material that shares its colour with the sky object.
function useFlat(Material, color) {
  const material = useMemo(() => {
    const m = new Material({ depthWrite: false })
    m.color = color
    return m
  }, [Material, color])
  useEffect(() => () => material.dispose(), [material])
  return material
}

// Where the camera stands to look at a place: distance in metres, turn and height in degrees.
function lookFrom({ at, distance, turn, height }) {
  const [t, h] = [(turn * Math.PI) / 180, (height * Math.PI) / 180]
  const target = new THREE.Vector3(at[0], 0, -at[1])
  const offset = new THREE.Vector3(Math.sin(t) * Math.cos(h), Math.sin(h), Math.cos(t) * Math.cos(h)).multiplyScalar(distance)
  return { target, position: target.clone().add(offset) }
}
const FLIGHT_MS = 2500

// Left-drag orbits, right-drag (or shift-drag) pans along the ground, the wheel zooms.
// In the story the camera flies by itself: `pilot` says where to look from.
function Controls({ pilot }) {
  const camera = useThree((s) => s.camera)
  const gl = useThree((s) => s.gl)
  const invalidate = useThree((s) => s.invalidate)
  const ref = useRef(null)
  useEffect(() => {
    const controls = new OrbitControls(camera, gl.domElement)
    ref.current = controls
    controls.target.set(...TARGET)
    controls.enableDamping = true
    controls.dampingFactor = 0.12
    controls.screenSpacePanning = false
    controls.zoomToCursor = true
    controls.minDistance = 60
    controls.maxDistance = 7000
    controls.maxPolarAngle = Math.PI * 0.46
    const onChange = () => invalidate()
    controls.addEventListener('change', onChange)
    controls.update()
    return () => {
      controls.removeEventListener('change', onChange)
      controls.dispose()
      ref.current = null
    }
  }, [camera, gl, invalidate])
  const flight = useRef(null)
  const first = useRef(true)
  const key = pilot?.key ?? null
  useEffect(() => {
    const controls = ref.current
    controls.enabled = !pilot
    const skip = first.current
    first.current = false
    if (!pilot && skip) return
    const to = pilot ? lookFrom(pilot) : { position: new THREE.Vector3(...CAMERA_START), target: new THREE.Vector3(...TARGET) }
    const jump = skip || window.matchMedia('(prefers-reduced-motion: reduce)').matches
    flight.current = { to, from: { position: camera.position.clone(), target: controls.target.clone() }, start: jump ? -Infinity : performance.now() }
    invalidate()
    // a new key means a new place; the rest of `pilot` belongs to it
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, camera, invalidate])
  useFrame(() => {
    const f = flight.current
    if (f) {
      const t = Math.min(1, (performance.now() - f.start) / FLIGHT_MS)
      const s = t * t * (3 - 2 * t)
      camera.position.lerpVectors(f.from.position, f.to.position, s)
      ref.current.target.lerpVectors(f.from.target, f.to.target, s)
      if (t >= 1) flight.current = null
      invalidate()
    }
    ref.current?.update()
  })
  return null
}

// Slide the whole picture by some pixels without changing the camera angle, so the timeline
// or the story card doesn't cover what matters.
function ShiftView({ shift }) {
  const camera = useThree((s) => s.camera)
  const size = useThree((s) => s.size)
  const invalidate = useThree((s) => s.invalidate)
  useEffect(() => {
    const small = size.width <= 760
    const [x, y] = shift === 'timeline' ? [0, small ? 0 : TIMELINE_LIFT_PX] : shift === 'card' ? (small ? [0, size.height * 0.2] : [-210, -70]) : [0, 0]
    if (!x && !y) return
    camera.setViewOffset(size.width, size.height, x, y, size.width, size.height)
    invalidate()
    return () => {
      camera.clearViewOffset()
      invalidate()
    }
  }, [camera, size, shift, invalidate])
  return null
}

// A click, not a drag: R3F tells us how far the pointer moved since it was pressed.
function clickHandler(onPick) {
  if (!onPick) return undefined
  return (e) => {
    e.stopPropagation()
    if (e.delta > 6) return
    onPick(e.point.x, -e.point.z)
  }
}

function Ground({ bounds, color, onPick }) {
  const material = useFlat(THREE.MeshBasicMaterial, color)
  const [x0, y0, x1, y1] = bounds
  return (
    <mesh
      rotation-x={-Math.PI / 2}
      position={[(x0 + x1) / 2, 0, -(y0 + y1) / 2]}
      material={material}
      renderOrder={ORDER.ground}
      onClick={clickHandler(onPick)}
    >
      <planeGeometry args={[x1 - x0, y1 - y0]} />
    </mesh>
  )
}

function Streets({ network, color }) {
  const material = useFlat(THREE.LineBasicMaterial, color)
  const geometry = useMemo(() => {
    const pts = []
    for (const e of network.edges) {
      for (let i = 0; i < e.pts.length - 1; i++) {
        pts.push(e.pts[i][0], 0, -e.pts[i][1], e.pts[i + 1][0], 0, -e.pts[i + 1][1])
      }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
    return g
  }, [network])
  useEffect(() => () => geometry.dispose(), [geometry])
  return (
    <lineSegments geometry={geometry} material={material} renderOrder={ORDER.streets} />
  )
}

// The three areas, 15 minutes at the bottom and 5 minutes on top.
function ReachAreas({ reach }) {
  const geometries = useMemo(() => {
    if (!reach?.ok) return []
    return reach.levels.map((level) => {
      const shapes = level.band.polygons.map((p) => {
        const shape = new THREE.Shape(p.outer.map(([x, y]) => new THREE.Vector2(x, y)))
        shape.holes = p.holes.map((h) => new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))))
        return shape
      })
      return new THREE.ShapeGeometry(shapes)
    })
  }, [reach])
  useEffect(() => () => geometries.forEach((g) => g.dispose()), [geometries])
  return geometries.map((g, k) => (
    <mesh key={k} geometry={g} rotation-x={-Math.PI / 2} renderOrder={ORDER.area[k]}>
      <meshBasicMaterial color={AREA_SHADES[k]} depthWrite={false} />
    </mesh>
  ))
}

function Buildings({ buildings, reach, onPick, pale, uniforms }) {
  const material = useMemo(() => buildingMaterial(uniforms), [uniforms])
  useEffect(() => () => material.dispose(), [material])
  const mesh = useMemo(() => buildBuildingMesh(buildings), [buildings])
  const base = useMemo(() => buildings.map((b) => new THREE.Color(styleOfUse(b.use).color)), [buildings])
  const shades = useMemo(() => REACH_SHADES.map((c) => new THREE.Color(c)), [])
  const plain = useMemo(() => new THREE.Color(PALE_BUILDING), [])
  const invalidate = useThree((s) => s.invalidate)
  useLayoutEffect(() => {
    const level = reach?.ok ? reach.buildingLevel : null
    paintBuildings(mesh, (i) => (pale ? plain : level && level[i] >= 0 ? shades[level[i]] : base[i]))
    invalidate()
  }, [mesh, base, shades, plain, pale, reach, invalidate])
  useEffect(() => () => mesh.geometry.dispose(), [mesh])
  return (
    <mesh geometry={mesh.geometry} material={material} renderOrder={ORDER.solid} onClick={clickHandler(onPick)} />
  )
}

// A pin at the street node where the walk starts. If there is no street within reach,
// a circle of 100 m around the click shows the empty search area instead.
function Marker({ reach }) {
  return reach.ok ? <Pin x={reach.start.x} y={reach.start.y} /> : <SearchCircle reach={reach} />
}

function SearchCircle({ reach }) {
  const [x, y] = reach.click
  return (
    <mesh position={[x, 0, -y]} rotation-x={-Math.PI / 2} renderOrder={ORDER.marker}>
      <ringGeometry args={[SNAP_M - 2, SNAP_M, 96]} />
      <meshBasicMaterial color={INK} depthWrite={false} />
    </mesh>
  )
}

// The pin keeps about the same size on screen however far you zoom.
function Pin({ x, y }) {
  const group = useRef()
  useFrame(({ camera }) => {
    const d = camera.position.distanceTo(group.current.position)
    group.current.scale.setScalar(Math.min(1.5, Math.max(0.05, d / 3000)))
  })
  return (
    <group ref={group} position={[x, 0, -y]}>
      <mesh rotation-x={-Math.PI / 2} renderOrder={ORDER.marker}>
        <circleGeometry args={[11, 40]} />
        <meshBasicMaterial color="#ffffff" depthWrite={false} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} renderOrder={ORDER.marker}>
        <circleGeometry args={[7, 40]} />
        <meshBasicMaterial color={INK} depthWrite={false} />
      </mesh>
      <mesh position={[0, 40, 0]} renderOrder={ORDER.solid}>
        <cylinderGeometry args={[1.8, 1.8, 80, 12]} />
        <meshBasicMaterial color={INK} />
      </mesh>
      <mesh position={[0, 84, 0]} renderOrder={ORDER.solid}>
        <sphereGeometry args={[10, 24, 16]} />
        <meshBasicMaterial color="#ffffff" side={THREE.BackSide} />
      </mesh>
      <mesh position={[0, 84, 0]} renderOrder={ORDER.solid}>
        <sphereGeometry args={[7.5, 24, 16]} />
        <meshBasicMaterial color={INK} />
      </mesh>
    </group>
  )
}
