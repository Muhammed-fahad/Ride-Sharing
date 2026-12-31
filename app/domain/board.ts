import type {Booking} from "./booking.ts"

export type Leg=[number,number]
export interface Ride extends Booking {
  id:string
  owner:string
  kind:"offer"|"request"
  start:string
  end:string
  date:string
  time:string
  durationMinutes:number
  capacity?:number
  occupied?:Leg[]
  seats?:number
  legs?:Leg
  p:{gid:string}
  boardedAt?:number
  finishedAt?:number
  noShowAt?:number
}
export interface Member {name:string;activity?:{id:string}[]}
export interface Row {id:string;gid?:string;rideId?:string;kind?:string;code?:string;expires?:number}
export interface State {
  rides:Ride[]
  users:Record<string,Member>
  links:Row[]
  flags:Row[]
  invites:Row[]
  dir:Row[]
  trust?:Row[]
}
export interface Stored {id:string;payload:string}
export interface Receipt {digest:string;until:number}
export interface Intent {id:string;digest:string}
export interface Snapshot {
  state:State
  original:Map<string,string>
  partial?:boolean
  receipt?:Receipt
  sweepTime?:number
}
export interface Action {
  op:string
  id?:string
  code?:string
  weeks?:number
  deletedAccount?:string
  query?:Record<string,unknown>
}
export interface Viewer {userId:string;admin:boolean;safety:boolean}
export interface Commit {
  snapshot:Snapshot
  action:Action
  intent?:Intent
  fresh:boolean
  validUntil?:number
  recipients?:string[]
  posts?:Ride[]
}
export interface View {rides:unknown[];me?:Member|null}
export interface BoardReader {
  view(group?:string,area?:unknown):Promise<View>
  activity():Promise<string[]|null>
  recorded(id:string):Promise<boolean>
}
export interface BookingRepository {
  receipt(id:string):Promise<Receipt|null>
  load(action:Action,receipt?:string,full?:boolean):Promise<Snapshot>
  commit(command:Commit):Promise<{committed:boolean;state?:State}>
}
