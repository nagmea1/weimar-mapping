// The 3D city: pale ground, thin streets, buildings coloured by use, and either the walking
// areas or the people in the city.
// 3D axes: x = east, y = up, z = south (north is -z), in metres from the kit centre.
import { memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import PeopleLayer from './PeopleLayer.jsx'
import WatchmanLayer from './WatchmanLayer.jsx'
import { buildBuildingMesh, paintBuildings } from '../lib/buildingMesh.js'
import { AREA_SHADES, BACKGROUND, GROUND, INK, PALE_BUILDING, REACH_SHADES, STREET, styleOfUse } from '../lib/palette.js'
import { SNAP_M } from '../lib/reach.js'

// Flat layers on the ground are drawn first, in this order, without writing depth.
// Nothing on the ground can ever hide a building, so buildings drawn afterwards
// cover them correctly, and the layers never flicker against each other.
const ORDER = { ground: 0, area: [3, 2, 1], streets: 4, marker: 5, solid: 10 }

// The first view: from the south, looking a little south of the kit centre so the whole kit fits.
const CAMERA_START = [0, 1850, 2300]
const TARGET = [0, 0, 80]
const TIMELINE_LIFT_PX = 125 // moves the picture up, so the timeline doesn't cover the south of the city

function CityScene({ kit, reach, onPick, pale, people, marks, ...time }) {
  return (
    <Canvas
      className="scene"
      flat
      frameloop="demand"
      dpr={[1, 2]}
      camera={{ fov: 35, near: 5, far: 20000, position: CAMERA_START }}
      gl={{ antialias: true }}
    >
      <color attach="background" args={[BACKGROUND]} />
      <hemisphereLight args={['#ffffff', '#d9d3c5', 1.2]} />
      <directionalLight position={[-700, 1100, 450]} intensity={2.2} />
      <Controls />
      <LiftView pixels={people ? TIMELINE_LIFT_PX : 0} />
      <Ground bounds={kit.bounds} onPick={onPick} />
      <Streets network={kit.network} />
      <ReachAreas reach={reach} />
      <Buildings buildings={kit.buildings.list} reach={reach} onPick={onPick} pale={pale} />
      {reach && <Marker reach={reach} />}
      {people && <PeopleLayer model={people} {...time} />}
      {people && marks && <WatchmanLayer {...marks} />}
    </Canvas>
  )
}

// Redraw the scene only when something in it changes, not on every tick of the clock.
export default memo(CityScene)

// Left-drag orbits, right-drag (or shift-drag) pans along the ground, the wheel zooms.
function Controls() {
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
  useFrame(() => ref.current?.update())
  return null
}

// Slide the whole picture up by some pixels without changing the camera angle.
function LiftView({ pixels }) {
  const camera = useThree((s) => s.camera)
  const size = useThree((s) => s.size)
  const invalidate = useThree((s) => s.invalidate)
  useEffect(() => {
    if (!pixels || size.width <= 760) return
    camera.setViewOffset(size.width, size.height, 0, pixels, size.width, size.height)
    invalidate()
    return () => {
      camera.clearViewOffset()
      invalidate()
    }
  }, [camera, size, pixels, invalidate])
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

function Ground({ bounds, onPick }) {
  const [x0, y0, x1, y1] = bounds
  return (
    <mesh
      rotation-x={-Math.PI / 2}
      position={[(x0 + x1) / 2, 0, -(y0 + y1) / 2]}
      renderOrder={ORDER.ground}
      onClick={clickHandler(onPick)}
    >
      <planeGeometry args={[x1 - x0, y1 - y0]} />
      <meshBasicMaterial color={GROUND} depthWrite={false} />
    </mesh>
  )
}

function Streets({ network }) {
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
    <lineSegments geometry={geometry} renderOrder={ORDER.streets}>
      <lineBasicMaterial color={STREET} depthWrite={false} />
    </lineSegments>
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

function Buildings({ buildings, reach, onPick, pale }) {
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
    <mesh geometry={mesh.geometry} renderOrder={ORDER.solid} onClick={clickHandler(onPick)}>
      <meshLambertMaterial vertexColors flatShading />
    </mesh>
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
