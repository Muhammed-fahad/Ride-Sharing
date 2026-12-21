import { key } from './model.js'

// A small, inspectable alias list. Transliteration of arbitrary addresses is
// intentionally out of scope. A matched stop always retains its posted label.
const aliases = new Map([
  ['marathalli', 'marathahalli'], ['marathahali', 'marathahalli'],
  ['bangalore', 'bengaluru'], ['blr', 'bengaluru'],
  ['rd', 'road'], ['jn', 'junction'], ['stn', 'station'],
  ['apt', 'apartments'], ['apts', 'apartments'], ['apartment', 'apartments'],
  ['sch', 'school'], ['clg', 'college'], ['univ', 'university'],
  ['hosp', 'hospital'], ['ctr', 'centre'], ['center', 'centre'],
  ['sec', 'sector'], ['blk', 'block'],
  ['ಬೆಂಗಳೂರು', 'bengaluru'], ['ವೈಟ್ಫೀಲ್ಡ್', 'whitefield'],
  ['ಮಾರತಹಳ್ಳಿ', 'marathahalli'], ['ಮಾರತ್ತಹಳ್ಳಿ', 'marathahalli'], ['ಮರತ್ತಹಳ್ಳಿ', 'marathahalli'],
  ['ಹೂಡಿ', 'hoodi'], ['ಬೆಳ್ಳಂದೂರು', 'bellandur'], ['ಇಂದಿರಾನಗರ', 'indiranagar'],
  ['ಜಯನಗರ', 'jayanagar'], ['ಕೋರಮಂಗಲ', 'koramangala'], ['ಶಾಲೆ', 'school'],
  ['ಕಾಲೇಜು', 'college'], ['ಲೇಔಟ್', 'layout'],
  ['ಎಚ್ಎಸ್ಆರ್', 'hsr'], ['ಮೆಟ್ರೋ', 'metro'], ['ನಿಲ್ದಾಣ', 'station']
])
const placeTypes = new Set([
  'school', 'college', 'mall', 'layout', 'apartments', 'hospital', 'university',
  'hotel', 'temple', 'airport', 'office', 'park', 'campus', 'metro', 'market',
  'station', 'bus', 'railway', 'residency', 'complex', 'plaza', 'tower'
])
const generic = new Set([
  ...placeTypes, 'road', 'street', 'main', 'junction', 'near', 'the', 'at', 'in',
  'gate', 'stop', 'bengaluru', 'sector', 'phase', 'block', 'stage', 'cross'
])

export function tokens(text) {
  const normalized = key(text).normalize('NFKC')
    .replace(/[\u200c\u200d]/g, '')
    .replace(/[೦-೯]/g, c => String(c.charCodeAt(0) - 0x0ce6))
    .replace(/(\d+)(?:st|nd|rd|th)\b/g, '$1')
    .replace(/\b[a-z](?:[.\s]+[a-z]\b)+/g, s => s.replace(/[.\s]/g, ''))
  return (normalized.match(/[\p{L}\p{M}]+|\p{N}+/gu) || [])
    .map(word => aliases.get(word) || word)
}

// Adjacent transpositions count as one edit. Inputs are bounded by the app's
// 50-character stop limit. Keep only the previous two rows.
function edits(a, b) {
  let prev = Array.from({length: b.length + 1}, (_, i) => i), older
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + Number(a[i - 1] !== b[j - 1]))
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        row[j] = Math.min(row[j], older[j - 2] + 1)
    }
    older = prev
    prev = row
  }
  return prev[b.length]
}

function wordScore(q, w) {
  if (q === w) return 95
  if (/\p{N}/u.test(q + w)) return 0
  if (q.length >= 2 && w.startsWith(q)) return 77
  const max = q.length >= 7 ? 2 : q.length >= 4 ? 1 : 0
  if (!max || Math.abs(q.length - w.length) > max) return 0
  const d = edits(q, w)
  return d <= max ? 66 - 8 * d : 0
}

const numbered = new Set(['gate', 'sector', 'phase', 'block', 'stage', 'terminal', 'platform', 'tower', 'exit', 'cross', 'main'])
const isNumber = word => /^\p{N}+$/u.test(word)
function numberTag(words, i) {
  // In "sector 1 gate 2", the 1 belongs to sector, never to gate.
  const tag = numbered.has(words[i - 1]) ? words[i - 1] : words[i + 1]
  return numbered.has(tag) ? tag : undefined
}
function hasConflict(q, words) {
  // Compare explicit descriptors before fuzzy scoring. A shared proper noun
  // does not make different institutions or opposite gates interchangeable.
  for (const [i, word] of q.entries()) {
    if (placeTypes.has(word) && !words.includes(word)) return true
    if (!isNumber(word)) continue
    if (!words.includes(word)) return true
    const tag = numberTag(q, i)
    if (tag && !words.some((w, j) => w === word && numberTag(words, j) === tag)) return true
  }
  return false
}

export function relevance(query, label) {
  if (!key(query)) return 1
  const q = tokens(query), words = tokens(label)
  if (!q.length || !words.length) return 0
  if (key(query) === key(label)) return 110
  const typed = q.join(''), compact = words.join('')
  if (compact === typed && q.filter(isNumber).join('|') === words.filter(isNumber).join('|')) return 105
  if (hasConflict(q, words)) return 0
  const important = q.filter(x => !generic.has(x))
  if (!important.length) return 0
  if (!q.some(isNumber) && typed.length >= 3 && compact.startsWith(typed)) return 90
  const scores = important.map(x => Math.max(0, ...words.map(y => wordScore(x, y))))
  if (scores.includes(0)) return 0
  const extras = q.filter(x => generic.has(x))
  const matching = extras.filter(x => words.includes(x)).length
  return scores.reduce((a, b) => a + b, 0) / scores.length +
    matching * 2 - (extras.length - matching) * 8 - Math.abs(words.length - q.length)
}

// The caller supplies only labels from eligible routes. Never add labels from
// the alias dictionary or return a normalized string for a booking action.
export function placeChoices(query, labels) {
  if (!key(query)) return []
  const ranked = new Map()
  for (const label of labels) {
    const id = key(label)
    if (!id || ranked.has(id)) continue
    const score = relevance(query, label)
    if (score > 0) ranked.set(id, {label, score})
  }
  return [...ranked.values()].sort((a,b) => b.score - a.score || a.label.localeCompare(b.label, 'en-IN')).map(x => x.label)
}
