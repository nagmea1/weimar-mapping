// The night watchman's brain: a small endpoint in the local dev server that asks your own
// Claude account, through the `claude` command, what he does next. It only exists while
// `npm run dev` runs; nothing in this file ends up in the published page.
import { spawn } from 'node:child_process'
import { tmpdir } from 'node:os'

const GAP_MS = 10_000 // at most one thought in this time, however many tabs are open
const TIMEOUT_MS = 30_000
const MAX_BODY = 8_000
const LOCAL = ['localhost', '127.0.0.1', '[::1]']
const ACTIONS = ['light_lamp', 'complain', 'ring_bell', 'do_nothing']

const WHO = `You are the night watchman of Weimar. You are old, grumpy and caring. You love silence, and empty places worry you: someone might walk there alone in the dark. You have done this for forty years and talk in short, dry sentences.`

// The kind of night changes his mood and what he does first, never the numbers.
const MOODS = {
  quiet: 'Tonight is an ordinary, quiet night.',
  festival:
    'Tonight is a festival night. Coloured lights hang over the squares and you have been irritable since supper. The numbers are those of an ordinary weekday, so never claim that more people are out than usual.',
  snow: 'Tonight the first snow has fallen, and it makes you gentle. You may mention the snow.',
}

const NOTHING_NEW = 'Nothing really changed since your last look: do_nothing, and let the reason itself be a grumble about it.'
const LAMP = 'It is dark and an empty place truly worries you: light_lamp there. You carry only 4 lamps for the whole night, so keep some for the lonely hours. If you lit one last time, wait unless this place worries you more.'
const BELL = 'It is late, the streets have gone quiet or people ought to be in bed, and you still have your bell: ring_bell, and say why the city should sleep now. You have one ring a night.'
const BY_DAY = 'By day, complain only about a real crowd, 150 walks per hour or more.'
const ORDER = {
  quiet: [
    NOTHING_NEW,
    'It is 22:00 or later and a busy place still has 10 or more walks per hour (not "under 10"): that is a crowd at this hour, and it annoys you more than any empty place worries you. complain there.',
    BELL,
    LAMP,
    BY_DAY,
  ],
  festival: [
    NOTHING_NEW,
    'It is 21:00 or later, a busy place still has 10 or more walks per hour (not "under 10"), you already complained tonight and you still have your bell: your patience is gone. ring_bell, and say that complaining did not help.',
    'It is between 19:00 and 5:00 and a busy place has 10 or more walks per hour (not "under 10"): you are in no mood for feet tonight. complain there.',
    LAMP,
    BELL,
    BY_DAY,
  ],
  snow: [
    'It is dark, you have at least 2 lamps left and an empty place has no lamp of yours: light_lamp there. Fresh snow makes a lonely place lonelier. But if you lit a lamp the last two times, go on to the next.',
    'It is close to midnight or later and you still have your bell: ring_bell softly, and wish the city a good sleep.',
    NOTHING_NEW,
    LAMP,
    BY_DAY,
  ],
}

const rulesFor = (mood) => `You get the hour, the 3 busiest and 3 emptiest places, what changed since your last look, how many lamps you have left, and your last actions. The numbers come from a model of the city. Decide in this order and take the first that fits:
${[...ORDER[mood], 'Otherwise do_nothing, and grumble.'].map((rule, i) => `${i + 1}. ${rule}`).join('\n')}
If a choice is not on your list, you can't take it: go on to the next.
Look at your last actions. Don't do the same thing for the same reason again, and never reuse the words of their speech or reason.

speech: what you mutter, at most 10 words. reason: one short sentence of at most 14 words, in your own voice, saying why you did it. Use only the facts you are given: never invent events, people, place names, seasons or weather beyond what is described here. If you mention a number or an hour, it must be one you were given. Never call a lamp your last one unless lamps_left_tonight is 1. Plain English, no emojis.`

const LETTER = `It is 7:00 and your night is over. You get your own log of the night. Write a short letter to the people of Weimar about it: what you did, why, and what stays with you. Then choose the one place from the list that you will guard from now on, for good, and make the end of the letter lead to it.

letter: 40 to 55 words, never more than 60, in your own voice, no greeting line and no signature. Use only what is in your log: never invent events, people or place names. If you mention a number or an hour, it must be one from your log. Never call a lamp your last one. Plain English, no emojis.`

const text = (v, max) => typeof v === 'string' && v.trim().length > 0 && v.length <= max
const placeList = (v) => Array.isArray(v) && v.length <= 3 && v.every((p) => text(p?.name, 90) && Number.isFinite(p.walks))

