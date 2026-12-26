import { key } from "./model.js"
import { relevance } from "./places.js"

// Do not use a global place index. Suggestions are scoped by the caller and
// saved names are private to the current user. Never rewrite a posted name.
export function stopOptions(value, suggestions = [], saved = [], maxLength = 50) {
  const query = key(value)
  const rows = new Map()
  for (const source of [suggestions, saved]) {
    if (!Array.isArray(source)) continue
    for (const label of source) {
      if (typeof label !== "string" || label.length > maxLength || !key(label)) continue
      const id = key(label)
      const row = rows.get(id) || { label, saved: false }
      if (source === saved) row.saved = true
      rows.set(id, row)
    }
  }
  const results = []
  for (const [id,row] of rows) {
    const score = !query ? 1 : query.length === 1 && id.startsWith(query)
      ? 75 : relevance(query, row.label)
    if (score > 0) results.push({...row, score})
  }
  return results.sort((a,b) => b.score - a.score || Number(b.saved) - Number(a.saved))
    .slice(0,6)
}

// No implicit first choice. Tab leaves free text intact, Enter only chooses
// an explicitly highlighted stop.
export function moveOption(index, count, direction) {
  if (!count) return -1
  if (index < 0 || index >= count) return direction > 0 ? 0 : count - 1
  return (index + direction + count) % count
}

export function popupGeometry(rect, viewport) {
  const pad = 10
  const width = Math.max(0, Math.min(Math.max(rect.width, 292), viewport.width - pad*2))
  const left = Math.max(pad, Math.min(rect.left, viewport.width - width - pad))
  const above = rect.top - viewport.top - pad
  const below = viewport.top + viewport.height - rect.bottom - pad
  const up = below < 240 && above > below
  return {
    width, left, top:up ? rect.top - 6 : rect.bottom + 6,
    transform:up ? "translateY(-100%)" : "none",
    maxHeight:Math.max(0, Math.min(338, (up ? above : below) - 6)),
  }
}

// Suggest edits only from the caller's own vocabulary, never from ride rows.
// Keep an exact or ambiguous input unchanged. The rider confirms the new pair.
export function routeSuggestion(from,to,labels,saved=[]){
  function closest(input){
    if(key(input).length<3)return input
    const [best,next]=stopOptions(input,labels,saved)
    if(!best || best.score<50 || best.score===next?.score || key(input)===key(best.label))return input
    return best.label
  }
  const start=closest(from),end=closest(to)
  if((start===from&&end===to)||!key(start)||!key(end)||key(start)===key(end))return null
  return {from:start,to:end}
}
