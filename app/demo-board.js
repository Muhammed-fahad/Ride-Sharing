"use client"
import {restoreDemoPins} from "./demo-pins.js"
import {init} from "./directory.js"
import {day, places, groups, current, examples} from "./model.js"
export const start = places[0],
  end = places[5];
function seed() {
  let users = {},
    rides = [];
  [
    "Fahad M",
    "Aarav Rao",
    "Nisha K",
    "Vikram S",
    "Ananya Paul",
    "Dev Menon",
    "Riya Shah",
  ].forEach((name, i) => {
    let p = (users[i] = {
      name,
      co: ["BSH", "BSH", "Orbit", "Nova", "Sora", "BSH", "Nova"][i],
      hub: [0, 0, 0, 1, 2, 0, 1][i],
    });
    if (i)
      rides.push({
        id: String(i),
        pins: i===3?[[.018,.01],[.002,.001],[.024,.015]]:[[.002*i,.001*i],[.012,.016]],
        owner: String(i),
        p,
        kind: i < 5 ? "offer" : "request",
        vehicle: i === 2 ? "Bike" : "Car",
        start,
        end: i === 3 ? "Bellandur" : end,
        via: i === 3 ? end : "",
        ...(i===3 ? {viaMinutes:20,detourMinutes:5} : {}),
        time: ["", "18:05", "18:15", "18:30", "18:45", "18:10", "18:35"][i],
        date: day(1),
        cost: [0, 45, 30, 50, 40, 50, 45][i],
        limit: 0,
        point: "Main gate, visitor pickup",
      });
  });
  for (let i = 0; i < 7; i++) {
    let u = users[i];
    users[i] = { name: u.name, groups: [...groups(u), ...examples.slice(1)] };
  }
  examples.slice(1).forEach((g, k) => {
    for (let j = 1; j <= 3; j++) {
      let owner = String(k + j),
        p = current(users[owner], k + 1);
      rides.push({
        ...rides[j - 1],
        id: "example" + k + j,
        pins: j===1?[[.012,.008],[.004,.003],[.019,.01]]:[[.015,.01],[.02,.016]],
        owner,
        p,
        start: g.co,
        via: j === 1 ? end : "",
        viaMinutes: j===1 ? 25 : undefined, detourMinutes: j===1 ? 10 : undefined,
        end: j === 1 ? "Bellandur" : end,
        kind: j === 3 ? "request" : "offer",
        limit: 0,
        point: "Main gate, public pickup zone",
      });
    }
  });
  let board = { users, rides };
  init(board, true);
  return board;
}
export const demoReviewer = id => ["0","5","6"].includes(id)
export function demo() {
  let s = JSON.parse(localStorage.getItem("wayfolk-v1") || "null") || seed();
  if (!s.users[0].groups) {
    for (let u of Object.values(s.users))
      u.groups = [...groups(u), ...examples.slice(1)];
    s.rides.push(...seed().rides.filter((r) => r.id.startsWith("example")));
  }
  init(s, true);
  s.rides=s.rides.map(ride=>restoreDemoPins(ride,start,end))
  for (let r of s.rides)
    if ((r.id.length === 1 || r.id.startsWith("example")) && !r.status)
      r.date = day(1);
  return s;
}
