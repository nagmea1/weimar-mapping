// Green areas, low-poly trees and street lamps. Each kind is drawn in one go (instancing),
// so the map stays smooth. Positions are illustrative: see lib/greenery.js.
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { GREEN_USES, lampLevels, makeClearance, placeLamps, plantTrees } from '../lib/greenery.js'

const ORDER = { green: 1, pool: 8, solid: 10 }
const UP = new THREE.Vector3(0, 1, 0)

export default function Scenery({ kit, model, places, sky, day, hour, lit }) {
  const { trees, lamps, own } = useMemo(() => {
    const clear = makeClearance(kit, model)
    return { trees: plantTrees(kit, clear), ...placeLamps(kit, clear, places) }
  }, [kit, model, places])
  return (
    <>
      <GreenAreas plots={kit.plots} color={sky.green} />
      <Trees trees={trees} cone={false} sky={sky} />
      <Trees trees={trees} cone sky={sky} />
      <Lamps lamps={lamps} own={own} model={model} sky={sky} day={day} hour={hour} lit={lit} />
    </>
  )
}

function GreenAreas({ plots, color }) {
  const [geometry, material] = useMemo(() => {
    const shapes = plots
      .filter((p) => GREEN_USES.includes(p.landuse))
      .map(({ rings: [outer, ...holes] }) => {
        const shape = new THREE.Shape(outer.map(([x, y]) => new THREE.Vector2(x, y)))
        shape.holes = holes.map((h) => new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))))
        return shape
      })
    const m = new THREE.MeshBasicMaterial({ depthWrite: false })
    m.color = color
    return [new THREE.ShapeGeometry(shapes), m]
  }, [plots, color])
  useDispose(geometry, material)
  return <mesh geometry={geometry} material={material} rotation-x={-Math.PI / 2} renderOrder={ORDER.green} />
}

function painted(geometry, color) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry
  const c = new THREE.Color(color)
  const n = g.getAttribute('position').count
  g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3))
  g.deleteAttribute('uv')
  return g
}

// A round tree of two faceted balls, or a cone tree of two tiers, on a brown trunk.
function treeShape(cone) {
  const trunk = painted(new THREE.CylinderGeometry(0.35, 0.55, 4, 5).translate(0, 2, 0), '#76462e')
  const crown = cone
    ? [new THREE.ConeGeometry(3.4, 6, 7).translate(0, 5.6, 0), new THREE.ConeGeometry(2.5, 5, 7).translate(0, 8.8, 0)]
    : [new THREE.IcosahedronGeometry(3.5, 0).translate(0, 6.2, 0), new THREE.IcosahedronGeometry(2.4, 0).translate(1.1, 8.9, 0.6)]
  return mergeGeometries([trunk, ...crown.map((g) => painted(g, cone ? '#4e8a3c' : '#93b45a'))])
}

function Trees({ trees, cone, sky }) {
  const list = useMemo(() => trees.filter((t) => t.cone === cone), [trees, cone])
  const geometry = useMemo(() => treeShape(cone), [cone])
  const material = useMemo(() => {
    const m = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uSnow = sky.uniforms.uSnow
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying float vUp;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvUp = position.y;')
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uSnow;\nvarying float vUp;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), uSnow * 0.8 * smoothstep(3.6, 7.5, vUp));')
    }
    return m
  }, [sky])
  useDispose(geometry, material)
  const ref = useRef()
  useLayoutEffect(() => {
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const c = new THREE.Color()
    list.forEach((t, i) => {
      m.compose(new THREE.Vector3(t.x, 0, -t.y), q.setFromAxisAngle(UP, t.turn), new THREE.Vector3(t.size, t.size, t.size))
      ref.current.setMatrixAt(i, m)
      ref.current.setColorAt(i, c.setScalar(0.82 + 0.25 * t.tint))
    })
    ref.current.instanceMatrix.needsUpdate = true
    if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true
  }, [list])
  return <instancedMesh key={list.length} ref={ref} args={[geometry, material, list.length]} frustumCulled={false} renderOrder={ORDER.solid} />
}

