// Colours. Building uses get quiet, muted tones; the walking areas get three shades
// of one accent colour (cobalt blue), which no building use shares.

export const GROUND = '#f4f2ed'
export const BACKGROUND = '#e7e4dc'
export const STREET = '#9d978b'
export const INK = '#1c1c1c'

// In the order of SOURCES.md, with a plain-words label for each.
export const USES = [
  { key: 'residential', label: 'Residential', color: '#e5d6bb' },
  { key: 'service', label: 'Service', color: '#b8ad9b' },
  { key: 'education', label: 'Education', color: '#d0b96f' },
  { key: 'civic', label: 'Civic', color: '#b9877a' },
  { key: 'entertainment', label: 'Entertainment', color: '#d3a1ad' },
  { key: 'retail', label: 'Retail', color: '#de9f62' },
  { key: 'food_and_drink', label: 'Food and drink', color: '#e8bf9b' },
  { key: 'office', label: 'Office', color: '#9ea896' },
  { key: 'health', label: 'Health', color: '#b5cc9f' },
  { key: 'accommodation', label: 'Accommodation', color: '#c9a3c3' },
  { key: 'culture', label: 'Culture', color: '#9f86ab' },
  { key: 'sport', label: 'Sport', color: '#86ab76' },
  { key: 'transport', label: 'Transport', color: '#8c8b86' },
  { key: 'light_industrial', label: 'Light industrial', color: '#8f7b64' },
  { key: 'undefined', label: 'Use not known', color: '#d6d4ce' },
  { key: null, label: 'No use recorded', color: '#ffffff' },
]

const byKey = new Map(USES.map((u) => [u.key, u]))
export const styleOfUse = (key) => byKey.get(key ?? null) ?? byKey.get('undefined')

// 5, 10 and 15 minutes: dark to light. Buildings use the shade itself; the area on the
// ground is the same shade, lightened a little with white, so the highlighted buildings
// stand out from the area they sit in.
export const REACH_SHADES = ['#16449c', '#3d77d9', '#93b9ef']
export const AREA_VEIL = 0.4

export function mix(a, b, t) {
  const pa = parseInt(a.slice(1), 16)
  const pb = parseInt(b.slice(1), 16)
  const ch = (p, s) => (p >> s) & 255
  const c = (s) => Math.round(ch(pa, s) * (1 - t) + ch(pb, s) * t)
  return `#${((1 << 24) | (c(16) << 16) | (c(8) << 8) | c(0)).toString(16).slice(1)}`
}

export const AREA_SHADES = REACH_SHADES.map((c) => mix(c, '#ffffff', AREA_VEIL))

// People in the city: plain buildings, and streets from light and thin to dark and thick.
// `share` is a street's use as a share of the busiest street in any part of either day.
export const PALE_BUILDING = '#efece5'
// At night the order turns round: busier streets are lighter, so they stand out on the dark ground.
export const routeStyle = (share, night = 0) => {
  const s = Math.sqrt(Math.min(1, Math.max(0, share)))
  const day = mix('#ddd6c8', '#5b4a3a', s)
  return { width: 2 + 16 * s, color: night ? mix(day, mix('#3d4d78', '#d3c6a4', s), night) : day }
}
export const CASING_NIGHT = '#fff3d0'
