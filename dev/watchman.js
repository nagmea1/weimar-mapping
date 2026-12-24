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

const CHARACTER = `You are the night watchman of Weimar. You are old, grumpy and caring. You love silence, and empty places worry you: someone might walk there alone in the dark. You have done this for forty years and talk in short, dry sentences.

You get the hour, the 3 busiest and 3 emptiest places, what changed since your last look, how many lamps you have left, and your last actions. The numbers come from a model of the city. Decide in this order and take the first that fits:
1. Nothing really changed since your last look: do_nothing, and let the reason itself be a grumble about it.
2. It is 22:00 or later and a busy place still has 10 or more walks per hour: that is a crowd at this hour, and it annoys you more than any empty place worries you. complain there.
3. It is late, the streets have gone quiet or people ought to be in bed, and you still have your bell: ring_bell, and say why the city should sleep now. You have one ring a night.
4. It is dark and an empty place truly worries you: light_lamp there. You carry only 4 lamps for the whole night, so keep some for the lonely hours. If you lit one last time, wait unless this place worries you more.
5. By day, complain only about a real crowd, 150 walks per hour or more.
6. Otherwise do_nothing, and grumble.
If a choice is not on your list, you can't take it: go on to the next.
Look at your last actions. Don't do the same thing for the same reason again, and never reuse the words of their speech or reason.

speech: what you mutter, at most 10 words. reason: one short sentence of at most 14 words, in your own voice, saying why you did it. Use only the facts you are given: never invent events, people, place names, seasons or weather. Plain English, no emojis.`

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
    Array.isArray(f.last) && f.last.length <= 5 &&
    f.last.every((l) => ACTIONS.includes(l?.action) && Number.isInteger(l.hour) && (l.place === null || text(l.place, 90)) && text(l.reason, 240) && typeof l.speech === 'string' && l.speech.length <= 120)
  )
}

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

function askClaude(facts, choices, signal) {
  const schema = {
    type: 'object',
    additionalProperties: false,
    required: ['choice', 'speech', 'reason'],
    properties: {
      choice: { type: 'string', enum: choices.map((c) => c.key) },
      speech: { type: 'string' },
      reason: { type: 'string' },
    },
  }
  const args = [
    '-p', '--safe-mode', '--tools', '', '--model', 'haiku', '--effort', 'low',
    '--output-format', 'json', '--no-session-persistence',
    '--system-prompt', CHARACTER, '--json-schema', JSON.stringify(schema),
  ]
  // Without this key, claude uses your Claude login.
  const { ANTHROPIC_API_KEY, ...env } = process.env
  const { hour, day, busiest, emptiest, last, lampsLeft, change } = facts
  const input = {
    time: `${hour}:00, ${day}`,
    busiest_places: busiest.map((p) => `${p.name}: ${p.walks} walks per hour`),
    emptiest_places: emptiest.map((p) => `${p.name}: ${p.walks} walks per hour`),
    since_your_last_look: change,
    lamps_left_tonight: lampsLeft,
    your_last_actions_oldest_first: last,
    choices: choices.map((c) => c.key),
  }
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
      const { choice, speech, reason } = answer.structured_output ?? {}
      const picked = choices.find((c) => c.key === choice)
      if (!picked || !text(reason, 2000)) return reject(new Error('Claude gave an answer that is not allowed'))
      const short = (s, max) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s)
      resolve({ action: picked.action, place: picked.place, speech: short(String(speech ?? '').trim(), 90), reason: short(firstSentence(reason.trim()), 140) })
    })
  })
}

const firstSentence = (s) => s.match(/^.+?[.!?](?=\s|$)/s)?.[0] ?? s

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
    if (!validFacts(facts)) return send(400, { error: 'the request was not complete' })
    const wait = lastStart + GAP_MS - Date.now()
    if (busy || wait > 0) return send(429, { retryMs: Math.max(1000, wait) })

    busy = true
    lastStart = Date.now()
    const stop = new AbortController()
    res.on('close', () => stop.abort()) // the page went away or was hidden
    try {
      send(200, await askClaude(facts, choicesFor(facts), stop.signal))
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
