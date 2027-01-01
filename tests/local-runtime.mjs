// Keep D1 fixtures using the same single-worker bindings after the runtime upgrade.
import {Miniflare as Runtime,convertV4MiniflareOptions} from "miniflare"
export class Miniflare extends Runtime {
  constructor(options){super(convertV4MiniflareOptions(options))}
}
