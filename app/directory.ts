import type {CommunityState as Board,Group,Place,Community,Link} from "./domain/community.ts"
type Index=ReturnType<typeof viewIndex>
interface Change {
 op:string;gid?:string;lid?:string;reason?:string;co?:string;area?:string;type?:string;parent?:string
 place?:string;lat?:number|string;lng?:number|string;ref?:string|number;token?:string;invite?:string
 note?:string;near?:string;status?:string;fid?:string;alias?:string;target?:string
}
export const types=['Apartment','Workplace','School','College','Neighbourhood','Club','Tech park','Block','Other']
export const norm=(x:unknown)=>String(x||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}\p{M}]/gu,'')
export const names=(g:Place)=>[g.co,...(g.aliases||[])].map(norm)
export const overlap=(a:Place,b:Place)=>names(a).some(n=>names(b).includes(n))&&norm(a.area)===norm(b.area)||!!(a.place&&norm(a.place)===norm(b.place))
export function similar(a:Place,b:Place){
 return overlap(a,b)||names(a).some(n=>n.length>=3&&names(b).some(m=>m.length>=3&&(n.includes(m)||m.includes(n))))||a.lat!=null&&b.lat!=null&&Math.hypot(a.lat-b.lat,(a.lng!-b.lng!)*Math.cos(a.lat*Math.PI/180))<.002
}
function need(x:unknown,msg='Access denied.'):asserts x{if(!x)throw Error(msg)}
function field(v='',max=100){need(typeof v==='string'&&v.length<=max,'Check your entry length.');return v.trim()}
const uid=()=>crypto.randomUUID()
// Build once per read, after initialization. Never attach these maps to the
// board or use them during writes, which can change membership mid-command.
export function viewIndex(s:Board) {
 const groups = new Map<string,Community>()
 const links = new Map<string,Map<string,Link>>()
 // Preserve Array.find's first match if legacy data contains duplicates.
 for (const group of s.dir) {
  if (!groups.has(group.id)) groups.set(group.id,group)
 }
 for (const row of s.links) {
  // Many members share a community. Allocate one map per community.
  if (!links.has(row.gid)) links.set(row.gid,new Map())
  const byUser = links.get(row.gid)!
  if (!byUser.has(row.user)) byUser.set(row.user,row)
 }
 return {groups,links}
}
const find=(s:Board,id?:string,index?:Index)=>!id?undefined:index ? index.groups.get(id) : s.dir.find(g=>g.id===id)
const link=(s:Board,u:string,id:string,index?:Index)=>index ? index.links.get(id)?.get(u) : s.links.find(l=>l.user===u&&l.gid===id)
const valid=(s:Board,l?:Link,index?:Index):l is Link=>l?.status==='Confirmed'&&find(s,l.gid,index)?.status==='Approved'
const manages=(s:Board,u:string,gid:string,index?:Index)=>{let l=link(s,u,gid,index);return valid(s,l,index)&&l.manager}
export function init(s:Board,demo=false){
 if(demo)s.demo=true
 if(s.dir){if(demo)sync(s);return}
 s.dir=[];s.links=[];s.flags=[]
 let serial=0
 function add(user:string|null,g:Place){
 let d=s.dir.find(x=>overlap(x,g))
 if(!d){
 d={type:g.type||'Workplace',co:g.co||g.area,area:g.area,id:'initial'+serial++,aliases:[],status:demo?'Approved':'Pending',requester:user}
 if(demo&&d.co==='BSH')d.aliases=['BSH Home Appliances','Bosch Home Appliances','BSH Whitefield','BSH Sattva Building']
 s.dir.push(d)
 }
 if(user&&!link(s,user,d.id))s.links.push({id:'link'+serial++,user,gid:d.id,status:demo?'Confirmed':'Pending',note:'Existing profile'})
 return d
 }
 for(let [u,p] of Object.entries(s.users))for(let g of p.groups||[])add(u,g)
 if(demo){
 let park=add(null,{co:'Sattva Tech Park',type:'Tech park',area:'Sattva, Whitefield'})
 for(let d of s.dir)if(d.area===park.area&&d.type==='Workplace')d.parent=park.id
 add(null,{co:'Eastside Runners',type:'Club',area:'Whitefield, Bengaluru'})
 s.links.push({id:'orchid-member',user:'2',gid:'demo-request',status:'Pending',note:'Requested this listing'})
 s.dir.push({co:'Orchid Heights',type:'Apartment',area:'Hoodi, Bengaluru',id:'demo-request',requester:'2',status:'Pending',aliases:[]})
 let b=s.dir.find(d=>d.co==='BSH')
 if(b&&!link(s,'3',b.id))s.links.push({id:'demo-member',gid:b.id,user:'3',note:'New team member at Whitefield',status:'Pending'})
 }
 for(let r of s.rides)for(let k of ['p','peer'] as const)if(r[k]){
 const profile=r[k]
 let g=s.dir.find(x=>overlap(x,{...profile,area:profile.area||['Sattva, Whitefield','Office Park East','Whitefield Central','Brookefield Park'][profile.hub!]}))
 if(g)r[k].gid=g.id
 }
 sync(s)
}
export function sync(s:Board){
 for(let [u,p] of Object.entries(s.users))p.groups=s.links.filter(l=>l.user===u&&valid(s,l)).map(l=>{
 let {co,type,area,id,parent,lat,lng}=find(s,l.gid)!
 return {co,type,area,gid:id,parent,lat,lng,demo:!!s.demo}
 })
 for(let r of s.rides)for(let [k,u] of [['p',r.owner],['peer',r.guest]] as const)if(r[k]&&u){
 let g=s.users[u]?.groups?.find(x=>x.gid===r[k]!.gid)
 if(g)r[k]={...g,name:r[k].name}
 }
}
export const eligible=(s:Board,u?:string,gid?:string,index?:Index)=>!!u&&!!gid&&valid(s,link(s,u,gid,index),index)
export function directoryView(s:Board,u:string,admin:boolean,index=viewIndex(s)){
 const manager=(id:string)=>admin||manages(s,u,id,index)
 return {
  invites:(s.invites||[]).filter(t=>manager(t.gid)&&t.expires>Date.now()),
  admin,
  reviewer:admin||s.links.some(l=>l.user===u&&valid(s,l,index)&&l.manager),
  directory:s.dir
   .filter(g=>admin||g.requester===u||g.status==='Approved'||link(s,u,g.id,index))
   .map(({requester,...g})=>({...g,own:requester===u})),
  memberships:s.links
   .filter(l=>l.user===u||manager(l.gid))
   .map(({user,votes,code,...l})=>({
    ...l,
    code:user===u?code:undefined,
    endorsements:(votes||[]).filter(x=>eligible(s,x,l.gid,index)).map(x=>s.users[x].name),
    mine:user===u,
    name:s.users[user]?.name
   })),
  flags:s.flags.filter(f=>f.kind!=='ride'&&(admin||f.user===u)).map(({user,...f})=>({...f,mine:user===u}))
 }
}
export function govern(s:Board,u:string,a:Change,admin:boolean){
 let g=find(s,a.gid),l=s.links.find(x=>x.id===a.lid)
 let reason=()=>{let x=field(a.reason,240);need(x,'Give a reason.');return x}
 let request=(gid:string,user:string,note:string)=>{
 let t=link(s,user,gid)
 need(!t||['Declined','Left'].includes(t.status),'Membership already exists or requires review.')
 if(!t){t={id:uid(),user,gid,status:"Pending"};s.links.push(t)}
 delete t.workMatch;delete t.checkedAt
 Object.assign(t,{status:'Pending',note,reason:'',manager:false,code:uid().slice(0,13),votes:[],invited:false,near:false})
 }
 need(s.users[u],'Complete your profile first.')
 switch(a.op){
 case 'propose':{
 let d:Community={co:field(a.co,60),area:field(a.area),type:field(a.type),parent:field(a.parent),place:field(a.place,120),aliases:[],requester:u,status:'Pending',id:uid()}
 need(types.includes(d.type)&&norm(d.co)&&norm(d.area),'Enter a name and public location.')
 if(d.parent)need(find(s,d.parent)?.status==='Approved','Choose a published parent.')
 if([a.lat,a.lng].some(x=>x!=null&&x!=='')){
 need([a.lat,a.lng].every(x=>['string','number'].includes(typeof x)&&String(x).trim()&&Number.isFinite(Number(x)))&&Math.abs(Number(a.lat))<=90&&Math.abs(Number(a.lng))<=180,'Supply both coordinates in range.')
 d.lat=Number(a.lat);d.lng=Number(a.lng)
 }
 need(!s.dir.some(x=>!['Rejected','Merged'].includes(x.status)&&overlap(x,d)),'This location is already listed or under review. Search the directory first.')
 s.dir.push(d);request(d.id,u,'Requested this listing');break
 }
 case 'publish':
 need(admin&&g?.status==='Pending')
 need(!g.parent||find(s,g.parent)?.status==='Approved','Parent unavailable.')
 need(!s.dir.some(x=>x.status==='Approved'&&overlap(x,g)),'Duplicate listing. Merge it instead.')
 g.status='Approved';break
 case 'reject':
 need(admin&&g?.status==='Pending');g.reason=reason();g.status='Rejected'
 for(let t of s.links.filter(t=>t.gid===g.id)){t.status='Declined';t.reason=g.reason}
 break
 case 'revokeInvite':
 case 'invite':{
 need(g?.status==='Approved'&&(admin||manages(s,u,g.id)))
 const now=Date.now()
 const existing=(s.invites||[]).find(i=>i.gid===g.id&&i.expires>now)
 need((existing?(existing.ref??existing.expires):null)===(a.ref??null)&&
   (a.op==='invite'||existing),'This invite changed or expired. Refresh before continuing.')
 s.invites=(s.invites||[]).filter(i=>i.gid!==g.id&&i.expires>now)
 if(a.op==='revokeInvite')break
 s.invites.push({gid:g.id,ref:uid(),code:uid().slice(0,18),expires:now+86400000})
 break
 }
 case 'endorse':{
 need(g&&eligible(s,u,g.id))
 let t=s.links.find(x=>x.gid===g.id&&x.status==='Pending'&&x.code&&x.code===field(a.token).toLowerCase())
 need(t&&t.user!==u&&t.votes&&!t.votes.includes(u),'Check the request code or your previous endorsement.')
 t.votes.push(u);break
 }
 case 'apply':{
 need(g?.status==='Approved')
 let code=field(a.invite).toLowerCase()
 let inv=code&&(s.invites||[]).find(i=>i.gid===g.id&&i.code===code&&i.expires>Date.now())
 need(!code||inv,'This invite is invalid, expired or already used.')
 request(g.id,u,field(a.note,200))
 let t=link(s,u,g.id)!
 if(inv){t.invited=true;s.invites=s.invites.filter(i=>i!==inv)}
 t.near=g.lat!=null&&a.near==='yes'
 break
 }
 case 'member':{
 need(l&&(admin||manages(s,u,l.gid))&&find(s,l.gid)?.status==='Approved')
 need(l.user!==u&&(admin||!l.manager),"Another reviewer must assess this membership.")
 need(a.status&&({Pending:['Confirmed','Declined'],Confirmed:['Suspended'],Suspended:['Confirmed']} as Record<string,string[]>)[l.status]?.includes(a.status),'Request changed. Refresh.')
 l.reason=a.status==='Confirmed'?'':reason();l.status=a.status
 if(l.status!=='Confirmed')l.manager=false
 break
 }
 case 'resign':
 need(l&&l.user===u&&['Pending','Confirmed'].includes(l.status))
 l.status='Left';l.manager=false;break
 case 'delegate':
 need(admin&&valid(s,l));l.manager=!l.manager; if(!l.manager)s.invites=(s.invites||[]).filter(i=>i.gid!==l.gid);break
 case 'flag':
 need(g?.status==='Approved')
 need(!s.flags.some(f=>f.user===u&&f.gid===g.id&&!f.closed),'Report already open.')
 s.flags.push({id:uid(),gid:g.id,user:u,reason:reason()});break
 case 'resolve':{
 let f=s.flags.find(x=>x.id===a.fid);need(admin&&f&&f.kind!=='ride'&&!f.closed);f.closed=reason();break
 }
 case 'pause':
 need(admin&&g&&['Approved','Paused'].includes(g.status))
 s.invites=(s.invites||[]).filter(x=>x.gid!==g.id);g.reason=g.status==='Approved'?reason():'';g.status=g.status==='Approved'?'Paused':'Approved';break
 case 'alias':{
 need(admin&&g?.status==='Approved')
 let value=field(a.alias,60)
 need(norm(value)&&!s.dir.some(x=>x.status==='Approved'&&overlap(x,{co:value,area:g.area})),'Alias is empty or already used here.')
 g.aliases.push(value);break
 }
 case 'merge':{
 let dest=find(s,a.target)
 need(admin&&g&&['Pending','Approved','Paused'].includes(g.status)&&dest?.status==='Approved'&&g!==dest)
 for(let x:Community|undefined=dest;x;x=find(s,x.parent))need(x!==g,'Cannot merge into a child community.')
 dest.aliases=[...new Set([...dest.aliases,g.co,...g.aliases])].filter(x=>norm(x)!==norm(dest.co))
 for(let t of [...s.links].filter(t=>t.gid===g.id)){
 let other=link(s,t.user,dest.id)
 if(other){if(t.status==='Suspended'){other.status='Suspended';other.manager=false}s.links=s.links.filter(x=>x!==t)}
 else {t.gid=dest.id;delete t.workMatch;delete t.checkedAt;t.manager=false;t.votes=[];t.near=false;t.invited=false;t.note='Transferred after duplicate review';t.code=uid().slice(0,13);if(t.status==='Confirmed')t.status='Pending'}
 }
 for(let d of s.dir)if(d.parent===g.id){
   // A merge cannot silently expand the original audience.
   for(const r of s.rides)if(r.p.gid===d.id&&r.limit===5)r.limit=0
   d.parent=dest.id
  }
 for(let r of s.rides)if(r.p.gid===g.id||r.peer?.gid===g.id)r.archived=true
 s.invites=(s.invites||[]).filter(x=>x.gid!==g.id);g.status='Merged';g.target=dest.id;break
 }
 default:throw Error('Unknown action')
 }
 sync(s)
}
