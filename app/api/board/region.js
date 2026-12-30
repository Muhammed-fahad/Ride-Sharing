import {areaPoint,radii} from "../../nearby.js"

// Conservative spherical cap around the same rounded area used for final
// matching. Never treat a bounding rectangle as permission or exact distance.
export function bounds(query) {
  const p=query?.area
  if(query?.mode!=="nearby"||query.kind!=="request"||!radii.includes(query.radius)||
    !Array.isArray(p)||p.length!==2||!p.every(Number.isFinite)||
    Math.abs(p[0])>90||Math.abs(p[1])>180)return null
  const [lat,lon]=areaPoint(p)
  const rad=Math.PI/180, angle=query.radius/6350
  const dy=angle/rad
  const dx=Math.abs(lat)+dy>=90?180:Math.asin(Math.min(1,Math.sin(angle)/Math.cos(lat*rad)))/rad
  return [lat-dy,lat+dy,lon,dx]
}

// Retain the full child reservations needed for occupied seats, pending holds
// and participant access. This filter applies only to open discovery parents.
export const geographicCandidates=`
  AND (json_extract(payload,'$.parentRide') IS NOT NULL
    OR json_extract(payload,'$.status') IS NOT NULL
    OR rowid IN (SELECT rowid FROM community_records
    WHERE id GLOB 'rides/*' AND json_extract(payload,'$.limit')=0
      AND json_extract(payload,'$.p.gid') IN memberships
      AND json_extract(payload,'$.kind')='request' AND json_extract(payload,'$.allowNearby')=1
      AND json_extract(payload,'$.pins[0][0]') BETWEEN ?6 AND ?7
      AND (abs(json_extract(payload,'$.pins[0][1]')-?8)<=?9
        OR abs(json_extract(payload,'$.pins[0][1]')-?8)>=360-?9)))`
