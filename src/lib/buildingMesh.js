// All buildings as one merged mesh: each footprint is extruded from the ground to its
// height, with walls and a flat roof. Colours are stored per vertex, so highlighting a
// building only rewrites its colours and the city stays a single draw call.
//
// 3D axes: x = east, y = up, z = south (so north is -z), all in metres.
import * as THREE from 'three'

export function buildBuildingMesh(buildings) {
  let vertexCount = 0
  let indexCount = 0
  for (const b of buildings) {
    for (const p of b.polygons) {
      for (const ring of [p.outer, ...p.holes]) {
        vertexCount += ring.length * 2
        indexCount += ring.length * 6
      }
      // a roof with holes has (points + 2 × holes − 2) triangles
      indexCount += (p.outer.length + p.holes.reduce((n, h) => n + h.length, 0) + 2 * p.holes.length) * 3
    }
  }

  const position = new Float32Array(vertexCount * 3)
  const color = new Float32Array(vertexCount * 3)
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
        // bottom ring, then top ring
        const bottom = v
        for (const [x, y] of ring) setVertex(v++, x, 0, -y)
        const top = v
        topStart.push(top)
        for (const [x, y] of ring) setVertex(v++, x, h, -y)
        // walls: outer rings run anticlockwise and courtyards clockwise, so these
        // triangles face out of the building in both cases
        const m = ring.length
        for (let i = 0; i < m; i++) {
          const j = (i + 1) % m
          index[n++] = bottom + i
          index[n++] = bottom + j
          index[n++] = top + j
          index[n++] = bottom + i
          index[n++] = top + j
          index[n++] = top + i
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
