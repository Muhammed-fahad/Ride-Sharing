// No fetch interception, no local cache, no private notification contents.
self.addEventListener("push",event=>{
  event.waitUntil(self.registration.showNotification("Wayfolk",{
    body:"Open My rides to see an update.",tag:"wayfolk-trip",timestamp:Date.now(),renotify:true
  }))
})
self.addEventListener("notificationclick",event=>{
  event.notification.close()
  event.waitUntil(self.clients.openWindow("/#my-rides"))
})
