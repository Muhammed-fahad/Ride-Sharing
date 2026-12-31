// Infrastructure provides an atomic commit for each candidate. A failed
// commit leaves that candidate available to a later drain.
export interface MatchJob {
  readonly id:string
  readonly head:string
  readonly ride:string|null
}
export interface MatchRepository {
  pending():Promise<readonly MatchJob[]>
  commit(job:MatchJob):Promise<number>
}
export interface PushProvider {
  flush():Promise<unknown>
}

export async function deliverMatches(repository:MatchRepository, provider:PushProvider, deferred:()=>void){
  let queued=0
  for(const job of await repository.pending()){
    try {
      queued+=await repository.commit(job)
    } catch {
      deferred()
    }
  }
  if(queued)await provider.flush()
  return queued
}
