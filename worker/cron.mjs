// Expressions cron à cinq champs (minute, heure, jour du mois, mois, jour de la semaine), en UTC.
// Lu par l'application (validation, prochaines exécutions) et par le worker (planification) : aucune dépendance.
//
// Syntaxe : « * », nombre, liste « 1,15 », intervalle « 1-5 », pas « */10 » ou « 10-40/5 », noms de mois (jan…dec) et de jours (sun…sat),
// raccourcis @hourly @daily @weekly @monthly @yearly. Comme cron : si le jour du mois ET le jour de la semaine sont restreints,
// il suffit que l'un des deux corresponde (comportement de cron).

const ALIASES = {
  '@hourly': '0 * * * *',
  '@daily': '0 0 * * *',
  '@midnight': '0 0 * * *',
  '@weekly': '0 0 * * 0',
  '@monthly': '0 0 1 * *',
  '@yearly': '0 0 1 1 *',
  '@annually': '0 0 1 1 *',
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']

const FIELDS = [
  { name: 'minute', min: 0, max: 59 },
  { name: 'hour', min: 0, max: 23 },
  { name: 'day of month', min: 1, max: 31 },
  { name: 'month', min: 1, max: 12, names: MONTHS, offset: 1 },
  { name: 'day of week', min: 0, max: 7, names: DAYS, offset: 0 },
]

function parseValue(text, field) {
  if (/^\d+$/.test(text)) return Number(text)
  const index = field.names?.indexOf(text.toLowerCase()) ?? -1
  if (index >= 0) return index + field.offset
  throw new Error(`"${text}" is not valid in the ${field.name} field`)
}

function parseField(source, field) {
  const values = new Set()
  for (const part of source.split(',')) {
    if (!part) throw new Error(`empty item in the ${field.name} field`)
    const [range, stepText, extra] = part.split('/')
    if (extra !== undefined) throw new Error(`too many "/" in the ${field.name} field`)
    let step = 1
    if (stepText !== undefined) {
      if (!/^\d+$/.test(stepText) || Number(stepText) < 1) throw new Error(`the step "${stepText}" is not valid in the ${field.name} field`)
      step = Number(stepText)
    }
    let from
    let to
    if (range === '*') {
      from = field.min
      to = field.name === 'day of week' ? 6 : field.max
    } else if (range.includes('-')) {
      const [a, b, more] = range.split('-')
      if (more !== undefined || !a || !b) throw new Error(`"${range}" is not a valid range in the ${field.name} field`)
      from = parseValue(a, field)
      to = parseValue(b, field)
      if (from > to) throw new Error(`the range "${range}" is backwards in the ${field.name} field`)
    } else {
      from = parseValue(range, field)
      // « 5/15 » : à partir de 5, toutes les 15 unités
      to = stepText !== undefined ? (field.name === 'day of week' ? 6 : field.max) : from
    }
    if (from < field.min || to > field.max) throw new Error(`${field.name} must be between ${field.min} and ${field.max}`)
    for (let value = from; value <= to; value += step) values.add(field.name === 'day of week' && value === 7 ? 0 : value)
  }
  return values
}

/** Analyse une expression ; lève une erreur lisible si elle est invalide. */
export function parseCron(expression) {
  const text = String(expression ?? '').trim().replace(/\s+/g, ' ')
  if (!text) throw new Error('the schedule is empty')
  if (text.length > 100) throw new Error('the schedule is too long')
  const expanded = ALIASES[text.toLowerCase()] ?? text
  const parts = expanded.split(' ')
  if (parts.length !== 5) throw new Error('use five fields: minute hour day-of-month month day-of-week')
  const [minute, hour, dom, month, dow] = parts.map((part, index) => parseField(part, FIELDS[index]))
  return {
    minute,
    hour,
    dom,
    month,
    dow,
    // Comme cron : un champ qui commence par « * » n'est pas une restriction (les deux jours doivent alors correspondre)
    domStar: parts[2].startsWith('*'),
    dowStar: parts[4].startsWith('*'),
    source: text,
  }
}

function dayMatches(cron, date) {
  const domOk = cron.dom.has(date.getUTCDate())
  const dowOk = cron.dow.has(date.getUTCDay())
  return cron.domStar || cron.dowStar ? domOk && dowOk : domOk || dowOk
}

/** Première exécution strictement après `from` (une date), en UTC ; null si aucune dans les 5 ans. */
export function nextRun(expression, from = new Date()) {
  const cron = typeof expression === 'string' ? parseCron(expression) : expression
  const date = new Date(from.getTime())
  date.setUTCSeconds(0, 0)
  date.setUTCMinutes(date.getUTCMinutes() + 1)
  const limit = from.getTime() + 5 * 366 * 24 * 60 * 60_000

  while (date.getTime() <= limit) {
    if (!cron.month.has(date.getUTCMonth() + 1)) {
      date.setUTCMonth(date.getUTCMonth() + 1, 1)
      date.setUTCHours(0, 0, 0, 0)
      continue
    }
    if (!dayMatches(cron, date)) {
      date.setUTCDate(date.getUTCDate() + 1)
      date.setUTCHours(0, 0, 0, 0)
      continue
    }
    if (!cron.hour.has(date.getUTCHours())) {
      date.setUTCHours(date.getUTCHours() + 1, 0, 0, 0)
      continue
    }
    if (!cron.minute.has(date.getUTCMinutes())) {
      date.setUTCMinutes(date.getUTCMinutes() + 1, 0, 0)
      continue
    }
    return date
  }
  return null
}

/** Les `count` prochaines exécutions. */
export function nextRuns(expression, count, from = new Date()) {
  const cron = parseCron(expression)
  const runs = []
  let cursor = from
  for (let index = 0; index < count; index++) {
    const next = nextRun(cron, cursor)
    if (!next) break
    runs.push(next)
    cursor = next
  }
  return runs
}

/** Plus petit écart, en minutes, entre deux exécutions successives (sur les 30 prochaines). Infini si une seule exécution a lieu. */
export function minGapMinutes(expression, from = new Date()) {
  const runs = nextRuns(expression, 30, from)
  let gap = Infinity
  for (let index = 1; index < runs.length; index++) gap = Math.min(gap, (runs[index].getTime() - runs[index - 1].getTime()) / 60_000)
  return gap
}

/** Description courte en anglais, pour l'interface. */
export function describeCron(expression) {
  let cron
  try { cron = parseCron(expression) } catch { return '' }
  const [minute, hour, dom, month, dow] = cron.source.toLowerCase().startsWith('@') ? ALIASES[cron.source.toLowerCase()].split(' ') : cron.source.split(' ')
  const pad = (value) => String(value).padStart(2, '0')
  if (cron.source === '* * * * *') return 'Every minute'
  if (/^\*\/\d+$/.test(minute) && hour === '*' && dom === '*' && month === '*' && dow === '*') return `Every ${minute.slice(2)} minutes`
  if (/^\d+$/.test(minute) && hour === '*' && dom === '*' && month === '*' && dow === '*') return `Every hour at minute ${Number(minute)}`
  if (/^\d+$/.test(minute) && /^\d+$/.test(hour) && dom === '*' && month === '*' && dow === '*') return `Every day at ${pad(hour)}:${pad(minute)} UTC`
  if (/^\d+$/.test(minute) && /^\d+$/.test(hour) && dom === '*' && month === '*' && /^\d$/.test(dow)) return `Every ${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][Number(dow) % 7]} at ${pad(hour)}:${pad(minute)} UTC`
  if (/^\d+$/.test(minute) && /^\d+$/.test(hour) && /^\d+$/.test(dom) && month === '*' && dow === '*') return `On day ${Number(dom)} of each month at ${pad(hour)}:${pad(minute)} UTC`
  return ''
}
