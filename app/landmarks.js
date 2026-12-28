import approved from "./public-landmarks.json" with {type:"json"}
import {mapLandmarks} from "./pickup-map.js"

// Never copy coordinates from someone else's ride or the device position.
// Hosted anchors use the chosen community and its approved public catalogue.
export function pickupLandmarks(group,live){
  if(!group)return []
  if(!live)return [
    {name:"Campus gate",point:[.01,.005]},
    {name:"Visitor entrance",point:[.006,.009]},
    {name:"Bus shelter",point:[.014,.001]},
    {name:"Transit plaza",point:[.003,-.003]}
  ]
  const nearby=approved.filter(place=>place.group===group.gid&&typeof group.gid==="string")
  return mapLandmarks([{name:group.co,point:[group.lat,group.lng]},...nearby]).slice(0,24)
}