function validFacts(f) {
  return (
    Number.isInteger(f?.hour) && f.hour >= 0 && f.hour < 24 &&
    ['weekday', 'weekend'].includes(f.day) &&
    Number.isInteger(f.lampsLeft) && f.lampsLeft >= 0 && f.lampsLeft <= 4 &&
    text(f.change, 200) &&
    placeList(f.busiest) && placeList(f.emptiest) &&
    Array.isArray(f.actions) && f.actions.length > 0 && f.actions.every((a) => ACTIONS.includes(a)) &&
    f.mood in MOODS &&
    logList(f.last)
  )
}

const logList = (v) =>
  Array.isArray(v) && v.length <= 5 &&
  v.every((l) => ACTIONS.includes(l?.action) && Number.isInteger(l.hour) && (l.place === null || text(l.place, 90)) && text(l.reason, 240) && typeof l.speech === 'string' && l.speech.length <= 120)

const validLetter = (f) =>
  f?.letter === true && f.mood in MOODS && logList(f.log) && f.log.length > 0 &&
  Array.isArray(f.places) && f.places.length > 0 && f.places.length <= 6 && f.places.every((p) => text(p, 90))

// Every action together with a place it may happen at, so he can't pick any other. What he
// did at a place in his last actions is left out, so he can't repeat it.
function choicesFor({ actions, busiest, emptiest, last }) {
  const places = { light_lamp: emptiest, complain: busiest }
  return actions.flatMap((action) =>
    places[action]
      ? places[action]
          .filter(({ name }) => !last.some((l) => l.action === action && l.place === name))
          .map(({ name }) => ({ key: `${action} at ${name}`, action, place: name }))
      : [{ key: action, action, place: null }],
  )
}

