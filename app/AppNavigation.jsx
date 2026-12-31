"use client"
import {translate} from "./journey.js"
import {Compass, CarFront, Users, Plus, Route} from "lucide-react"
export function LanguagePicker({language,onChange}){
  return <select aria-label="Language" value={language} onChange={e=>onChange(e.target.value)}>
    <option value="en">English</option><option value="ta">தமிழ்</option><option value="kn">ಕನ್ನಡ</option>
  </select>
}

export function MainNav({language,current,member,count,navigate,compose}){
  const items=member?[["Explore",Compass],["My rides",CarFront],["Post ride",Plus],["Drive",Route],["Directory",Users]]:[["Directory",Users]]
  return <nav className="wf-nav" lang={language} aria-label="Wayfolk">
    {items.map(([name,Icon])=>{
      const post=name==="Post ride",active=current===name
      return <button type="button" key={name} aria-current={active?"page":undefined}
        aria-haspopup={post?"dialog":undefined}
        aria-description={name==="My rides"&&count>0?count+" ride updates":undefined} className={post?"post-mobile":active?"on":""}
        onClick={post?compose:()=>navigate(name)}>
        <span className="wf-nav-symbol"><Icon size={20} aria-hidden="true"/>
          {name==="My rides"&&count>0&&<span className="wf-updates-count" aria-hidden="true">{count}</span>}
        </span>
        <span className="wf-nav-label">{translate(language,name)}</span>
      </button>
    })}
  </nav>
}
