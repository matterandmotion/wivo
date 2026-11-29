import Vips from 'wasm-vips'
import { AvifPool } from './avif-pool.js'
import type { AvifEncoder } from './types.js'

export interface ImageEngine {
  vips: typeof Vips
  avif: AvifEncoder
  /** libvips' version. */
  version: string
}

let loading: Promise<ImageEngine> | undefined

/**
 * Loads the image optimizer's engines: wasm-vips (libvips) with its HEIF/AVIF module, and
 * jSquash's AVIF encoder in a pool of worker threads. Loaded once per process.
 */
export function loadImageEngine(): Promise<ImageEngine> {
  loading ??= (async () => {
    const vips = await Vips({ dynamicLibraries: ['vips-heif.wasm'] })
    vips.Cache.max(0)
    const pool = new AvifPool()
    return { vips, avif: pool.encode, version: String(vips.version()) }
  })()
  return loading
}
