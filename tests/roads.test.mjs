import test from "node:test";
import assert from "node:assert/strict";
import { estimateRoadTrip, demoRoadGraph } from "../app/roads.js";

const nodes = [[0,0],[0,.001],[.001,.001],[.001,0]];
const [a,b,c,d] = nodes;
const graph = {
  nodes,
  edges: [
    [0,3,150,90,45],[0,1,190,31,null],[1,3,230,32,25],
    [0,2,200,30,60],[2,3,270,33,null],[1,2,140,3,15],[2,1,125,23,18],
  ],
};
const estimate = (pins,vehicle="Car") => estimateRoadTrip(pins,graph,vehicle);

test("Chooses fastest directed path, breaking ties by shorter road distance", () => {
  assert.deepEqual(estimate([a,d]), {
    minutes:2,km:.42,directMinutes:2,directKm:.42,detourMinutes:0,
  });
  assert.equal(estimate([d,a]),null);
  assert.equal(estimate([a,d],"Bike").km,.15);
  assert.equal(estimate([c,d],"Bike").km,.36);
  assert.equal(estimate([a,d],"Either"),null);
});

test("Respects both stops in order and rounds once after summing seconds", () => {
  assert.deepEqual(estimate([a,b,c,d]), {
    minutes:2,km:.6,directMinutes:2,directKm:.42,detourMinutes:1,
  });
  assert.equal(estimate([a,c,b,d]).km,.56);
  assert.equal(estimate([a,c,b,d],"Bike").detourMinutes,1);
  assert.equal(estimate([a,b,c,d],"Bike").detourMinutes,2);
  assert.equal(estimate([a,d,b,c]),null);
});

test("Partial coverage and malformed public pins do not generate estimates", () => {
  for (const pins of [[],null,[a],[a,b,c,d,a],[a,null,d],[a,a],[a,[1,1],d],
    [a,[.0001,0],d],[a,["0",.001],d],[a,[0,.001,0],d],[a,[NaN,0]],[a,,d]]) {
    assert.equal(estimate(pins),null);
  }
});

test("Malformed local graph data fails closed even when a valid direct edge exists", () => {
  for (const invalid of [null,{}, {nodes,edges:[]}, {nodes:[...nodes,a],edges:graph.edges},
    {nodes:[...nodes,[91,0]],edges:graph.edges},{nodes,edges:Array(50001)}]) {
    assert.equal(estimateRoadTrip([a,d],invalid,"Car"),null);
  }
  for (const edge of [null,[],[0,0,1,1,1],[0,7,100,10,10],[0,1,"100",10,10],
    [0,1,100,-1,10],[0,1,100,1,NaN],[0,1,100,0,4],[0,1,100,null,null]]) {
    assert.equal(estimateRoadTrip([a,d],{nodes,edges:[...graph.edges,edge]},"Car"),null);
  }
});

test("Fictional streets cover the seeded pins without any default fallback", () => {
  for (const indices of [[0,5],[1,5],[6,0,7],[2,5],[3,5],[4,5],[8,9,10],[11,12]]) {
    const pins = indices.map(i=>demoRoadGraph.nodes[i]);
    for (const mode of ["Car","Bike"]) {
      const result = estimateRoadTrip(pins,demoRoadGraph,mode);
      assert.ok(result.km>0);
      assert.equal(result.detourMinutes>0,pins.length>2);
      assert.equal(estimateRoadTrip(pins,null,mode),null);
    }
  }
});

import {roadPlan} from "../app/roads.js";
import {timetable} from "../app/timetable.js";
test("Applying estimated minutes preserves booking validation and excludes short legs",()=>{
  const pins=[6,0,7].map(i=>demoRoadGraph.nodes[i])
  for(const vehicle of ["Car","Bike"]){
    const {schedule,estimate}=roadPlan(pins,demoRoadGraph,vehicle)
    assert.equal(schedule.durationMinutes,estimate.minutes)
    assert.equal(schedule.detourMinutes,estimate.detourMinutes)
    assert.ok(schedule.viaMinutes>0)
    assert.doesNotThrow(()=>timetable({...schedule,via:"Stop"},schedule.durationMinutes))
  }
  assert.equal(roadPlan([a,b,c,d],graph,"Car").schedule,null)
  assert.deepEqual(roadPlan([a,d],graph,"Bike").schedule,{durationMinutes:1})
})

import {driveQuote} from "../app/contribution.js"
test("Driving hints follow ordered public stops and never cap long trips to a misleading amount",()=>{
  const route={minutes:28,km:"12.3"}
  assert.deepEqual(driveQuote([a,b],route),{key:JSON.stringify([a,b]),minutes:28,km:12.3,amount:35})
  assert.notEqual(driveQuote([b,a],route).key,driveQuote([a,b],route).key)
  assert.equal(driveQuote([a,null],route),null)
  assert.equal(driveQuote([a,b],{...route,km:0.4}).amount,5)
  assert.equal(driveQuote([a,b],{...route,km:420}).amount,null)
  for(const minutes of [0,1.1,1441,NaN])assert.equal(driveQuote([a,b],{...route,minutes}),null)
})
