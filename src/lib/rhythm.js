// ASSUMPTIONS for "People in the city". Nothing in this file is measured: the city kit has
// no pedestrian counts and no times of day. These are plausible values for a small German
// city centre. Change them here and the whole page follows.
// Opening hours are the exception: they come from OpenStreetMap (public/data/opening_hours.json)
// for the uses below. A place without hours there attracts people at any hour.
export const HOURS_FOR_USE = { retail: 'shop', food_and_drink: 'food', culture: 'culture', entertainment: 'culture' }

export const DAYS = [
  { key: 'weekday', label: 'Weekday' },
  { key: 'weekend', label: 'Weekend' }, // an average of Saturday and Sunday
]

// The parts of the day, [from, to) in full hours. Night runs past midnight.
export const PERIODS = [
  { key: 'early', label: 'Early morning', from: 5, to: 7 },
  { key: 'morning', label: 'Morning', from: 7, to: 9 },
  { key: 'late-morning', label: 'Late morning', from: 9, to: 12 },
  { key: 'lunch', label: 'Lunch', from: 12, to: 14 },
  { key: 'afternoon', label: 'Afternoon', from: 14, to: 16 },
  { key: 'late-afternoon', label: 'Late afternoon', from: 16, to: 19 },
  { key: 'evening', label: 'Evening', from: 19, to: 22 },
  { key: 'night', label: 'Night', from: 22, to: 5 },
]

// How busy a part of the day is: its average walks per hour as a share of that day's busiest hour.
export const LEVELS = [
  { label: 'Peak', from: 0.8 },
  { label: 'Busy', from: 0.5 },
  { label: 'Moderate', from: 0.2 },
  { label: 'Quiet', from: 0 },
]

// Reasons for walking.
//   uses / landuse   what pulls people, and how strongly each m² counts
//   decay            how fast the pull fades with distance: at this many metres it is down to 37 %
//   outings          walks out per resident per day; each one also has a walk back home
//   out, back        when they happen: one number per hour from 0 to 23, only the proportions matter
export const REASONS = [
  {
    key: 'work',
    label: 'Work and school',
    color: '#2a78d6',
    uses: { office: 1, education: 1, civic: 1, health: 1, service: 0.5, light_industrial: 1 },
    decay: 900,
    weekday: {
      outings: 0.25,
      //     0           4           8          12          16          20
      out: [0, 0, 0, 0, 0, 1, 6, 26, 22, 8, 4, 2, 3, 4, 2, 1, 1, 0, 0, 0, 0, 0, 0, 0],
      back: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 7, 8, 8, 13, 20, 17, 9, 4, 2, 1, 1, 0],
    },
    weekend: {
      outings: 0.04,
      out: [0, 0, 0, 0, 0, 0, 2, 5, 9, 10, 6, 3, 3, 3, 2, 1, 1, 0, 0, 0, 0, 0, 0, 0],
      back: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 5, 7, 7, 7, 8, 8, 7, 4, 2, 1, 1, 0],
    },
  },
  {
    key: 'shop',
    label: 'Shopping and errands',
    color: '#eda100',
    uses: { retail: 1, service: 0.25, health: 0.25 },
    decay: 600,
    weekday: {
      outings: 0.2,
      out: [0, 0, 0, 0, 0, 0, 1, 3, 5, 9, 11, 9, 7, 6, 7, 10, 13, 13, 8, 3, 0, 0, 0, 0],
      back: [0, 0, 0, 0, 0, 0, 0, 2, 3, 6, 10, 11, 8, 6, 6, 8, 12, 14, 11, 6, 1, 0, 0, 0],
    },
    weekend: {
      outings: 0.18,
      out: [0, 0, 0, 0, 0, 0, 0, 1, 5, 11, 17, 17, 12, 10, 9, 7, 5, 3, 2, 0, 0, 0, 0, 0],
      back: [0, 0, 0, 0, 0, 0, 0, 0, 2, 6, 13, 17, 16, 12, 10, 9, 7, 5, 3, 1, 0, 0, 0, 0],
    },
  },
  {
    key: 'food',
    label: 'Food and drink',
    color: '#e34948',
    uses: { food_and_drink: 1 },
    decay: 600,
    weekday: {
      outings: 0.08,
      out: [0, 0, 0, 0, 0, 0, 1, 3, 3, 2, 3, 10, 24, 12, 4, 4, 4, 7, 13, 11, 5, 2, 0, 0],
      back: [1, 0, 0, 0, 0, 0, 0, 1, 3, 3, 2, 4, 14, 24, 8, 4, 4, 3, 4, 6, 9, 10, 8, 4],
    },
    weekend: {
      outings: 0.13,
      out: [0, 0, 0, 0, 0, 0, 0, 1, 3, 7, 8, 9, 14, 10, 8, 8, 5, 7, 13, 12, 6, 2, 1, 0],
      back: [4, 2, 1, 0, 0, 0, 0, 0, 1, 3, 6, 7, 8, 12, 10, 8, 7, 5, 4, 6, 9, 10, 9, 7],
    },
  },
  {
    key: 'culture',
    label: 'Culture and evening out',
    color: '#4a3aa7',
    uses: { culture: 1, entertainment: 1, sport: 1 },
    decay: 800,
    weekday: {
      outings: 0.05,
      out: [0, 0, 0, 0, 0, 0, 0, 0, 1, 3, 4, 3, 2, 3, 5, 6, 7, 11, 19, 22, 9, 3, 1, 0],
      back: [4, 1, 0, 0, 0, 0, 0, 0, 0, 0, 2, 3, 4, 3, 3, 5, 6, 6, 6, 7, 11, 18, 16, 8],
    },
    weekend: {
      outings: 0.1,
      out: [0, 0, 0, 0, 0, 0, 0, 0, 0, 3, 8, 10, 6, 8, 11, 9, 6, 7, 13, 17, 10, 5, 2, 1],
      back: [8, 5, 2, 1, 0, 0, 0, 0, 0, 0, 1, 5, 8, 7, 7, 10, 11, 8, 5, 5, 7, 11, 14, 12],
    },
  },
  {
    key: 'stroll',
    label: 'Strolling',
    color: '#1baf7a',
    landuse: { recreation: 1, square: 3 }, // small squares draw more people per m² than large parks
    decay: 700,
    weekday: {
      outings: 0.15,
      out: [0, 0, 0, 0, 0, 1, 4, 5, 4, 5, 6, 6, 6, 6, 7, 9, 11, 12, 10, 6, 3, 1, 0, 0],
      back: [0, 0, 0, 0, 0, 0, 3, 5, 5, 4, 5, 6, 6, 6, 7, 8, 10, 12, 11, 8, 4, 2, 0, 0],
    },
    weekend: {
      outings: 0.3,
      out: [0, 0, 0, 0, 0, 0, 1, 2, 4, 7, 10, 9, 7, 11, 16, 15, 10, 7, 5, 3, 2, 1, 0, 0],
      back: [0, 0, 0, 0, 0, 0, 0, 1, 3, 5, 8, 10, 9, 8, 13, 16, 13, 9, 6, 4, 2, 1, 0, 0],
    },
  },
]

export const periodAt = (time) => {
  const h = Math.floor(time) % 24
  return PERIODS.findIndex((p) => (p.from < p.to ? h >= p.from && h < p.to : h >= p.from || h < p.to))
}

export const hoursOf = (p) => {
  const hours = []
  for (let h = p.from; h !== p.to; h = (h + 1) % 24) hours.push(h)
  return hours
}
