// Small operator-provided networks only. Pins must match public nodes exactly:
// guessing a nearby junction could route a rider across an inaccessible barrier.
// nodes[i] = [lat, lng] rounded to three decimal places.
// edges[i] = [fromIndex, toIndex, metres, carSeconds, bikeSeconds] (directed).
// Use null for a prohibited mode. Distances and times are positive whole units.
function key(point) {
  if (!Array.isArray(point) || point.length !== 2) return null;
  const [lat, lng] = point;
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat)>90 || Math.abs(lng)>180 ||
      Number(lat.toFixed(3)) !== lat || Number(lng.toFixed(3)) !== lng) return null;
  return lat + "," + lng;
}

function network(graph, vehicle) {
  const {nodes, edges} = graph ?? {};
  if (!Array.isArray(nodes) || nodes.length < 2 || nodes.length > 10000 ||
      !Array.isArray(edges) || !edges.length || edges.length > 50000) return null;
  const index = new Map(), outgoing = [];
  for (const point of nodes) {
    const id = key(point);
    if (id === null || index.has(id)) return null;
    index.set(id, outgoing.length);
    outgoing.push([]);
  }
  const validNode = n => Number.isInteger(n) && n >= 0 && n < nodes.length;
  const positive = n => Number.isInteger(n) && n > 0 && n <= 1e9;
  for (const edge of edges) {
    if (!Array.isArray(edge) || edge.length !== 5) return null;
    const [from,to,metres,car,bike] = edge;
    if (!validNode(from) || !validNode(to) || from === to || !positive(metres) ||
        (car === null && bike === null) || (car !== null && !positive(car)) ||
        (bike !== null && !positive(bike))) return null;
    const seconds = vehicle === "Car" ? car : bike;
    if (seconds !== null) outgoing[from].push({to,metres,seconds});
  }
  return {index,outgoing};
}

// Dijkstra with distance as the tiebreaker for equally fast routes.
const better = (a,b) => a.seconds < b.seconds ||
  (a.seconds === b.seconds && a.metres < b.metres);
function push(heap, item) {
  let i = heap.length;
  while (i) {
    const parent = (i-1) >> 1;
    if (!better(item, heap[parent])) break;
    heap[i] = heap[parent];
    i = parent;
  }
  heap[i] = item;
}
function pop(heap) {
  const first = heap[0], last = heap.pop();
  if (heap.length) {
    let i = 0;
    while (2*i+1 < heap.length) {
      let child = 2*i+1;
      if (child+1 < heap.length && better(heap[child+1],heap[child])) child++;
      if (!better(heap[child],last)) break;
      heap[i] = heap[child];
      i = child;
    }
    heap[i] = last;
  }
  return first;
}
function fastest(outgoing, from, to) {
  const initial = {to:from, seconds:0, metres:0};
  const best = new Array(outgoing.length), queue = [initial];
  best[from] = initial;
  while (queue.length) {
    const current = pop(queue);
    if (current !== best[current.to]) continue;
    if (current.to === to) return current;
    for (const edge of outgoing[current.to]) {
      const next = {to:edge.to, seconds:current.seconds+edge.seconds,
        metres:current.metres+edge.metres};
      if (!best[next.to] || better(next,best[next.to])) {
        best[next.to] = next;
        push(queue,next);
      }
    }
  }
  return to === undefined ? best : null;
}

// A compiled lookup snapshots one vehicle's directed graph. Keep the cache
// local and bounded. Several potential passengers share the same origin.
export function compileTrips(graph,vehicle) {
  const net = (vehicle==="Car" || vehicle==="Bike") && network(graph,vehicle);
  if (!net) return () => null;
  const cache = new Map();
  return pins => {
    if (!Array.isArray(pins) || pins.length<2 || pins.length>5) return null;
    const nodes = [];
    for (const pin of pins) {
      const n = net.index.get(key(pin));
      if (n===undefined) return null;
      if (pins.length>2 && nodes.includes(n)) return null;
      nodes.push(n);
    }
    let seconds = 0;
    for (let i=1;i<nodes.length;i++) {
      const from = nodes[i-1];
      if (from===nodes[i]) continue;
      let best = cache.get(from);
      if (!best) {
        best = fastest(net.outgoing,from);
        if (cache.size>=8) cache.delete(cache.keys().next().value);
        cache.set(from,best);
      }
      const leg = best[nodes[i]];
      if (!leg) return null;
      seconds += leg.seconds;
    }
    return seconds;
  };
}

export function tripSeconds(pins,graph,vehicle) {
  return compileTrips(graph,vehicle)(pins);
}

export function estimateRoadTrip(pins, graph, vehicle) {
  return roadPlan(pins,graph,vehicle)?.estimate ?? null;
}

export function roadPlan(pins, graph, vehicle) {
  if (!Array.isArray(pins) || pins.length < 2 || pins.length > 4 ||
      (vehicle !== "Car" && vehicle !== "Bike")) return null;
  const net = network(graph,vehicle);
  if (!net) return null;
  const stops = [];
  for (const pin of pins) {
    const node = net.index.get(key(pin));
    if (node === undefined || stops.includes(node)) return null;
    stops.push(node);
  }
  const direct = fastest(net.outgoing,stops[0],stops.at(-1));
  if (!direct) return null;
  const offsets = [];
  let metres = 0, seconds = 0;
  for (let i=1; i<stops.length; i++) {
    const leg = stops.length === 2 ? direct : fastest(net.outgoing,stops[i-1],stops[i]);
    if (!leg) return null;
    metres += leg.metres;
    seconds += leg.seconds;
    offsets.push(Math.ceil(seconds/60));
  }
  const estimate = {
    minutes:Math.ceil(seconds/60), km:Math.round(metres/10)/100,
    directMinutes:Math.ceil(direct.seconds/60), directKm:Math.round(direct.metres/10)/100,
    detourMinutes:Math.ceil((seconds-direct.seconds)/60),
  };
  // The booking model needs strictly increasing whole minutes. Never
  // invent a minute at an intermediate stop to force a schedule to fit.
  const fits = estimate.minutes<=1440 && estimate.detourMinutes<estimate.minutes &&
    offsets.every((n,i)=>i===0 || n>offsets[i-1]);
  const schedule = fits ? {
    durationMinutes:estimate.minutes,
    ...(offsets.length>1 ? {viaMinutes:offsets[0],detourMinutes:estimate.detourMinutes} : {}),
    ...(offsets.length>2 ? {via2Minutes:offsets[1]} : {})
  } : null;
  return {estimate,schedule};
}

// Entirely fictional streets and travel times for the demo board only.
export const demoRoadGraph = {
  nodes: [
    [.002,.001],[.004,.002],[.008,.004],[.01,.005],[.012,.006],[.012,.016],
    [.018,.01],[.024,.015],[.012,.008],[.004,.003],[.019,.01],[.015,.01],[.02,.016],
  ],
  edges: [
    [0,1,300,70,65],[1,2,570,115,95],[2,3,320,65,50],[3,4,340,80,70],
    [4,5,1380,240,200],[6,7,980,180,150],[6,0,2400,470,410],[5,7,1750,320,280],
    [8,9,1250,260,190],[9,10,2120,450,360],[8,10,960,200,150],[11,12,1100,240,210],
  ],
};