const say = (walks) => (walks < 10 ? 'under 10 walks per hour' : `${walks} walks per hour`)
const short = (s, max) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s)
const sentences = (s) => s.trim().match(/[^.!?]+(?:[.!?]+["”’']?|$)\s*/g) ?? []

// Every number in a text, written in digits or in words. "One" is left out: "no one".
const UNITS = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ')
const TENS = ['twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']
function numbersIn(s) {
  const words = s.toLowerCase().replace(/forty years/g, '') // his years of service
  const found = (words.match(/\d+/g) ?? []).map(Number)
  const pattern = new RegExp(`\\b(?:(${TENS.join('|')})(?:[- ](${UNITS.slice(1, 10).join('|')}))?|(${UNITS.slice(2).join('|')}))\\b`, 'g')
  for (const [, tens, unit, small] of words.matchAll(pattern)) {
    found.push(tens ? (TENS.indexOf(tens) + 2) * 10 + (unit ? UNITS.indexOf(unit) : 0) : UNITS.indexOf(small))
  }
  return found
}

// Leaves out every sentence with a number that wasn't in his facts.
function onlyTrueNumbers(s, facts, hours, more = []) {
  const known = new Set([...(JSON.stringify(facts).match(/\d+/g) ?? []).map(Number), ...hours, ...hours.map((h) => h % 12 || 12), ...more])
  return sentences(s).filter((part) => numbersIn(part).every((n) => known.has(n))).join('').trim()
}

// Used when his own reason had to be left out.
const PLAIN_REASON = {
  light_lamp: 'That place is too dark and empty for my liking.',
  complain: 'Too many feet for this hour.',
  ring_bell: 'It is late, and the city should sleep.',
  do_nothing: 'Nothing here is worth my trouble.',
}

async function decide(facts, signal) {
  const choices = choicesFor(facts)
  const { hour, day, mood, busiest, emptiest, last, lampsLeft, change } = facts
  const input = {
    time: `${hour}:00, ${day}`,
    busiest_places: busiest.map((p) => `${p.name}: ${say(p.walks)}`),
    emptiest_places_emptiest_first: emptiest.map((p) => `${p.name}: ${say(p.walks)}`),
    since_your_last_look: change,
    lamps_left_tonight: lampsLeft,
    your_last_actions_oldest_first: last,
    choices: choices.map((c) => c.key),
  }
  const fields = { choice: { type: 'string', enum: input.choices }, speech: { type: 'string' }, reason: { type: 'string' } }
  const { choice, speech, reason } = await askClaude([WHO, MOODS[mood], rulesFor(mood)].join('\n\n'), fields, input, signal)
  const picked = choices.find((c) => c.key === choice)
  if (!picked || !text(reason, 2000)) throw new Error('Claude gave an answer that is not allowed')
  const checked = (s) => onlyTrueNumbers(String(s ?? ''), input, [hour], [4 - lampsLeft, 5 - lampsLeft, lampsLeft - 1, 4])
  return {
    action: picked.action,
    place: picked.place,
    speech: short(checked(speech), 110),
    reason: short(sentences(checked(reason))[0]?.trim() ?? PLAIN_REASON[picked.action], 160),
  }
}

async function writeLetter({ mood, log, places }, signal) {
  const input = { your_log: log.map((l) => ({ ...l, hour: `${l.hour}:00` })), places }
  const fields = { letter: { type: 'string' }, place: { type: 'string', enum: places } }
  const answer = await askClaude([WHO, LETTER, MOODS[mood]].join('\n\n'), fields, input, signal)
  if (!places.includes(answer.place) || !text(answer.letter, 4000)) throw new Error('Claude gave an answer that is not allowed')
  // At most 60 words, ending with a full sentence.
  let letter = ''
  for (const part of sentences(onlyTrueNumbers(answer.letter.replace(/\s+/g, ' '), input, [7, ...log.map((l) => l.hour)], [log.filter((l) => l.action === 'light_lamp').length, 4]))) {
    if ((letter + part).trim().split(/\s+/).length > 60) break
    letter += part
  }
  if (!letter.trim()) throw new Error('Claude gave an empty letter')
  return { letter: letter.trim(), place: answer.place }
}

// One question to Claude. `fields` are the parts of the answer, all of them required.
function askClaude(system, fields, input, signal) {
  const schema = { type: 'object', additionalProperties: false, required: Object.keys(fields), properties: fields }
  const args = [
    '-p', '--safe-mode', '--tools', '', '--model', 'haiku', '--effort', 'low',
    '--output-format', 'json', '--no-session-persistence',
    '--system-prompt', system, '--json-schema', JSON.stringify(schema),
  ]
  // Without this key, claude uses your Claude login.
  const { ANTHROPIC_API_KEY, ...env } = process.env
  return new Promise((resolve, reject) => {
    const child = spawn('claude', args, { cwd: tmpdir(), env, signal, timeout: TIMEOUT_MS, stdio: ['pipe', 'pipe', 'ignore'] })
    let out = ''
    child.stdout.on('data', (d) => (out += d))
    child.stdin.on('error', () => {})
    child.stdin.end(JSON.stringify(input))
    child.on('error', (e) => reject(new Error(e.code === 'ENOENT' ? 'the claude command was not found' : 'the claude command did not run')))
    child.on('close', (code, killedBy) => {
      if (killedBy) return reject(new Error('Claude took too long'))
      let answer
      try {
        answer = JSON.parse(out)
      } catch {
        return reject(new Error('Claude gave no readable answer'))
      }
      if (answer.is_error || code !== 0) return reject(new Error(String(answer.result || 'Claude reported an error').slice(0, 160)))
      resolve(answer.structured_output ?? {})
    })
  })
}

const readBody = async (req) => {
  let body = ''
  for await (const chunk of req) {
    body += chunk
    if (body.length > MAX_BODY) throw new Error('too large')
  }
  return JSON.parse(body)
}

export default function watchman() {
  let lastStart = -Infinity
  let busy = false
  async function handle(req, res) {
    const send = (status, data) => {
      if (res.destroyed) return
      res.statusCode = status
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify(data))
    }
    // Only this page, on this laptop. The JSON type keeps other websites from posting here.
    const host = req.headers.host ?? ''
    const local = LOCAL.includes(host.replace(/:\d+$/, '')) && /^(::1|127\.|::ffff:127\.)/.test(req.socket.remoteAddress ?? '')
    if (!local || req.headers.origin !== `http://${host}`) return send(403, { error: 'only the page on localhost may ask' })
    if (req.method !== 'POST' || !/^application\/json\b/.test(req.headers['content-type'] ?? '')) return send(405, { error: 'POST JSON only' })
    let facts
    try {
      facts = await readBody(req)
    } catch {
      return send(400, { error: 'the request was not readable' })
    }
    const work = validLetter(facts) ? writeLetter : validFacts(facts) ? decide : null
    if (!work) return send(400, { error: 'the request was not complete' })
    const wait = lastStart + GAP_MS - Date.now()
    if (busy || wait > 0) return send(429, { retryMs: Math.max(1000, wait) })

    busy = true
    lastStart = Date.now()
    const stop = new AbortController()
    res.on('close', () => stop.abort()) // the page went away or was hidden
    try {
      send(200, await work(facts, stop.signal))
    } catch (e) {
      send(502, { error: e.message })
    } finally {
      busy = false
    }
  }
  return {
    name: 'night-watchman',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/api/watchman', handle)
    },
  }
}
