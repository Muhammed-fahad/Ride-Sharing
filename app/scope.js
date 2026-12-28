import {allowed,level} from './model.js'

// '' = all joined groups, 'range' = selected anchor, 'discover' = both.
// Older callers that omit a scope retain their existing browsing defaults.
export function searchScope(groupId, member, limit) {
  return groupId ?? (limit ? 'range' : member.gid)
}

export function scopeResolver(member,{memberships,search,groupId,limit=0}) {
  const id=groupId ?? (search && memberships ? '' : 'range')
  const list=memberships ?? [member]
  const byId=new Map(list.map(g=>[g.gid,g]))
  const anchor=byId.get(member.gid)
  const joined=id==='' || id==='discover'
  const around=id==='range' || id==='discover'
  const chosen=byId.get(id)
  return r=>{
    const ownGroup=byId.get(r.p.gid)
    if (joined && ownGroup && allowed(r,ownGroup)) return ownGroup
    if (!around && !joined && chosen && chosen.gid===r.p.gid && allowed(r,chosen)) return chosen
    if (r.mine && r.p.gid!==anchor?.gid) return null
    // A post shared with the parent also belongs on that parent's board.
    if (r.limit===5 && !r.mine) {
      const parent=byId.get(r.p.parent)
      if (parent && (joined || chosen===parent || (around&&parent===anchor)) && allowed(r,parent)) return parent
    }
    if(!around || !anchor || !allowed(r,anchor))return null
    const inRange=limit===5?allowed({p:anchor,limit},r.p):level(r.p,anchor)<=limit
    return inRange ? anchor : null
  }
}
