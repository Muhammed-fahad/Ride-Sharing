"use client"
import {useEffect,useRef,useState} from "react"
import {markSearch} from "./domain/experience.ts"

// Listen only for focused text entry. Avoid moving the page while a user
// scrolls manually, zooms the map or reads a result.
export function useInputViewport(){
  useEffect(()=>{
    const view=window.visualViewport
    const root=document.documentElement
    let frame
    function position(){
      cancelAnimationFrame(frame)
      frame=requestAnimationFrame(()=>{
        const field=document.activeElement
        const typing=field?.matches('textarea,input:not([type=checkbox]):not([type=radio]):not([type=hidden])')
        const inset=typing&&view&&view.scale===1?Math.max(0,window.innerHeight-view.height-view.offsetTop):0
        root.style.setProperty("--wf-keyboard",inset+"px")
        root.toggleAttribute("data-wf-typing",!!typing)
        if(!typing||!view||view.scale!==1)return
        const box=field.getBoundingClientRect()
        if(box.bottom>view.offsetTop+view.height-12||box.top<view.offsetTop+12)
          field.scrollIntoView({block:"center",behavior:"instant"})
      })
    }
    view?.addEventListener("resize",position)
    document.addEventListener("focusin",position)
    document.addEventListener("focusout",position)
    return ()=>{
      view?.removeEventListener("resize",position)
      document.removeEventListener("focusin",position)
      document.removeEventListener("focusout",position)
      cancelAnimationFrame(frame)
      root.removeAttribute("data-wf-typing")
      root.style.removeProperty("--wf-keyboard")
    }
  },[])
}

export function useSearchFeedback(){
  const [offline,setOffline]=useState(false)
  const [invalidQuery,setInvalidQuery]=useState(null)
  const [looking,setLooking]=useState(false)
  const [slowSearch,setSlowSearch]=useState(false)
  const [submitted,setSearch]=useState(false)
  const [failedSearch,setFailedSearch]=useState(null)
  const [resumeSearch,setResumeSearch]=useState(null)
  const start=useRef(null)
  function beginSearch(){
    start.current=performance.now()
    setLooking(true)
    setSearch(false)
    setInvalidQuery(null)
  }
  useEffect(()=>{
    if(looking){
      const timer=setTimeout(()=>setSlowSearch(true),1200)
      return ()=>clearTimeout(timer)
    }
    setSlowSearch(false)
    const began=start.current
    start.current=null
    if(began===null||!submitted||document.hidden)return
    let frame=requestAnimationFrame(()=>{
      frame=requestAnimationFrame(()=>{if(!document.hidden)markSearch(began)})
    })
    return ()=>cancelAnimationFrame(frame)
  },[looking,submitted])
  useEffect(()=>{
    const sync=()=>setOffline(!navigator.onLine)
    sync()
    window.addEventListener("online",sync)
    window.addEventListener("offline",sync)
    return ()=>{
      window.removeEventListener("online",sync)
      window.removeEventListener("offline",sync)
    }
  },[])
  return {offline,invalidQuery,setInvalidQuery,looking,setLooking,slowSearch,submitted,setSearch,
    failedSearch,setFailedSearch,resumeSearch,setResumeSearch,beginSearch}
}

export function useDriveSession(clearError){
  const [drive,setDrive]=useState(false)
  const [online,setAvailable]=useState(false)
  const [checking,setChecking]=useState(false)
  const [driveQuery,setDriveQuery]=useState(null)
  const [driverDraft,setDriverDraft]=useState(null)
  const firstRead=useRef(false)
  function setOnline(value){
    firstRead.current=value
    setChecking(value)
    setAvailable(value)
    if(!value)setDriveQuery(null)
    if(value)clearError("")
  }
  function exitDrive(){setOnline(false);setDrive(false)}
  return {drive,setDrive,online,setOnline,exitDrive,checking,setChecking,driveQuery,setDriveQuery,driverDraft,setDriverDraft,firstRead}
}
