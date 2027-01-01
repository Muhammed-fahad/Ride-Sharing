"use client"
import {MessageSquarePlus, Users, Plus, ChevronDown} from "lucide-react"
export default function SearchHeading({
    language,tr,context,search,groupId,selectScope,list,post
}){
 return <>
                  <div className="wf-heading">
                    <span className="wf-scene" aria-hidden="true"/>
                    <h1 lang={language}>{tr("Where to?")}</h1>
                  <div className="group-picker">
                    <Users size={19}/><b>{context}</b><ChevronDown size={16}/>
                    <select aria-label={tr(search?'Search communities':'Browse community')} value={groupId} onChange={e=>selectScope(e.target.value)}>
                      {list.map(g=><option key={g.gid} value={g.gid}>{g.co} · {g.area}</option>)}
                      <option value="directory">{tr("Find a community…")}</option>
                    </select>
                  </div>
                <div className="ride-tools">
                  <div lang={language} className="actions">
                    <button className="outline" onClick={()=>post("request")}><MessageSquarePlus size={18}/>{tr("Request a ride")}</button>
                    <button className="outline" onClick={()=>post("offer")}><Plus size={19}/>{tr("Offer a ride")}</button>
                  </div>
                </div>
                  </div>
 </>
}
