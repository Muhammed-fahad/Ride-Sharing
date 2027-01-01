"use client"
import {translate} from "./journey.js"
import React, {forwardRef,useEffect,useId,useImperativeHandle,useMemo,useRef,useState} from "react"
import {createPortal} from "react-dom"
import {Bookmark,BookmarkCheck,MapPin} from "lucide-react"
import {mapsCall} from "./maps-client.js"
import {key} from "./model.js"
import {moveOption,popupGeometry,stopOptions} from "./stop-input.js"

const StopInput = forwardRef(function StopInput({
  language="en",onlineRequest,onPlace,suggestions, saved=[], onSave, onRemove, value="", maxLength=50,
  onFocus,onBlur,onClick,onChange,onKeyDown,...inputProps
}, ref) {
  const tr=x=>translate(language,x)
  const id=useId()
  const input=useRef(null), popup=useRef(null), saveButton=useRef(null)
  const [box,setBox]=useState(null)
  const [choice,setChoice]=useState("")
  const active=!!box
  useImperativeHandle(ref,()=>input.current,[])
  const [typed,type]=useState("")
  const [remote,setRemote]=useState(null)
  // Focus, saved stops and programmatic form updates never trigger lookup.
  const query=onlineRequest&&active&&typed===value&&typed.trim().length>=3?typed:""
  useEffect(()=>{
    if(!query)return
    const controller=new AbortController()
    const timer=setTimeout(()=>{
      mapsCall(onlineRequest,{op:"suggest",text:query},controller.signal).then(({places})=>{
        if(!controller.signal.aborted)setRemote({query,places})
      }).catch(()=>{if(!controller.signal.aborted)setRemote({query,places:[],failed:true})})
    },450)
    return ()=>{clearTimeout(timer);controller.abort()}
  },[query,onlineRequest])
  const local=useMemo(()=>active?stopOptions(value,suggestions,saved,maxLength):[],
    [active,value,suggestions,saved,maxLength])
  const results=query&&remote?.query===query?remote:null
  const rows=[...local,...(results?.places||[])]
  const index=rows.findIndex(row=>JSON.stringify([row.label,row.point])===choice)
  const text=value.trim()
  const existing=saved.find(label=>key(label)===key(text))
  const action=existing?onRemove:onSave
  const canSave=!!(text && text.length<=maxLength && action)
  function position(){
    const rect=input.current.getBoundingClientRect()
    const view=window.visualViewport
    const top=view?.offsetTop||0, height=view?.height||window.innerHeight
    if(rect.bottom<top||rect.top>top+height)return setBox(null)
    setBox(popupGeometry(rect,{top,height,width:window.innerWidth}))
  }
  function close(){type("");setRemote(null);setBox(null);setChoice("")}
  useEffect(()=>{
    if(!active)return
    function adjust(e){
      if(input.current&&!(e.target instanceof Node&&popup.current?.contains(e.target)))position()
    }
    function outside(e){
      if(e.target!==input.current&&!popup.current?.contains(e.target))close()
    }
    window.addEventListener("resize",adjust)
    document.addEventListener("scroll",adjust,true)
    window.visualViewport?.addEventListener("resize",adjust)
    document.addEventListener("pointerdown",outside,true)
    return ()=>{
      window.removeEventListener("resize",adjust)
      document.removeEventListener("scroll",adjust,true)
      window.visualViewport?.removeEventListener("resize",adjust)
      document.removeEventListener("pointerdown",outside,true)
    }
  },[active])
  useEffect(()=>{
    if(index>=0)document.getElementById(id+"-"+index)?.scrollIntoView({block:"nearest"})
  },[index,id])
  function select(row){
    if(row.point){onPlace(row);close();return}
    const {label}=row
    const el=input.current
    el.focus({preventScroll:true})
    if(el.value!==label){
      // Dispatch an ordinary input event so the form receives the same
      // target, name and value as it would from typing.
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(el,label)
      el.dispatchEvent(new Event("input",{bubbles:true}))
    }
    el.setSelectionRange(label.length,label.length)
    close()
  }
  function keys(e){
    onKeyDown?.(e)
    if(e.defaultPrevented||e.nativeEvent.isComposing)return
    if(e.key==="ArrowDown"||e.key==="ArrowUp"){
      e.preventDefault()
      position()
      const options=active?rows:stopOptions(value,suggestions,saved,maxLength)
      const row=options[moveOption(index,options.length,e.key==="ArrowDown"?1:-1)]
      setChoice(row?JSON.stringify([row.label,row.point]):"")
    }else if(active&&e.key==="Enter"&&index>=0){
      e.preventDefault()
      select(rows[index])
    }else if(active&&e.key==="Escape"){
      e.stopPropagation()
      e.preventDefault()
      close()
    }else if(active&&e.key==="Tab"&&!e.shiftKey&&saveButton.current){
      e.preventDefault()
      saveButton.current.focus()
    }else if(e.key==="Enter"||e.key==="Tab")close()
  }
  function blur(e){
    onBlur?.(e)
    if(!popup.current?.contains(e.relatedTarget))close()
  }
  // Portalling keeps the list and save control outside the wrapping label
  // and out of clipped form containers, including the mobile search bar.
  return <>
    <input {...inputProps} ref={input} value={value} maxLength={maxLength}
      list={undefined} autoComplete="off" role="combobox" aria-autocomplete="list"
      aria-expanded={active} aria-controls={active?id:undefined}
      aria-activedescendant={index<0?undefined:id+"-"+index}
      onFocus={e=>{position();onFocus?.(e)}} onBlur={blur}
      onClick={e=>{position();onClick?.(e)}} onKeyDown={keys}
      onChange={e=>{setChoice("");type(onlineRequest?e.target.value:"");setRemote(null);position();onChange(e)}}/>
    {active&&createPortal(<div lang={language} className="stop-pop" ref={popup} style={box}>
      {canSave&&<button type="button" ref={saveButton} className="stop-save" onMouseDown={e=>e.preventDefault()}
        onBlur={e=>{if(e.relatedTarget!==input.current)close()}}
        onKeyDown={e=>{
          if(e.key==="Escape"||e.key==="Tab"){
            if(e.key==="Escape"||e.shiftKey)e.preventDefault()
            input.current.focus({preventScroll:true})
            close()
          }
        }}
        onClick={()=>{
          action(existing||text)
          input.current.focus({preventScroll:true})
          close()
        }}>
        {existing?<BookmarkCheck aria-hidden="true" size={17}/>:<Bookmark aria-hidden="true" size={17}/>}
        {tr(existing?"Remove saved place":"Save place")}
      </button>}
      <div role="status" className={rows.length?"stop-sr":""}>
        {rows.length?tr("{n} places suggested. Use arrow keys to choose.").replace("{n}",rows.length):tr("No suggestions. You can type a stop.")}
      </div>
      {query&&<div role="status">{tr(!results?"Finding places…":results.failed?"Online search unavailable. Type a stop.":results.places.length?"Geoapify · select to pin":"No online matches")}</div>}
      <div id={id} role="listbox" aria-label={tr("Place suggestions")}>
        {rows.map((row,i)=><div role="option" id={id+"-"+i} key={i+row.label}
          aria-selected={i===index} aria-label={row.label}
          onMouseDown={e=>e.preventDefault()} onClick={()=>select(row)}>
          {row.saved?<BookmarkCheck size={17} aria-hidden="true"/>:<MapPin size={17} aria-hidden="true"/>}
          <span>{row.label}</span>{row.point&&<small>{tr("Pin")}</small>}{row.saved&&<small>{tr("Saved")}</small>}
        </div>)}
      </div>
    </div>,document.body)}
  </>
})
export default StopInput
