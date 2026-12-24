// All buildings as one merged mesh: each footprint is extruded from the ground to its
// height, with walls and a flat roof. Colours are stored per vertex, so highlighting a
// building only rewrites its colours and the city stays a single draw call. Every wall has
// its own four corners, so the windows know where on the wall they are.
//
// 3D axes: x = east, y = up, z = south (so north is -z), all in metres.
import * as THREE from 'three'

export function buildBuildingMesh(buildings) {
  let vertexCount = 0
  let indexCount = 0
  for (const b of buildings) {
    for (const p of b.polygons) {
      for (const ring of [p.outer, ...p.holes]) {
        vertexCount += ring.length * 5
        indexCount += ring.length * 6
      }
      // a roof with holes has (points + 2 × holes − 2) triangles
      indexCount += (p.outer.length + p.holes.reduce((n, h) => n + h.length, 0) + 2 * p.holes.length) * 3
    }
  }

  const position = new Float32Array(vertexCount * 3)
  const color = new Float32Array(vertexCount * 3)
  const wall = new Float32Array(vertexCount * 4) // metres along the wall, its length, its height, a number of its own
  const index = new Uint32Array(indexCount)
  const ranges = [] // per building: [first vertex, vertex count]
  let v = 0
  let n = 0

  for (const b of buildings) {
    const first = v
    const h = Math.max(b.height, 0.1)
    for (const p of b.polygons) {
      const rings = [p.outer, ...p.holes]
      const topStart = []
      for (const ring of rings) {
        topStart.push(v)
        for (const [x, y] of ring) setVertex(v++, x, h, -y)
        // walls: outer rings run anticlockwise and courtyards clockwise, so these
        // triangles face out of the building in both cases
        const m = ring.length
        for (let i = 0; i < m; i++) {
          const [ax, ay] = ring[i]
          const [bx, by] = ring[(i + 1) % m]
          const length = Math.hypot(bx - ax, by - ay)
          const own = (v * 0.618034) % 1
          const first = v
          for (const [x, y, z, along] of [[ax, ay, 0, 0], [bx, by, 0, length], [bx, by, h, length], [ax, ay, h, 0]]) {
            wall.set([along, length, h, own], v * 4)
            setVertex(v++, x, z, -y)
          }
          for (const k of [0, 1, 2, 0, 2, 3]) index[n++] = first + k
        }
      }
      // roof
      const contour = p.outer.map(([x, y]) => new THREE.Vector2(x, y))
      const holes = p.holes.map((ring) => ring.map(([x, y]) => new THREE.Vector2(x, y)))
      const flat = [...p.outer, ...p.holes.flat()]
      const toVertex = []
      rings.forEach((ring, r) => ring.forEach((_, i) => toVertex.push(topStart[r] + i)))
      for (const [a, bb, c] of THREE.ShapeUtils.triangulateShape(contour, holes)) {
        // keep every roof triangle facing up
        const ccw =
          (flat[bb][0] - flat[a][0]) * (flat[c][1] - flat[a][1]) - (flat[bb][1] - flat[a][1]) * (flat[c][0] - flat[a][0]) > 0
        index[n++] = toVertex[a]
        index[n++] = toVertex[ccw ? bb : c]
        index[n++] = toVertex[ccw ? c : bb]
      }
    }
    ranges.push([first, v - first])
  }

  function setVertex(i, x, y, z) {
    position[i * 3] = x
    position[i * 3 + 1] = y
    position[i * 3 + 2] = z
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
  geometry.setAttribute('color', new THREE.BufferAttribute(color, 3))
  geometry.setAttribute('wall', new THREE.BufferAttribute(wall, 4))
  geometry.setIndex(new THREE.BufferAttribute(index.subarray(0, n), 1))
  geometry.computeBoundingSphere()
  geometry.computeBoundingBox()
  return { geometry, ranges }
}

// Paint each building in one colour: colorOf(i) returns a THREE.Color.
export function paintBuildings(mesh, colorOf) {
  const attr = mesh.geometry.getAttribute('color')
  const arr = attr.array
  mesh.ranges.forEach(([first, count], i) => {
    const c = colorOf(i)
    for (let k = first; k < first + count; k++) {
      arr[k * 3] = c.r
      arr[k * 3 + 1] = c.g
      arr[k * 3 + 2] = c.b
    }
  })
  attr.needsUpdate = true
}

// The buildings' surface: their own colour, windows that light up at night, snow on the roofs.
// `uniforms` comes from lib/daylight.js.
export function buildingMaterial(uniforms) {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 wall;\nvarying vec4 vWall;\nvarying float vUp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWall = wall;\nvUp = position.y;')
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uNight, uLit, uSnow;
        varying vec4 vWall;
        varying float vUp;
        float pick(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        if (vWall.y == 0.0) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), uSnow);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        if (vWall.y > 2.5 && uLit > 0.001) {
          vec2 count = max(vec2(1.0), floor(vec2(vWall.y / 3.4, vWall.z / 3.1)));
          vec2 at = vec2(vWall.x / vWall.y, vUp / vWall.z) * count;
          vec2 blur = fwidth(at);
          vec2 f = fract(at);
          float glass = step(0.24, f.x) * step(f.x, 0.76) * step(0.26, f.y) * step(f.y, 0.8);
          float own = floor(vWall.w * 4096.0);
          float dice = pick(vec3(min(floor(at), count - 1.0), own));
          float sharp = glass * step(dice, uLit);
          // too small to see one by one: the same light, spread evenly
          float light = mix(sharp, uLit * 0.3, smoothstep(0.35, 1.0, max(blur.x, blur.y)));
          vec3 warm = mix(vec3(1.0, 0.72, 0.34), vec3(1.0, 0.86, 0.58), fract(dice * 57.0));
          totalEmissiveRadiance += warm * light * (0.15 + 0.85 * uNight);
        }`,
      )
  }
  return material
}
