"use client";
import {useEffect,useRef,useState} from "react"
import {coarsePoint} from "./geo.js"

export function usePickup(active,live,startSearch) {
  const [fix,setFix]=useState(null), [message,setMessage]=useState("")
  const [radius,setRadius]=useState(1000)
  const generation=useRef(0)
  function clear(){
    generation.current++
    setFix(null)
    setMessage("")
  }
  useEffect(()=>{
    if(!active) queueMicrotask(clear)
    function leave(){if(document.hidden)clear()}
    document.addEventListener("visibilitychange",leave)
    window.addEventListener("pagehide",clear)
    return ()=>{
      generation.current++
      document.removeEventListener("visibilitychange",leave)
      window.removeEventListener("pagehide",clear)
    }
  },[active,live])
  useEffect(()=>{
    if(!fix) return
    const expire=()=>{clear();setMessage("Pickup location expired. Choose it again to refresh.")}
    const timer=setTimeout(expire,300000)
    return ()=>clearTimeout(timer)
  },[fix])
  function locate() {
    clear()
    const request=generation.current
    function accept(point) {
      if(generation.current!==request || document.hidden)return
      setMessage("")
      setFix(point)
      startSearch()
    }
    if(!live) return accept([0,0])
    function fail(){
      if(generation.current===request)setMessage("Location unavailable. Allow location access or type a pickup.")
    }
    if(!navigator.geolocation) return fail()
    setMessage("Checking location…")
    try {
      navigator.geolocation.getCurrentPosition(({coords})=>{
        if(generation.current!==request)return
        if(!(coords.accuracy<=500))return setMessage("Location too imprecise. Try again or type a pickup.")
        try{accept(coarsePoint(coords.latitude,coords.longitude))}catch{fail()}
      },fail,{timeout:10000,maximumAge:0,enableHighAccuracy:false})
    } catch {fail()}
  }
  return {near:active && fix?{point:fix,radius}:null,clear,locate,message,radius,setRadius}
}
