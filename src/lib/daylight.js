// Day and night. One object holds every colour and light strength of the map; the 3D view
// shares it and updateSky() sets it from the clock, so everything changes together.
import * as THREE from 'three'
import { BACKGROUND, GROUND, STREET } from './palette.js'

const smooth = (a, b, t) => {
  const u = Math.min(1, Math.max(0, (t - a) / (b - a)))
  return u * u * (3 - 2 * u)
}

// 0 by day, 1 at night: dark from 19:00 to 21:00, light again from 5:00 to 7:00.
export const nightAt = (time) => (time >= 12 ? smooth(19, 21, time) : 1 - smooth(5, 7, time))

// Street use changes to its night colours early in the dusk, before the ground is as dark as the lines.
export const linesAt = (night) => smooth(0.12, 0.4, night)

// Share of windows with light in them.
export function windowsAt(time) {
  const t = time < 12 ? time + 24 : time // 12:00 to 36:00
  const evening = smooth(18, 20.5, t) * (0.36 - 0.31 * smooth(22.5, 24.75, t))
  return evening + 0.12 * smooth(29, 30.5, t) * (1 - smooth(30.5, 31.5, t)) - 0.05 * smooth(30.5, 31.5, t)
}

//               day         dusk and dawn  night      night with snow, day with snow
const COLORS = {
  sky: [BACKGROUND, '#8a6a86', '#0f1a38', '#1a2748', '#dfe5ec'],
  ground: [GROUND, '#575a84', '#1b2849', '#5c6c93', '#ffffff'],
  street: [STREET, '#7a7da6', '#40517c', '#8593b8', '#b9c0ca'],
  green: ['#cfddb4', '#4a6a66', '#1d3b40', '#6f83a0', '#f0f5ef'],
  hemiSky: ['#ffffff', '#b9a6d8', '#6f8ce0', '#9db4f0', '#ffffff'],
  hemiGround: ['#d9d3c5', '#4f4a70', '#1a2444', '#4a5880', '#e8edf5'],
  sun: ['#ffffff', '#ffab82', '#8ea9f2', '#b4c6ff', '#ffffff'],
}
const STOPS = Object.fromEntries(Object.entries(COLORS).map(([k, list]) => [k, list.map((c) => new THREE.Color(c))]))

export function createSky() {
  const sky = { night: 0, hemiStrength: 1.2, sunStrength: 2.2, uniforms: { uNight: { value: 0 }, uLines: { value: 0 }, uLit: { value: 0 }, uSnow: { value: 0 } } }
  for (const k of Object.keys(STOPS)) sky[k] = new THREE.Color()
  updateSky(sky, 12, false)
  return sky
}

const snowy = new THREE.Color()
export function updateSky(sky, time, snow) {
  const n = nightAt(time)
  const between = 4 * n * (1 - n) * 0.7
  for (const [k, [day, dusk, night, snowNight, snowDay]] of Object.entries(STOPS)) {
    sky[k].copy(snow ? snowDay : day).lerp(snow ? snowNight : night, n).lerp(snow ? snowy.copy(dusk).lerp(snowNight, 0.35) : dusk, between)
  }
  sky.night = n
  sky.hemiStrength = 1.2 - 0.35 * n
  sky.sunStrength = 2.2 - 1.55 * n
  sky.uniforms.uNight.value = n
  sky.uniforms.uLines.value = linesAt(n)
  sky.uniforms.uLit.value = Math.max(0, windowsAt(time))
  sky.uniforms.uSnow.value = snow ? 1 : 0
}
