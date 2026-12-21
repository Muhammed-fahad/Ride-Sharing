"use client"
import React from "react"

// Never forward a thrown message, component stack, URL or board payload.
export default class RecoveryBoundary extends React.Component {
  state={failed:false}
  static getDerivedStateFromError(){return {failed:true}}
  componentDidCatch(){
    try{console.error(JSON.stringify({event:"wayfolk.client",signal:"render_exception"}))}catch{}
  }
  render(){
    if(!this.state.failed)return this.props.children
    return <main className="wrap">
      <section role="alert" className="booking-check">
        <h1>We couldn’t display this page</h1>
        <p>Reload, then check My rides before sending another request. Unsaved edits may be lost.</p>
        <button className="outline" onClick={()=>window.location.reload()}>Reload Wayfolk</button>
      </section>
    </main>
  }
}
