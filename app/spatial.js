import {metres} from "./geo.js"

const earth = 6371000 // same spherical radius as metres()
const cell = 2500
const radians = Math.PI / 180

function valid(point) {
  return Array.isArray(point) && point.length === 2 &&
    Number.isFinite(point[0]) && Math.abs(point[0]) <= 90 &&
    Number.isFinite(point[1]) && Math.abs(point[1]) <= 180
}

// Project onto the Earth-centred sphere so adjacent points stay neighbours
// across ±180° longitude and around both poles.
function xyz([lat, lng]) {
  const horizontal = earth * Math.cos(lat * radians)
  return [horizontal * Math.cos(lng * radians), horizontal * Math.sin(lng * radians),
    earth * Math.sin(lat * radians)]
}

// All signed cell indices are in [-2551, 2551], so this integer packing
// is collision-free and comfortably inside the safe integer range.
function bucket(x,y,z) {
  return x + 8192 * (y + 8192 * z)
}

// Supply a single immutable, authorized snapshot. Rebuild on scope or data
// changes. The index contains public pickups only and never stores query fixes.
export function pickupIndex(rows) {
  const grid = new Map()
  if (Array.isArray(rows)) rows.forEach((ride, order) => {
    if (!Array.isArray(ride?.pins)) return
    const point = ride.pins[0]
    if (!valid(point)) return
    const [x,y,z] = xyz(point)
    const id = bucket(Math.floor(x/cell), Math.floor(y/cell), Math.floor(z/cell))
    if (!grid.has(id)) grid.set(id, [])
    grid.get(id).push({ride, order, point})
  })

  return function nearby(point, radiusMetres) {
    if (!valid(point) || !Number.isFinite(radiusMetres) ||
        radiusMetres <= 0 || radiusMetres > 5000) return []
    // Each axis difference is bounded by chord length, which is at most
    // great-circle distance. A millimetre guards cell edges against floating
    // point drift. Only the unpadded distance decides inclusion.
    const pad = radiusMetres + .001
    const centre = xyz(point)
    const low = centre.map(v => Math.floor((v-pad)/cell))
    const high = centre.map(v => Math.floor((v+pad)/cell))
    const hits = []
    for (let x=low[0]; x<=high[0]; x++)
      for (let y=low[1]; y<=high[1]; y++)
        for (let z=low[2]; z<=high[2]; z++) {
          const candidates = grid.get(bucket(x,y,z))
          if (!candidates) continue
          for (const row of candidates) {
            if (metres(point,row.point) <= radiusMetres) hits.push(row)
          }
        }
    return hits.sort((a,b) => a.order-b.order).map(row => row.ride)
  }
}
