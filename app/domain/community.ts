import type {Ride} from "./board.ts"

export type Place={co:string;area:string;type?:string;place?:string;aliases?:string[];lat?:number;lng?:number}
export type Community=Place & {
 id:string;type:string;aliases:string[];status:string;requester?:string|null;parent?:string;target?:string;reason?:string
}
export interface Link {
 id:string;gid:string;user:string;status:string;manager?:boolean;note?:string;reason?:string;workMatch?:boolean
 checkedAt?:number;votes?:string[];invited?:boolean;near?:boolean;code?:string
}
export type Group=Place & {gid:string;name?:string;parent?:string;hub?:number;demo?:boolean}
export interface Person {
 name:string;groups?:Group[];savedPlaces?:string[]
 closedBookings?:{id:string;date:string;time:string;outcome:string}[]
 activity?:{id:string;bookingId?:string;at:number;message:string;route:string;date:string;time:string}[]
}
export type Trip=Omit<Ride,"p"|"peer"> & {p:Group;peer?:Group;limit:number;vehicle:string;cost:number}
export type Quote={budget:boolean;seats:number;unit:number;total:number;missed:boolean}
export interface Flag {
 id:string;kind?:"ride";user?:string;gid?:string;reason?:string;closed?:string;rideId?:string;excluded?:string[]
 status?:string;revision?:number;assignee?:string;legacyClaim?:boolean;quote?:Quote;category?:string
 hold?:boolean;subject?:string;history?:{event:string;at:number;actor?:string;outcome?:string}[];appealed?:boolean
 createdAt?:number;updatedAt?:number;outcome?:string
}
export interface Trust {
 id:string;caseId?:string;plateEnd?:string;checks?:number[];kind:"suspension"|"driver"|"share"|"rating"|"contact"|"signal"|"block";user:string;created?:number
 target?:string;rideId?:string;reviewer?:string;status?:string;expires?:number;reviewedAt?:number
 vehicle?:string;score?:number;code?:string;revision?:number
}
export interface CommunityState {
 users:Record<string,Person>;rides:Trip[];dir:Community[];links:Link[];flags:Flag[];trust?:Trust[];demo?:boolean
 invites:{gid:string;ref?:string;code:string;expires:number}[]
}