const LAMP_WARM = new THREE.Color('#ffcf86')
const HIS_WARM = new THREE.Color('#ff9a2e')

export function glowTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const g = canvas.getContext('2d')
  const light = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  light.addColorStop(0, 'rgba(255,255,255,1)')
  light.addColorStop(0.25, 'rgba(255,255,255,0.55)')
  light.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = light
  g.fillRect(0, 0, 128, 128)
  return new THREE.CanvasTexture(canvas)
}

// Posts, heads and the light on the ground. `lit` are the places where the watchman left a lamp.
function Lamps({ lamps, own, model, sky, day, hour, lit }) {
  const invalidate = useThree((s) => s.invalidate)
  const [post, head, pool] = useMemo(() => {
    const parts = [
      new THREE.CylinderGeometry(0.28, 0.42, 8, 5).translate(0, 4, 0),
      new THREE.CylinderGeometry(0.75, 0.75, 0.6, 5).translate(0, 0.3, 0),
      new THREE.ConeGeometry(1.25, 0.9, 5).translate(0, 10.2, 0),
    ]
    return [mergeGeometries(parts), new THREE.CylinderGeometry(0.95, 0.6, 1.8, 5).translate(0, 8.9, 0), new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)]
  }, [])
  const [postMaterial, headMaterial, poolMaterial] = useMemo(
    () => [
      new THREE.MeshLambertMaterial({ color: '#4a4f5c', flatShading: true }),
      new THREE.MeshBasicMaterial(),
      new THREE.MeshBasicMaterial({ map: glowTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
    ],
    [],
  )
  useDispose(post, head, pool, postMaterial, headMaterial, poolMaterial, poolMaterial.map)
  const posts = useRef()
  const heads = useRef()
  const pools = useRef()

  useLayoutEffect(() => {
    const m = new THREE.Matrix4()
    lamps.forEach((l, i) => {
      m.makeTranslation(l.x, 0, -l.y)
      posts.current.setMatrixAt(i, m)
      heads.current.setMatrixAt(i, m)
    })
    posts.current.instanceMatrix.needsUpdate = heads.current.instanceMatrix.needsUpdate = true
  }, [lamps])

  useLayoutEffect(() => {
    const his = new Set(lit.flatMap((p) => own.get(p.name) ?? []))
    const levels = lampLevels(lamps, model, day, hour)
    const m = new THREE.Matrix4()
    const c = new THREE.Color()
    lamps.forEach((l, i) => {
      const mine = his.has(i)
      const r = mine ? 46 : 15 + 4 * levels[i]
      m.makeScale(r, 1, r).setPosition(l.x, 0, -l.y)
      pools.current.setMatrixAt(i, m)
      pools.current.setColorAt(i, mine ? c.copy(HIS_WARM).multiplyScalar(0.95) : c.copy(LAMP_WARM).multiplyScalar(0.75 * levels[i]))
      heads.current.setColorAt(i, mine ? c.set('#ffe2a0') : c.copy(LAMP_WARM).multiplyScalar(0.35 + 0.65 * levels[i]))
    })
    pools.current.instanceMatrix.needsUpdate = pools.current.instanceColor.needsUpdate = heads.current.instanceColor.needsUpdate = true
    invalidate()
  }, [lamps, own, model, day, hour, lit, invalidate])

  // They switch on early in the dusk and off late in the dawn.
  useFrame(() => {
    const on = Math.min(1, Math.max(0, (sky.night - 0.12) * 3))
    poolMaterial.opacity = on
    headMaterial.color.setScalar(0.5 + 0.5 * on)
    pools.current.visible = on > 0
  })

  const n = lamps.length
  return (
    <group key={n}>
      <instancedMesh ref={pools} args={[pool, poolMaterial, n]} frustumCulled={false} renderOrder={ORDER.pool} />
      <instancedMesh ref={posts} args={[post, postMaterial, n]} frustumCulled={false} renderOrder={ORDER.solid} />
      <instancedMesh ref={heads} args={[head, headMaterial, n]} frustumCulled={false} renderOrder={ORDER.solid} />
    </group>
  )
}

export function useDispose(...things) {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => () => things.forEach((t) => t.dispose()), things)
}
